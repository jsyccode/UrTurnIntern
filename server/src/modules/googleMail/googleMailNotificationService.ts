import { supabaseAdmin } from "../../lib/supabase.js";
import { decryptSecret } from "../../lib/tokenCrypto.js";
import { classifyInternshipEmail } from "./emailClassificationService.js";
import {
  getGmailMessage,
  searchGmailMessages,
  type GmailMessage,
  type GmailMessagePart,
} from "./googleMailOAuthService.js";
import { getMailConnection } from "./googleMailConnectionService.js";
import { refreshMailAccessToken } from "./googleMailOAuthService.js";
import type {
  EmailNotificationDto,
  EmailNotificationRow,
  EmailScanResult,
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

  let scanned = 0;
  let created = 0;
  let skipped = 0;

  for (const candidate of candidates) {
    const existing = await findExistingNotification(userId, candidate.id);
    if (existing) {
      skipped += 1;
      continue;
    }

    const message = await getGmailMessage(tokens.access_token, candidate.id);
    scanned += 1;
    const parsed = parseGmailMessage(message);
    const classification = await classifyInternshipEmail(parsed);

    if (
      !classification.isInternshipRelated ||
      classification.kind === "other" ||
      classification.confidence < 0.62
    ) {
      skipped += 1;
      continue;
    }

    const { error } = await supabaseAdmin.from("email_notifications").upsert({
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
      received_at: parsed.receivedAt,
    });
    if (error) throw new Error(error.message);
    created += 1;
  }

  return { scanned, created, skipped };
}

async function findExistingNotification(userId: string, messageId: string) {
  const { data, error } = await supabaseAdmin
    .from("email_notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("gmail_message_id", messageId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

function parseGmailMessage(message: GmailMessage): {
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
    receivedAt: row.received_at,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}
