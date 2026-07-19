import { supabase } from './supabase'
import { api } from './api'

// "Continue with Google" sign-in: requests identity scopes PLUS both feature
// scopes (Gmail read + our dedicated Calendar) in the SAME consent screen, so
// App.tsx's post-redirect bootstrap can register both connections from one
// grant — no separate "Connect Gmail" / "Connect Calendar" clicks needed
// afterward. Requires Supabase's Google provider to be configured with the
// SAME Google Cloud OAuth client the app already uses (see
// docs/google-signin-setup.md).
const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.freebusy',
].join(' ')

// Kicks off Supabase's Google OAuth redirect (navigates the browser away).
// `access_type=offline` + `prompt=consent select_account` are what make
// Supabase hand back a `provider_refresh_token` on the session that lands
// after the redirect — without them Google only issues a short-lived access
// token and nothing we can bootstrap from later.
export async function signInWithGoogle(): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      scopes: GOOGLE_SCOPES,
      queryParams: { access_type: 'offline', prompt: 'consent select_account' },
    },
  })
  return { error: error?.message ?? null }
}

export type GoogleBootstrapResult = {
  gmail: 'connected' | 'error'
  calendar: 'connected' | 'error'
}

// POST the provider refresh token Supabase captured from the combined
// consent to the server, which turns it into BOTH a Gmail connection and a
// Calendar connection. Called once from App.tsx right after the OAuth
// redirect lands.
export function bootstrapGoogleConnections(
  providerRefreshToken: string,
  accessToken: string
): Promise<GoogleBootstrapResult> {
  return api<GoogleBootstrapResult>('/api/google/bootstrap', {
    method: 'POST',
    accessToken,
    body: { providerRefreshToken },
  })
}

export type GoogleDisconnectResult = {
  gmail: 'disconnected' | 'error'
  calendar: 'disconnected' | 'error'
}

// The single disconnect action for the whole app (Notifications page only)
// — tears down BOTH the Gmail and Calendar connections together, mirroring
// bootstrap, since the user only ever sees "one" Google connection.
export function disconnectGoogleConnections(accessToken: string): Promise<GoogleDisconnectResult> {
  return api<GoogleDisconnectResult>('/api/google/disconnect', {
    method: 'POST',
    accessToken,
  })
}
