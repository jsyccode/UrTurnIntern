import { supabaseAdmin } from "../../lib/supabase.js";
import { decryptSecret, encryptSecret } from "../../lib/tokenCrypto.js";
import {
  GoogleMailTokenError,
  refreshMailAccessToken,
  revokeMailToken,
} from "./googleMailOAuthService.js";

type MailConnectionRow = {
  user_id: string;
  refresh_token_encrypted: string;
  email_address: string | null;
  last_scanned_at: string | null;
  connected_at: string;
  updated_at: string;
};

// "unknown" covers a health check that failed for a reason OTHER than a
// confirmed revoked grant (e.g. Google was briefly unreachable) — it must
// never collapse into "healthy", or a transient hiccup would be reported to
// the user as a confident, false "connected" status.
export type MailConnectionHealth = "none" | "healthy" | "expired" | "unknown";

// Short-lived cache so repeated status checks (e.g. reopening the
// notifications page) don't each force a real token refresh against Google
// just to answer a yes/no question. Cleared on connect/disconnect so those
// actions are reflected immediately instead of waiting out the TTL.
const HEALTH_CACHE_TTL_MS = 5 * 60 * 1000;
const healthCache = new Map<string, { health: MailConnectionHealth; checkedAt: number }>();

export async function saveMailConnection(params: {
  userId: string;
  refreshToken: string;
  emailAddress?: string | null;
}): Promise<void> {
  const { error } = await supabaseAdmin
    .from("google_mail_connections")
    .upsert({
      user_id: params.userId,
      refresh_token_encrypted: encryptSecret(params.refreshToken),
      email_address: params.emailAddress ?? null,
      updated_at: new Date().toISOString(),
    });
  if (error) throw new Error(error.message);
  healthCache.delete(params.userId);
}

export async function getMailConnection(
  userId: string
): Promise<MailConnectionRow | null> {
  const { data, error } = await supabaseAdmin
    .from("google_mail_connections")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as MailConnectionRow | null) ?? null;
}

// Every user currently connected — the roster the scheduled batch scan walks.
export async function listConnectedMailUserIds(): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from("google_mail_connections")
    .select("user_id");
  if (error) throw new Error(error.message);
  return (data as { user_id: string }[] | null ?? []).map((row) => row.user_id);
}

export async function getMailConnectionHealth(
  userId: string
): Promise<MailConnectionHealth> {
  const cached = healthCache.get(userId);
  if (cached && Date.now() - cached.checkedAt < HEALTH_CACHE_TTL_MS) {
    return cached.health;
  }

  const health = await checkMailConnectionHealth(userId);
  healthCache.set(userId, { health, checkedAt: Date.now() });
  return health;
}

async function checkMailConnectionHealth(userId: string): Promise<MailConnectionHealth> {
  const connection = await getMailConnection(userId);
  if (!connection) return "none";
  try {
    await refreshMailAccessToken(decryptSecret(connection.refresh_token_encrypted));
    return "healthy";
  } catch (err) {
    if (err instanceof GoogleMailTokenError && err.invalidGrant) return "expired";
    return "unknown";
  }
}

// A manual "Scan Gmail" click and the scheduled poll both call the same
// underlying scanGoogleMail — nothing stops them running concurrently for the
// same user, since the poll runs in a separate OS process a client-side
// "disabled while busy" button can't see. That doesn't corrupt anything (the
// notification upsert is keyed by user+message, so it just collapses to one
// row either way), but it does waste a full duplicate AI classification pass
// over the same emails. This cooldown exists to cut that off cheaply, not to
// guarantee zero overlap — see recordMailScanAttempt/manualScanCooldownRemainingMs.
export const MANUAL_SCAN_COOLDOWN_MS = 5 * 60 * 1000;

// Pure: given the connection's last-scan timestamp and the current time, how
// much longer (ms) until a manual scan should be allowed. 0 means allowed now
// — mirrors computeSpacingWait's shape (aiGateway.ts) on purpose.
export function manualScanCooldownRemainingMs(
  lastScannedAt: string | null,
  now: number
): number {
  if (!lastScannedAt) return 0;
  const elapsed = now - new Date(lastScannedAt).getTime();
  return Math.max(0, MANUAL_SCAN_COOLDOWN_MS - elapsed);
}

// Called at the start of every scanGoogleMail run (manual or scheduled) so
// the cooldown above reflects ANY scan attempt, not just manual ones —
// otherwise a manual click seconds after the scheduled poll already started
// scanning this same user would still race it.
export async function recordMailScanAttempt(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("google_mail_connections")
    .update({ last_scanned_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

export async function deleteMailConnection(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("google_mail_connections")
    .delete()
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  healthCache.delete(userId);
}

// Shared by the standalone DELETE /api/google-mail/connect handler and the
// combined disconnect-both endpoint — revoke at Google (best effort) then
// drop the stored connection either way.
export async function disconnectMailConnection(userId: string): Promise<void> {
  const connection = await getMailConnection(userId);
  if (!connection) return;
  try {
    await revokeMailToken(decryptSecret(connection.refresh_token_encrypted));
  } catch {
    // Ignore revoke failures; dropping our encrypted copy is the important part.
  }
  await deleteMailConnection(userId);
}
