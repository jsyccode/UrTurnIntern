import { supabaseAdmin } from "../../lib/supabase.js";
import { decryptSecret, encryptSecret } from "../../lib/tokenCrypto.js";
import { GoogleTokenError, refreshAccessToken } from "./googleOAuthService.js";

// Persistence for Google connections. Uses `supabaseAdmin` (service role) since
// the table is locked down with RLS-and-no-policies.

type ConnectionRow = {
  user_id: string;
  refresh_token_encrypted: string;
  calendar_id: string;
  connected_at: string;
  updated_at: string;
};

export async function saveConnection(
  userId: string,
  refreshToken: string,
  calendarId: string
): Promise<void> {
  const { error } = await supabaseAdmin
    .from("google_calendar_connections")
    .upsert({
      user_id: userId,
      refresh_token_encrypted: encryptSecret(refreshToken),
      calendar_id: calendarId,
      updated_at: new Date().toISOString(),
    });
  if (error) throw new Error(error.message);
}

export async function getConnection(userId: string): Promise<ConnectionRow | null> {
  const { data, error } = await supabaseAdmin
    .from("google_calendar_connections")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ConnectionRow | null) ?? null;
}

export async function isConnected(userId: string): Promise<boolean> {
  return (await getConnection(userId)) !== null;
}

// Health of a user's Google connection:
//   'none'    — never connected (no stored row)
//   'healthy' — connected and the refresh token still works
//   'expired' — connected but Google rejected the refresh token (needs reconnect)
// Unlike `isConnected`, this actually exercises the refresh token against Google,
// so the UI can tell a live connection from a dead one. Transient failures
// (network/5xx) are reported as 'healthy' so we don't cry wolf on a blip.
export type ConnectionHealth = "none" | "healthy" | "expired";

export async function getConnectionHealth(
  userId: string
): Promise<ConnectionHealth> {
  const connection = await getConnection(userId);
  if (!connection) return "none";
  try {
    await refreshAccessToken(decryptSecret(connection.refresh_token_encrypted));
    return "healthy";
  } catch (err) {
    if (err instanceof GoogleTokenError && err.invalidGrant) return "expired";
    return "healthy";
  }
}

export async function deleteConnection(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("google_calendar_connections")
    .delete()
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

// Remove all deadline -> event links for a user (used on disconnect so a future
// reconnect re-syncs cleanly into the freshly-created calendar).
export async function deleteEventLinks(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("google_calendar_event_links")
    .delete()
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

// Interviews store their Google id on the calendar_events row itself (not in
// the links table), so connect/disconnect must clear those too — otherwise the
// next sync patches event ids that only existed in the old calendar and Google
// answers 404.
export async function clearInterviewEventIds(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("calendar_events")
    .update({ google_event_id: null })
    .eq("user_id", userId)
    .not("google_event_id", "is", null);
  if (error) throw new Error(error.message);
}

// Fresh access token + app calendar id for a connected user, or null if the
// user hasn't connected Google. Used by deadline/interview push and FreeBusy
// conflict checks.
export async function getAccessContext(
  userId: string
): Promise<{ accessToken: string; calendarId: string } | null> {
  const connection = await getConnection(userId);
  if (!connection) return null;
  const refreshToken = decryptSecret(connection.refresh_token_encrypted);
  const tokens = await refreshAccessToken(refreshToken);
  return { accessToken: tokens.access_token, calendarId: connection.calendar_id };
}
