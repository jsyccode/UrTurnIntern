import { env } from "../../config/env.js";

// Low-level Google OAuth + Calendar REST helpers. No DB access here. We call
// Google's HTTP endpoints directly with the built-in `fetch` (Node 18+), so no
// Google SDK dependency is needed.

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";

// Bounds every call to Google below so a stalled connection fails after a
// bounded wait instead of hanging the caller indefinitely. Google's APIs
// normally answer in well under a second, so 10s is a generous ceiling, not a
// tuned budget — no need for this to be env-configurable.
const FETCH_TIMEOUT_MS = 10_000;

// Narrow, privacy-preserving scopes: manage ONLY our own app-created calendar,
// and read free/busy availability (no event details). Verified against
// https://developers.google.com/workspace/calendar/api/auth
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.app.created",
  "https://www.googleapis.com/auth/calendar.freebusy",
];

// Thrown when a Google token request fails. `invalidGrant` is true when Google
// reports the refresh token is dead/revoked (HTTP 400 `invalid_grant`) — common
// in Testing mode, where refresh tokens expire after ~7 days. Callers use this
// to prompt a reconnect instead of treating it as a transient error.
export class GoogleTokenError extends Error {
  invalidGrant: boolean;
  constructor(message: string, invalidGrant: boolean) {
    super(message);
    this.name = "GoogleTokenError";
    this.invalidGrant = invalidGrant;
  }
}

// Thrown when Google says the event we're patching no longer exists (404/410),
// e.g. the user deleted it by hand or it lives in an old calendar from a
// previous connection. Callers treat the stored google_event_id as stale and
// re-create the event instead of failing the whole sync.
export class StaleEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaleEventError";
  }
}

export function isGoogleConfigured(): boolean {
  return Boolean(
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI
  );
}

function requireConfig(): {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
} {
  if (!isGoogleConfigured()) {
    throw new Error(
      "Google Calendar is not configured (set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI)"
    );
  }
  return {
    clientId: env.GOOGLE_CLIENT_ID as string,
    clientSecret: env.GOOGLE_CLIENT_SECRET as string,
    redirectUri: env.GOOGLE_REDIRECT_URI as string,
  };
}

// Build the Google consent URL the user is sent to. `access_type=offline` +
// `prompt=consent` ensures we receive a refresh token; `select_account` forces
// the account picker so a user with multiple Google sessions doesn't silently
// connect the wrong one.
export function buildAuthUrl(state: string, loginHint?: string): string {
  const { clientId, redirectUri } = requireConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "select_account consent",
    state,
  });
  // Omitted `include_granted_scopes`: each feature's token must stay scoped to
  // ONLY what it asked for, not accumulate scopes granted to other features.
  if (loginHint) params.set("login_hint", loginHint);
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

export type GoogleTokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
};

export async function exchangeCodeForTokens(
  code: string
): Promise<GoogleTokenResponse> {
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
    throw new Error(`Google token exchange failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as GoogleTokenResponse;
}

export async function refreshAccessToken(
  refreshToken: string
): Promise<GoogleTokenResponse> {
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
    throw new GoogleTokenError(
      `Google token refresh failed: ${res.status} ${body}`,
      invalidGrant
    );
  }
  return (await res.json()) as GoogleTokenResponse;
}

// Best-effort revoke (used on disconnect). Failures are swallowed by the caller.
export async function revokeToken(token: string): Promise<void> {
  await fetch(`${REVOKE_ENDPOINT}?token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
}

// Create the dedicated secondary calendar in the user's account and return its
// id. With the `calendar.app.created` scope the app can only ever touch this
// calendar — never the user's personal events.
export async function createAppCalendar(accessToken: string): Promise<string> {
  const res = await fetch(`${CALENDAR_API}/calendars`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ summary: "InternshipTracker" }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Create calendar failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { id: string };
  return data.id;
}

function addDaysIso(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Insert an all-day event. Google treats `end.date` as exclusive, so it's the
// day after `dateStr`. Returns the new event id.
export async function insertAllDayEvent(
  accessToken: string,
  calendarId: string,
  summary: string,
  dateStr: string,
  description?: string
): Promise<string> {
  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary,
        description,
        start: { date: dateStr },
        end: { date: addDaysIso(dateStr, 1) },
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    throw new Error(`Insert event failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function patchAllDayEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  summary: string,
  dateStr: string
): Promise<void> {
  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary,
        start: { date: dateStr },
        end: { date: addDaysIso(dateStr, 1) },
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }
  );
  if (res.status === 404 || res.status === 410) {
    throw new StaleEventError(`Patch event failed: ${res.status} ${await res.text()}`);
  }
  if (!res.ok) {
    throw new Error(`Patch event failed: ${res.status} ${await res.text()}`);
  }
}

// Insert a timed event (used for interviews). `startIso`/`endIso` are full
// RFC3339 timestamps with a UTC `Z` offset, so Google stores the exact instant
// and shows it in the viewer's timezone — no separate timeZone field needed.
export async function insertTimedEvent(
  accessToken: string,
  calendarId: string,
  summary: string,
  startIso: string,
  endIso: string,
  description?: string
): Promise<string> {
  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary,
        description,
        start: { dateTime: startIso },
        end: { dateTime: endIso },
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    throw new Error(`Insert timed event failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function patchTimedEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  summary: string,
  startIso: string,
  endIso: string
): Promise<void> {
  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary,
        start: { dateTime: startIso },
        end: { dateTime: endIso },
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }
  );
  if (res.status === 404 || res.status === 410) {
    throw new StaleEventError(
      `Patch timed event failed: ${res.status} ${await res.text()}`
    );
  }
  if (!res.ok) {
    throw new Error(`Patch timed event failed: ${res.status} ${await res.text()}`);
  }
}

export type BusyInterval = { start: string; end: string };

// Query free/busy across the given calendars for a window. With the
// `calendar.freebusy` scope this returns ONLY busy blocks (start/end) — never
// event titles or details — so we learn when the user is busy without seeing
// what they're doing. Calendars Google can't read are skipped silently.
export async function queryFreeBusy(
  accessToken: string,
  calendarIds: string[],
  timeMin: string,
  timeMax: string
): Promise<BusyInterval[]> {
  const res = await fetch(`${CALENDAR_API}/freeBusy`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      timeMin,
      timeMax,
      items: calendarIds.map((id) => ({ id })),
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`FreeBusy query failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as {
    calendars?: Record<string, { busy?: BusyInterval[] }>;
  };
  const busy: BusyInterval[] = [];
  for (const cal of Object.values(data.calendars ?? {})) {
    for (const b of cal.busy ?? []) busy.push({ start: b.start, end: b.end });
  }
  return busy;
}

export async function deleteEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }
  );
  // 404 / 410 mean it's already gone — treat as success.
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Delete event failed: ${res.status} ${await res.text()}`);
  }
}

// Delete the dedicated InternshipTracker calendar (and all its events) from the
// user's account. Used on disconnect to remove our footprint.
export async function deleteAppCalendar(
  accessToken: string,
  calendarId: string
): Promise<void> {
  const res = await fetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Delete calendar failed: ${res.status} ${await res.text()}`);
  }
}
