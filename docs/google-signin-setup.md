# "Continue with Google" sign-in — setup

Manual, one-time setup so the combined Google sign-in button (profile +
Gmail read + Calendar scopes in one consent) works end-to-end. Local dev
already gets `[auth.external.google]` from `supabase/config.toml`; this doc
covers the piece that can't live in the repo: the hosted Supabase project.

## 1. Enable the Google provider on the hosted Supabase project

In the Supabase dashboard: **Authentication → Providers → Google**.

Use the **same Google Cloud OAuth client** the app already uses for its
Calendar/Gmail features (the client backing `GOOGLE_CLIENT_ID` /
`GOOGLE_CLIENT_SECRET` in `server/.env`) — not a separate one. This is what
lets a single `provider_refresh_token` from Supabase's sign-in flow work
against both the Gmail and Calendar APIs.

- Client ID: same value as `GOOGLE_CLIENT_ID`
- Client Secret: same value as `GOOGLE_CLIENT_SECRET`

## 2. Add authorized redirect URIs in Google Cloud Console

Google Cloud Console → APIs & Services → Credentials → (your OAuth client) →
Authorized redirect URIs. Add:

- `https://<project-ref>.supabase.co/auth/v1/callback` (hosted project)
- `http://127.0.0.1:54321/auth/v1/callback` (local Supabase, matches
  `supabase/config.toml`'s default `auth.external_url`)

Replace `<project-ref>` with the actual Supabase project ref — don't hardcode
a specific one here.

## 3. Testing-mode note

The OAuth app is in Google's **Testing** publishing status, so only users
added as **test users** (Google Cloud Console → OAuth consent screen → Test
users) can complete the consent screen. Add any teammate/tester's Google
account there before they try "Continue with Google".

## 4. Why the refresh token shows up at all

Supabase only returns `provider_refresh_token` on the session because the
client requests `access_type=offline` and `prompt=consent select_account`
(see `client/src/lib/googleAuth.ts`). Without both, Google either skips the
refresh token entirely or reuses a stale grant silently. It arrives on the
session exactly once, on the first post-redirect auth event — `App.tsx`
posts it to `POST /api/google/bootstrap` right then and never again for that
grant.
