import { supabaseAdmin } from "../../lib/supabase.js";
import { decryptSecret } from "../../lib/tokenCrypto.js";
import { classifyInternshipEmail } from "./emailClassificationService.js";
import { buildSuggestion, type MatchableApplication } from "./applicationMatcher.js";
import {
  getGmailMessage,
  searchGmailMessages,
  type GmailMessage,
  type GmailMessagePart,
} from "./googleMailOAuthService.js";
import {
  getMailConnection,
  recordMailScanAttempt,
  saveMailConnection,
} from "./googleMailConnectionService.js";
import { refreshMailAccessToken } from "./googleMailOAuthService.js";
import { selectUnseenMessages } from "./scanSelection.js";
import type {
  EmailNotificationDto,
  EmailNotificationKind,
  EmailNotificationRow,
  EmailScanResult,
  SuggestedStatus,
  SuggestionResolution,
} from "./googleMailTypes.js";

// Gates ONLY the auto-suggested board-status move, not whether a classified,
// internship-related email gets a notification at all — see the confidence
// check inside scanGoogleMail's per-candidate closure below. This value is an
// uncalibrated guess (unchanged since this logic was first written, no data
// behind the specific number) — it's deliberately left as-is rather than
// picked again from nowhere. email_notifications already stores both
// `confidence` and `suggestion_resolution` on every row, so once there's
// real accept/dismiss history, the right move is to query actual acceptance
// rate by confidence bucket and set this from that, not to re-guess it.
const SUGGESTION_CONFIDENCE_THRESHOLD = 0.62;

const SEARCH_QUERY = [
  "newer_than:180d",
  "-in:trash",
  "(",
  "internship OR intern OR graduate OR application OR recruiter OR interview OR assessment OR",
  '"online assessment" OR OA OR coding OR hackerrank OR codility OR shl OR offer OR congratulations OR',
  "selected OR rejected",
  ")",
].join(" ");

