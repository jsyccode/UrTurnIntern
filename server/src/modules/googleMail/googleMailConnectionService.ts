import { supabaseAdmin } from "../../lib/supabase.js";
import { decryptSecret, encryptSecret } from "../../lib/tokenCrypto.js";
import {
  GoogleMailTokenError,
  refreshMailAccessToken,
} from "./googleMailOAuthService.js";

type MailConnectionRow = {
  user_id: string;
  refresh_token_encrypted: string;
  email_address: string | null;
  history_id: string | null;
  connected_at: string;
  updated_at: string;
};

export type MailConnectionHealth = "none" | "healthy" | "expired";

export async function saveMailConnection(params: {
  userId: string;
  refreshToken: string;
  emailAddress?: string | null;
  historyId?: string | null;
}): Promise<void> {
  const { error } = await supabaseAdmin
    .from("google_mail_connections")
    .upsert({
      user_id: params.userId,
      refresh_token_encrypted: encryptSecret(params.refreshToken),
      email_address: params.emailAddress ?? null,
      history_id: params.historyId ?? null,
      updated_at: new Date().toISOString(),
    });
  if (error) throw new Error(error.message);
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

export async function getMailConnectionHealth(
  userId: string
): Promise<MailConnectionHealth> {
  const connection = await getMailConnection(userId);
  if (!connection) return "none";
  try {
    await refreshMailAccessToken(decryptSecret(connection.refresh_token_encrypted));
    return "healthy";
  } catch (err) {
    if (err instanceof GoogleMailTokenError && err.invalidGrant) return "expired";
    return "healthy";
  }
}

export async function deleteMailConnection(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("google_mail_connections")
    .delete()
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

export async function getMailAccessContext(
  userId: string
): Promise<{ accessToken: string; emailAddress: string | null } | null> {
  const connection = await getMailConnection(userId);
  if (!connection) return null;
  const refreshToken = decryptSecret(connection.refresh_token_encrypted);
  const tokens = await refreshMailAccessToken(refreshToken);
  return { accessToken: tokens.access_token, emailAddress: connection.email_address };
}
