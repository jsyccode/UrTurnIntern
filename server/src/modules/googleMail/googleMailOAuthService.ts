import { env } from "../../config/env.js";

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1";

// Bounds every call to Google below so a stalled connection fails after a
// bounded wait instead of hanging the caller (a live connect/sync request, or
// the scheduled batch scan's sequential per-user loop) indefinitely. Google's
// APIs normally answer in well under a second, so 10s is a generous ceiling,
// not a tuned budget — no need for this to be env-configurable.
const FETCH_TIMEOUT_MS = 10_000;

export const GOOGLE_MAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
];

export class GoogleMailTokenError extends Error {
  invalidGrant: boolean;
  constructor(message: string, invalidGrant: boolean) {
    super(message);
    this.name = "GoogleMailTokenError";
    this.invalidGrant = invalidGrant;
  }
}

export type GoogleMailTokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
};

export type GmailProfile = {
  emailAddress: string;
  messagesTotal?: number;
  threadsTotal?: number;
};

export type GmailListMessage = {
  id: string;
  threadId: string;
};

export type GmailMessagePart = {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number };
  parts?: GmailMessagePart[];
};

export type GmailMessage = {
  id: string;
  threadId: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailMessagePart;
};

export function isGoogleMailConfigured(): boolean {
  return Boolean(
    env.GOOGLE_CLIENT_ID &&
      env.GOOGLE_CLIENT_SECRET &&
      env.GOOGLE_GMAIL_REDIRECT_URI
  );
}

function requireConfig(): {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
} {
  if (!isGoogleMailConfigured()) {
    throw new Error(
      "Google Mail is not configured (set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_GMAIL_REDIRECT_URI)"
    );
  }
  return {
    clientId: env.GOOGLE_CLIENT_ID as string,
    clientSecret: env.GOOGLE_CLIENT_SECRET as string,
    redirectUri: env.GOOGLE_GMAIL_REDIRECT_URI as string,
  };
}

export function buildMailAuthUrl(state: string, loginHint?: string): string {
  const { clientId, redirectUri } = requireConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_MAIL_SCOPES.join(" "),
    access_type: "offline",
    // "select_account" forces Google's account picker (useful when the user is
    // signed into multiple Google accounts in-browser); "consent" is kept so a
    // refresh token is issued every time, not just on first-ever consent.
    prompt: "select_account consent",
    state,
  });
  // Omitted `include_granted_scopes`: each feature's token must stay scoped to
  // ONLY what it asked for, not accumulate scopes granted to other features.
  if (loginHint) params.set("login_hint", loginHint);
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

export async function exchangeMailCodeForTokens(
  code: string
): Promise<GoogleMailTokenResponse> {
  const { clientId, clientSecret, redirectUri } = requireConfig();
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Google Mail token exchange failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as GoogleMailTokenResponse;
}

export async function refreshMailAccessToken(
  refreshToken: string
): Promise<GoogleMailTokenResponse> {
  const { clientId, clientSecret } = requireConfig();
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text();
    const invalidGrant = res.status === 400 && body.includes("invalid_grant");
    throw new GoogleMailTokenError(
      `Google Mail token refresh failed: ${res.status} ${body}`,
      invalidGrant
    );
  }
  return (await res.json()) as GoogleMailTokenResponse;
}

export async function revokeMailToken(token: string): Promise<void> {
  await fetch(`${REVOKE_ENDPOINT}?token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
}

export async function getGmailProfile(accessToken: string): Promise<GmailProfile> {
  const res = await fetch(`${GMAIL_API}/users/me/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Get Gmail profile failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as GmailProfile;
}

export async function searchGmailMessages(params: {
  accessToken: string;
  query: string;
  maxResults: number;
}): Promise<GmailListMessage[]> {
  const url = new URL(`${GMAIL_API}/users/me/messages`);
  url.searchParams.set("q", params.query);
  url.searchParams.set("maxResults", String(params.maxResults));
  // Gmail excludes SPAM and TRASH from list results by default; opt in so
  // legitimate company replies caught by the spam filter still get scanned.
  // Trash is excluded again via "-in:trash" in the search query.
  url.searchParams.set("includeSpamTrash", "true");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${params.accessToken}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Search Gmail messages failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { messages?: GmailListMessage[] };
  return data.messages ?? [];
}

export async function getGmailMessage(
  accessToken: string,
  messageId: string
): Promise<GmailMessage> {
  const url = new URL(`${GMAIL_API}/users/me/messages/${encodeURIComponent(messageId)}`);
  url.searchParams.set("format", "full");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Get Gmail message failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as GmailMessage;
}