export async function listEmailNotifications(
  userId: string
): Promise<EmailNotificationDto[]> {
  const { data, error } = await supabaseAdmin
    .from("email_notifications")
    .select("*")
    .eq("user_id", userId)
    .order("received_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return ((data as EmailNotificationRow[] | null) ?? []).map(toDto);
}

export async function markEmailNotificationRead(
  userId: string,
  notificationId: string
): Promise<EmailNotificationDto> {
  const { data, error } = await supabaseAdmin
    .from("email_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", notificationId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return toDto(data as EmailNotificationRow);
}

export async function markAllEmailNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("email_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new Error(error.message);
}

export async function getUnreadEmailNotificationCount(userId: string): Promise<number> {
  const { count, error } = await supabaseAdmin
    .from("email_notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// Runs `process` for every candidate, isolating failures so one poison-pill
// message can never stop the rest of the batch — a candidate that throws is
// counted in `errored` and skipped; the loop moves on to the next one. This
// is deliberately a pure, dependency-free orchestrator (candidates and the
// per-candidate work are both just passed in) so it's unit-testable without
// mocking Gmail/Supabase/AI — see googleMailNotificationService.test.ts.
//
// Failed candidates are NOT implicitly retried-later by this function itself
// — that behavior comes from the caller never marking a failed message as
// scanned (same "might be transient, try again next run" philosophy as
// before), not from anything in here.
// A snapshot of one user's existing notifications, reduced to just the
// fields the duplicate-detection checks below need. Pre-fetched once per scan
// (mirrors fetchMatchableApplications) and then extended in-memory as new
// notifications are created within the same run, so two duplicate messages
// arriving in one scan are caught too, not just ones from earlier runs.
export type ExistingNotificationSignal = {
  gmailThreadId: string;
  kind: EmailNotificationKind;
  applicationId: string | null;
  suggestedStatus: SuggestedStatus | null;
  suggestionResolution: SuggestionResolution | null;
};

// True when this Gmail thread already has a notification of the same kind —
// a second message in one conversation (e.g. an interview invite followed by
// a reminder) almost always describes the same real-world event, not a new
// one, so it shouldn't get its own notification card.
export function isDuplicateThreadEvent(
  existing: ExistingNotificationSignal[],
  gmailThreadId: string,
  kind: EmailNotificationKind
): boolean {
  return existing.some((e) => e.gmailThreadId === gmailThreadId && e.kind === kind);
}

// True when an unresolved suggestion already proposes this exact
// (application, status) move — creating another one would give the user two
// live "Accept/Dismiss" prompts for a single pending decision.
export function hasUnresolvedSuggestion(
  existing: ExistingNotificationSignal[],
  applicationId: string,
  suggestedStatus: SuggestedStatus
): boolean {
  return existing.some(
    (e) =>
      e.suggestionResolution === null &&
      e.applicationId === applicationId &&
      e.suggestedStatus === suggestedStatus
  );
}

export async function processWithIsolation<T>(
  candidates: T[],
  process: (candidate: T) => Promise<"created" | "skipped">,
  onError: (candidate: T, err: unknown) => void
): Promise<{ scanned: number; created: number; skipped: number; errored: number }> {
  let scanned = 0;
  let created = 0;
  let skipped = 0;
  let errored = 0;

  for (const candidate of candidates) {
    try {
      const outcome = await process(candidate);
      scanned += 1;
      if (outcome === "created") created += 1;
      else skipped += 1;
    } catch (err) {
      errored += 1;
      onError(candidate, err);
    }
  }

  return { scanned, created, skipped, errored };
}

export async function scanGoogleMail(userId: string): Promise<EmailScanResult> {
  const connection = await getMailConnection(userId);
  if (!connection) {
    throw new Error("Google Mail is not connected");
  }

  // Recorded at the very start, before any real work — this is what the
  // manual-scan cooldown checks against, so it needs to reflect "a scan for
  // this user is starting right now" even if the rest of this call later
  // fails partway through.
  await recordMailScanAttempt(userId);

  const tokens = await refreshMailAccessToken(
    decryptSecret(connection.refresh_token_encrypted)
  );
  const candidates = await searchGmailMessages({
    accessToken: tokens.access_token,
    query: SEARCH_QUERY,
    maxResults: 30,
  });

  const candidateIds = candidates.map((candidate) => candidate.id);
  const seenIds = await getScannedMessageIds(userId, candidateIds);
  const toProcessIds = new Set(selectUnseenMessages(candidateIds, seenIds));
  const toProcess = candidates.filter((candidate) => toProcessIds.has(candidate.id));

  // Fetched ONCE up front (not per-notification) so matching a batch of emails
  // against the board doesn't re-query for every candidate.
  const apps = await fetchMatchableApplications(userId);
  // Same idea, for duplicate detection: a snapshot of this user's existing
  // notifications, extended in-memory below as new ones are created within
  // this same run (see isDuplicateThreadEvent/hasUnresolvedSuggestion).
  const existingSignals = await fetchExistingNotificationSignals(userId);

  return processWithIsolation(
    toProcess,
    async (candidate) => {
      const message = await getGmailMessage(tokens.access_token, candidate.id);
      const parsed = parseGmailMessage(message);
      const classification = await classifyInternshipEmail(parsed);

      let outcome: "created" | "skipped";
      if (
        classification.isInternshipRelated &&
        classification.kind !== "other" &&
        !isDuplicateThreadEvent(existingSignals, message.threadId, classification.kind)
      ) {
        // Confidence gates ONLY the suggestion, not this notification: a
        // classified-as-relevant email is shown regardless of confidence (a
        // visible, unactioned card is low-risk — worst case the user marks it
        // read and moves on), but an automatic board-status suggestion is a
        // more consequential nudge, so that still requires real confidence.
        // Below-threshold classifications used to be dropped here entirely —
        // silently, with no trace — which meant a genuine but borderline-
        // scored interview invite could vanish forever with nothing to show
        // for it.
        const suggestion =
          classification.confidence >= SUGGESTION_CONFIDENCE_THRESHOLD
            ? buildSuggestion(
                { company: classification.company, role: classification.role, kind: classification.kind },
                apps
              )
            : null;
        // A second, still-unresolved suggestion for the exact same move would
        // give the user two live "Accept/Dismiss" prompts for one decision —
        // still show the notification (a genuine new email), just without a
        // duplicate actionable suggestion attached.
        const suppressSuggestion =
          suggestion !== null &&
          hasUnresolvedSuggestion(existingSignals, suggestion.applicationId, suggestion.suggestedStatus);
        const applicationId = suppressSuggestion ? null : suggestion?.applicationId ?? null;
        const suggestedStatus = suppressSuggestion ? null : suggestion?.suggestedStatus ?? null;

        const { error } = await supabaseAdmin.from("email_notifications").upsert(
          {
            user_id: userId,
            gmail_message_id: message.id,
            gmail_thread_id: message.threadId,
            gmail_link: buildGmailLink(message.threadId),
            sender: parsed.sender,
            subject: parsed.subject,
            snippet: parsed.snippet,
            kind: classification.kind,
            company: classification.company,
            role: classification.role,
            confidence: classification.confidence,
            reason: classification.reason,
            tldr: classification.tldr,
            application_id: applicationId,
            suggested_status: suggestedStatus,
            received_at: parsed.receivedAt,
          },
          { onConflict: "user_id,gmail_message_id" }
        );
        if (error) throw new Error(error.message);

        existingSignals.push({
          gmailThreadId: message.threadId,
          kind: classification.kind,
          applicationId,
          suggestedStatus,
          suggestionResolution: null,
        });
        outcome = "created";
      } else {
        outcome = "skipped";
      }

      // Recorded last, and only once classification (and, if applicable, the
      // notification write) has actually completed: if anything above throws,
      // processWithIsolation's catch means this line is never reached, so the
      // message stays unseen and the next scan retries it instead of a
      // poison-pill message silently blocking every other candidate forever.
      await recordScannedMessage(userId, message.id);
      return outcome;
    },
    (candidate, err) => {
      console.error(
        `[scanGoogleMail] failed to process message ${candidate.id} for user ${userId}:`,
        err
      );
    }
  );
}

async function fetchMatchableApplications(userId: string): Promise<MatchableApplication[]> {
  const { data, error } = await supabaseAdmin
    .from("applications")
    .select("id, company, role, status")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return (data as MatchableApplication[] | null) ?? [];
}

async function fetchExistingNotificationSignals(
  userId: string
): Promise<ExistingNotificationSignal[]> {
  const { data, error } = await supabaseAdmin
    .from("email_notifications")
    .select("gmail_thread_id, kind, application_id, suggested_status, suggestion_resolution")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return (
    (data as
      | {
          gmail_thread_id: string;
          kind: EmailNotificationKind;
          application_id: string | null;
          suggested_status: SuggestedStatus | null;
          suggestion_resolution: SuggestionResolution | null;
        }[]
      | null) ?? []
  ).map((row) => ({
    gmailThreadId: row.gmail_thread_id,
    kind: row.kind,
    applicationId: row.application_id,
    suggestedStatus: row.suggested_status,
    suggestionResolution: row.suggestion_resolution,
  }));
}

async function getScannedMessageIds(
  userId: string,
  candidateIds: string[]
): Promise<Set<string>> {
  if (candidateIds.length === 0) return new Set();
  const { data, error } = await supabaseAdmin
    .from("google_mail_scanned_messages")
    .select("gmail_message_id")
    .eq("user_id", userId)
    .in("gmail_message_id", candidateIds);
  if (error) throw new Error(error.message);
  return new Set((data as { gmail_message_id: string }[] | null ?? []).map((row) => row.gmail_message_id));
}

async function recordScannedMessage(userId: string, messageId: string): Promise<void> {
  const { error } = await supabaseAdmin.from("google_mail_scanned_messages").upsert(
    { user_id: userId, gmail_message_id: messageId },
    { onConflict: "user_id,gmail_message_id", ignoreDuplicates: true }
  );
  if (error) throw new Error(error.message);
}

// Saves the connection and, ONLY on a user's genuinely first-ever Gmail
// connection, marks whatever currently matches the scan search as "already
// seen" WITHOUT reading or classifying it — a single cheap Gmail search
// (ids only), never a full message fetch or AI call. This is what makes a
// brand-new user's first scheduled scan start clean instead of dumping their
// entire matching inbox history into notifications at once.
//
// Reconnecting after a disconnect is intentionally NOT treated as "first
// connection": google_mail_scanned_messages rows are never deleted on
// disconnect, so a returning user already has history here, seeding is
// skipped, and their next scan resumes from wherever it left off — instead of
// silently discarding whatever arrived while they were disconnected.
export async function establishMailConnection(params: {
  userId: string;
  refreshToken: string;
  accessToken: string;
  emailAddress: string | null;
}): Promise<void> {
  // Best-effort seed BEFORE saving the connection: saveMailConnection is what
  // makes this user visible to listConnectedMailUserIds (the roster the
  // scheduled cron scan reads), so seeding first closes a race where the cron
  // could otherwise see a brand-new connection before its "already seen"
  // baseline is in place and dump the user's whole pre-existing matching
  // inbox into notifications on day one. Safe to reorder: hasMailScanHistory
  // /seedMailScanBaseline only touch google_mail_scanned_messages, which is
  // independent of whether the connection row exists yet, and those rows are
  // never deleted on disconnect (see below) — so checking "is this a first
  // connection" before vs. after saving gives the identical answer.
  //
  // Seeding is an optimization (skip the existing inbox), not a correctness
  // requirement — if this fails, the user's first real scan just processes
  // their existing matching inbox instead of skipping it. Must never block
  // or fail the connect flow itself.
  try {
    const isFirstConnection = !(await hasMailScanHistory(params.userId));
    if (isFirstConnection) {
      await seedMailScanBaseline(params.userId, params.accessToken);
    }
  } catch (err) {
    console.error(
      `[mailSeed] first-connection seeding failed for user ${params.userId}:`,
      err instanceof Error ? err.message : String(err)
    );
  }

  // Saved unconditionally, and last: a transient failure in the history check
  // or the seed above must never cost the user a freshly-obtained,
  // single-use OAuth token.
  await saveMailConnection({
    userId: params.userId,
    refreshToken: params.refreshToken,
    emailAddress: params.emailAddress,
  });
}

async function hasMailScanHistory(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("google_mail_scanned_messages")
    .select("user_id")
    .eq("user_id", userId)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

async function seedMailScanBaseline(userId: string, accessToken: string): Promise<void> {
  // selectUnseenMessages stops walking the moment it hits ONE already-seen id
  // — so seeding doesn't need to cover a user's whole pre-existing backlog,
  // just land a marker at (or above) the top of it. Every future scan then
  // stops there regardless of how much older mail sits behind it. maxResults
  // only needs to be large enough to survive Gmail's ordering being not
  // perfectly stable across two separate calls for near-simultaneous
  // messages — matches scanGoogleMail's own cap since that's already a
  // comfortable margin for that, not a "cover everything" requirement.
  const candidates = await searchGmailMessages({
    accessToken,
    query: SEARCH_QUERY,
    maxResults: 30,
  });
  if (candidates.length === 0) return;
  const { error } = await supabaseAdmin.from("google_mail_scanned_messages").upsert(
    candidates.map((candidate) => ({ user_id: userId, gmail_message_id: candidate.id })),
    { onConflict: "user_id,gmail_message_id", ignoreDuplicates: true }
  );
  if (error) throw new Error(error.message);
}

export function parseGmailMessage(message: GmailMessage): {
  sender: string | null;
  subject: string;
  snippet: string | null;
  bodyText: string;
  receivedAt: string | null;
} {
  const headers = message.payload?.headers ?? [];
  const getHeader = (name: string) =>
    headers.find((header) => header.name.toLowerCase() === name.toLowerCase())?.value ??
    null;

  const plain = collectBodyParts(message.payload, "text/plain").join("\n\n");
  const html = collectBodyParts(message.payload, "text/html").join("\n\n");
  const bodyText = normalizeText(plain || htmlToText(html) || message.snippet || "");
  const internalDate = message.internalDate ? Number(message.internalDate) : null;

  return {
    sender: getHeader("From"),
    subject: getHeader("Subject") ?? "(No subject)",
    snippet: message.snippet ?? null,
    bodyText,
    receivedAt:
      internalDate && Number.isFinite(internalDate)
        ? new Date(internalDate).toISOString()
        : null,
  };
}

function collectBodyParts(
  part: GmailMessagePart | undefined,
  mimeType: "text/plain" | "text/html"
): string[] {
  if (!part) return [];
  // Skip attachments, including inline ones (e.g. a pasted .txt signature or
  // a small file attached alongside the message) — Gmail sets `filename` on
  // every attachment part; a genuine message-body part never has one.
  // Without this, an attached file's contents get silently concatenated into
  // what the AI reads as "the email", polluting classification.
  if (part.filename) return [];
  const current =
    part.mimeType === mimeType && part.body?.data
      ? [decodeBase64Url(part.body.data, getPartCharset(part))]
      : [];
  const nested = (part.parts ?? []).flatMap((child) => collectBodyParts(child, mimeType));
  return [...current, ...nested];
}

// Reads the charset declared in a part's own Content-Type header (e.g.
// `text/plain; charset="ISO-8859-1"`), if present.
function getPartCharset(part: GmailMessagePart): string | null {
  const contentType = part.headers?.find(
    (header) => header.name.toLowerCase() === "content-type"
  )?.value;
  if (!contentType) return null;
  const match = /charset\s*=\s*"?([\w-]+)"?/i.exec(contentType);
  return match ? match[1] : null;
}

// Node's Buffer natively supports 'utf8' and 'latin1' (an exact alias for
// ISO-8859-1) directly. Other charsets some older mail servers still declare
// (windows-1252, shift-jis, etc.) would need a decoding library like
// iconv-lite to handle correctly — deliberately not added for this small,
// mostly-English/tech-recruiting use case. Anything not recognized here
// falls back to utf-8, i.e. no worse than the previous always-utf-8 behavior.
function resolveBufferEncoding(charset: string | null): BufferEncoding {
  const normalized = charset?.replace(/[^a-z0-9]/gi, "").toLowerCase() ?? "";
  if (normalized === "iso88591" || normalized === "latin1") return "latin1";
  return "utf8";
}

function decodeBase64Url(data: string, charset: string | null): string {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString(resolveBufferEncoding(charset));
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function buildGmailLink(threadId: string): string {
  return `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(threadId)}`;
}

function toDto(row: EmailNotificationRow): EmailNotificationDto {
  return {
    id: row.id,
    gmailMessageId: row.gmail_message_id,
    gmailThreadId: row.gmail_thread_id,
    gmailLink: row.gmail_link,
    sender: row.sender,
    subject: row.subject,
    snippet: row.snippet,
    kind: row.kind,
    company: row.company,
    role: row.role,
    confidence: Number(row.confidence),
    reason: row.reason,
    tldr: row.tldr,
    applicationId: row.application_id,
    suggestedStatus: row.suggested_status,
    suggestionResolution: row.suggestion_resolution,
    receivedAt: row.received_at,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export type ResolveSuggestionAction = "accept" | "dismiss";

// Discriminated result instead of thrown errors for the "expected" outcomes
// (not found / already resolved / application deleted), so the controller can
// map each one to the right HTTP status without a bag of custom error classes.
export type ResolveSuggestionResult =
  | { status: "ok"; notification: EmailNotificationDto }
  | { status: "application_gone"; notification: EmailNotificationDto }
  | { status: "not_found" }
  | { status: "conflict"; reason: string };

export async function resolveEmailSuggestion(
  userId: string,
  notificationId: string,
  action: ResolveSuggestionAction
): Promise<ResolveSuggestionResult> {
  const { data: existing, error: fetchError } = await supabaseAdmin
    .from("email_notifications")
    .select("*")
    .eq("user_id", userId)
    .eq("id", notificationId)
    .maybeSingle();
  if (fetchError) throw new Error(fetchError.message);
  if (!existing) return { status: "not_found" };

  const row = existing as EmailNotificationRow;
  if (row.suggestion_resolution) {
    return { status: "conflict", reason: "This suggestion has already been resolved." };
  }
  if (!row.application_id || !row.suggested_status) {
    return { status: "conflict", reason: "This notification has no suggestion to resolve." };
  }

  if (action === "dismiss") {
    const updated = await setSuggestionResolution(userId, notificationId, "dismissed");
    return { status: "ok", notification: toDto(updated) };
  }

  // action === "accept": move the matched application first, then mark the
  // suggestion accepted. If the application was deleted since the suggestion
  // was made, there's nothing left to move — dismiss instead of pretending it worked.
  const { data: appRow, error: appError } = await supabaseAdmin
    .from("applications")
    .update({ status: row.suggested_status })
    .eq("id", row.application_id)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  if (appError) throw new Error(appError.message);

  if (!appRow) {
    const updated = await setSuggestionResolution(userId, notificationId, "dismissed");
    return { status: "application_gone", notification: toDto(updated) };
  }

  const updated = await setSuggestionResolution(userId, notificationId, "accepted");
  return { status: "ok", notification: toDto(updated) };
}

async function setSuggestionResolution(
  userId: string,
  notificationId: string,
  resolution: SuggestionResolution
): Promise<EmailNotificationRow> {
  const { data, error } = await supabaseAdmin
    .from("email_notifications")
    .update({ suggestion_resolution: resolution })
    .eq("user_id", userId)
    .eq("id", notificationId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as EmailNotificationRow;
}
