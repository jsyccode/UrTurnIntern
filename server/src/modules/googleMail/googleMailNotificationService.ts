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
import { getMailConnection, saveMailConnection } from "./googleMailConnectionService.js";
import { refreshMailAccessToken } from "./googleMailOAuthService.js";
import { selectUnseenMessages } from "./scanSelection.js";
import type {
  EmailNotificationDto,
  EmailNotificationRow,
  EmailScanResult,
  SuggestionResolution,
} from "./googleMailTypes.js";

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

export async function scanGoogleMail(userId: string): Promise<EmailScanResult> {
  const connection = await getMailConnection(userId);
  if (!connection) {
    throw new Error("Google Mail is not connected");
  }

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

  let scanned = 0;
  let created = 0;
  let skipped = 0;

  for (const candidate of toProcess) {
    const message = await getGmailMessage(tokens.access_token, candidate.id);
    scanned += 1;
    const parsed = parseGmailMessage(message);
    const classification = await classifyInternshipEmail(parsed);

    if (
      classification.isInternshipRelated &&
      classification.kind !== "other" &&
      classification.confidence >= 0.62
    ) {
      const suggestion = buildSuggestion(
        { company: classification.company, role: classification.role, kind: classification.kind },
        apps
      );

      const { error } = await supabaseAdmin.from("email_notifications").upsert(
        {
          user_id: userId,
          gmail_message_id: message.id,
          gmail_thread_id: message.threadId,
          gmail_history_id: message.historyId ?? null,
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
          application_id: suggestion?.applicationId ?? null,
          suggested_status: suggestion?.suggestedStatus ?? null,
          received_at: parsed.receivedAt,
        },
        { onConflict: "user_id,gmail_message_id" }
      );
      if (error) throw new Error(error.message);
      created += 1;
    } else {
      skipped += 1;
    }

    // Recorded last, and only once classification has actually completed: if
    // classifyInternshipEmail throws (e.g. a transient AI failure), the
    // message stays unseen so the next scan retries it instead of skipping
    // it forever.
    await recordScannedMessage(userId, message.id);
  }

  return { scanned, created, skipped };
}

async function fetchMatchableApplications(userId: string): Promise<MatchableApplication[]> {
  const { data, error } = await supabaseAdmin
    .from("applications")
    .select("id, company, role, status")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return (data as MatchableApplication[] | null) ?? [];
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
  historyId: string | null;
}): Promise<void> {
  // Save unconditionally, first, exactly like before seeding existed — a
  // transient failure in the history check or the seed below must never cost
  // the user a freshly-obtained, single-use OAuth token.
  await saveMailConnection({
    userId: params.userId,
    refreshToken: params.refreshToken,
    emailAddress: params.emailAddress,
    historyId: params.historyId,
  });

  // Best-effort: seeding is an optimization (skip the existing inbox), not a
  // correctness requirement — if this fails, the user's first real scan just
  // processes their existing matching inbox instead of skipping it. Must
  // never block or fail the connect flow itself.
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
  const current =
    part.mimeType === mimeType && part.body?.data
      ? [decodeBase64Url(part.body.data)]
      : [];
  const nested = (part.parts ?? []).flatMap((child) => collectBodyParts(child, mimeType));
  return [...current, ...nested];
}

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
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
