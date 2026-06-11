import { supabaseAdmin } from "../../lib/supabase.js";
import { decryptSecret, encryptSecret } from "../../lib/tokenCrypto.js";
import { refreshAccessToken } from "./googleOAuthService.js";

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

// Fresh access token + app calendar id for a connected user, or null if the
// user hasn't connected Google. Used by FreeBusy/push (Phase 2 next steps).
export async function getAccessContext(
  userId: string
): Promise<{ accessToken: string; calendarId: string } | null> {
  const connection = await getConnection(userId);
  if (!connection) return null;
  const refreshToken = decryptSecret(connection.refresh_token_encrypted);
  const tokens = await refreshAccessToken(refreshToken);
  return { accessToken: tokens.access_token, calendarId: connection.calendar_id };
}
