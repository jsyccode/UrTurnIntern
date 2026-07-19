# Google OAuth (Gmail + Calendar) — Handoff

Written at the end of a long working session to hand off to a fresh Claude session. Read this
before re-analysing the OAuth/Gmail-scanning system — most of what a fresh review would flag has
already been found, decided on, or fixed here. Don't re-litigate the "Decisions already made"
section without new information; do treat "Still outstanding" as the real work list.

---

## 0. FIRST: uncommitted work sitting in the working tree

As of this handoff, branch `gmail-scan-integration` has **uncommitted changes** covering the
entire "Google-only signup + single connect/disconnect point" redesign (§5 below). Nothing has
been lost — `git status` will show it — but it should be reviewed and committed (or discarded)
before starting new work on top of it. Run `git status` / `git diff` first thing.

The branch itself has also **never been pushed to GitHub** — it only exists on this machine. Your
teammate (who authored `mas/google-integrations`) does not know this reconciliation happened.

---

## 1. The original scope + scalability critique — resolved or not, stated plainly

A full code review early this session flagged two HIGH-severity issues. This is the honest
scorecard on both, since most of the session's work either fixed, mitigated, or explicitly
declined to fix them — a fresh session should not re-flag these as if new.

### 1a. SCOPE — "Gmail scanning requests `gmail.readonly`, full mailbox read access, far broader
than the feature needs; this is a Google 'restricted' scope requiring a paid verification process
for real users."

**Status: NOT resolved technically. Resolved as a conscious business decision instead.**

- The scope itself was never narrowed — there isn't a smaller Gmail scope that still allows reading
  email bodies (required for AI classification), so this was never really fixable in code.
- The decision made: stay on Google's free, unverified "Testing" publishing status, permanently
  capped at 100 manually-whitelisted users (Google Cloud Console → OAuth consent screen → Test
  users), and explicitly **not** pay for the verification/CASA assessment that would remove the
  cap. This assumes the user base stays under ~100 people.
- **This got more consequential, not less, later in the session**: the scope request moved from an
  opt-in "Connect Gmail" button to the *primary sign-up flow itself* (§5). Every new account now
  hits this restriction at signup, not just people who wanted email scanning specifically. That was
  a deliberate trade the user chose ("anyone who uses the app naturally should have access to this
  feature"), but it means the scope restriction's blast radius is now the whole app's growth ceiling,
  not just one feature's.
- **Open tension, explicitly not resolved**: the user's stated goal ("anyone who uses the app
  naturally should have this feature") is in direct conflict with a manual 100-person whitelist.
  This was acknowledged and deliberately left open pending real usage numbers — raise it again if
  the user base is approaching that number.

### 1b. SCALABILITY — "The scan is synchronous, can take minutes in one HTTP request, blocks the UI
with no progress indicator or way to cancel."

**Status: NOT fixed. Meaningfully softened for the common case; worst case is unchanged.**

- What was built: a "seen-message" ledger (`google_mail_scanned_messages` table +
  `selectUnseenMessages` in `server/src/modules/googleMail/scanSelection.ts`) that makes a scan stop
  as soon as it hits mail it's already looked at, instead of re-walking up to 30 candidates every
  time. In steady state (most days, for most users) this makes a scan fast — often just 1 API call.
- **What this does NOT fix**: the underlying design is still "click a button → the server does the
  whole scan synchronously in one request → the response comes back when it's done." The very first
  scan for any user, or a sudden burst of many new relevant emails, still runs the full multi-minute
  process in one blocking HTTP call, with no progress indicator, no way to cancel, and no client-side
  timeout. This was explicitly flagged as unfixed, not forgotten.
- **Also not fixed**: no rate-limit/cooldown exists on the manual "Scan Gmail" button — nothing stops
  rapid repeated clicks, each re-triggering the expensive path above.
- **Also not fixed**: Gmail search is still capped at the 30 most recent matching results per scan,
  with no true pagination/incremental sync via Gmail's `history.list` API. The `history_id` column
  that would support this exists in the schema but was never wired up — the seen-ledger approach
  makes this cap mostly harmless in steady state (nothing past the first unseen message matters
  once you've caught up) but it is a real gap for a first-ever scan against a very active mailbox.
- **The actual "scale to many users" work was never built.** Everything above was groundwork
  *for* an automated multi-user polling system (an internal endpoint looping over every connected
  user on a schedule) — that system itself (the endpoint, its per-user fault isolation, its tests,
  the cron trigger) was never implemented. This was the *original* ask that started this whole
  thread ("scan email automatically, like a webhook") and it got sidetracked by discovering a
  teammate's parallel branch and redesigning the auth flow instead. **If automated scanning is
  still wanted, essentially none of it exists yet — only its prerequisites do.**

### Related MEDIUM items from the same original review — for completeness

- Junk (non-matching) emails being re-classified by the AI on every scan: **fixed** (same
  seen-ledger mechanism above records every message looked at, not just matches).
- No test coverage on the module: **substantially fixed** — dedup logic and email-body parsing now
  have real unit tests; a teammate's parallel branch added more (OAuth URL building, company/role
  matching).
- Email classification bypassing the app's shared AI rate-limit queue (found mid-session while
  designing the polling feature, not in the original review): **fixed** — now routed through
  `generateContentGoverned`.

---

## 2. Branch state

- Working branch: **`gmail-scan-integration`**, created by merging two branches that had
  independently modified the same Gmail-scanning code:
  - `gmail-scan-hardening` (this session's dedup/AI-gateway/health-check fixes)
  - `origin/mas/google-integrations` (a teammate's combined-sign-in + suggestion-matching feature,
    pushed to GitHub mid-session, not yet merged to `main`)
- The merge required hand-resolving one real structural conflict in `scanGoogleMail`
  (`server/src/modules/googleMail/googleMailNotificationService.ts`) — both sides had rewritten the
  same loop. Resolved by combining both (seen-ledger dedup as the candidate-selection strategy +
  suggestion-matching fields folded into the same DB write). Verified working post-merge.
- `origin/main` itself is further behind — `mas/google-integrations` was never merged to `main`
  either. Three branches are currently diverged: `main`, `origin/mas/google-integrations`,
  `gmail-scan-integration` (local, ahead of both).

---

## 3. Other decisions made this session — do not re-litigate without new input

1. **Signup is Google-only.** The email/password signup form was intentionally removed
   (`client/src/features/auth/components/SignUpPage.tsx`) so every new account gets Gmail +
   Calendar connected automatically at signup.
2. **Login still supports email/password** for pre-existing accounts (untouched) — only *signup*
   was restricted.
3. **One connect point, one disconnect point, both on the Notifications page only.** The calendar
   sidebar (`GoogleConnect.tsx`) is intentionally read-only status display now — this was a direct
   fix for a real bug (disconnecting Calendar left Gmail connected, since they were two independent
   DB rows/flows) plus an explicit user request to consolidate.
4. **Per-user vs. shared Gemini API key**: explicitly **deferred**, not decided. Currently shared
   (one `GEMINI_API_KEY` for the whole app/all users) — becomes more relevant once/if automated
   multi-user polling (§1b) is built.

---

## 4. What's fixed and verified (typecheck + lint + tests passing at each step)

- Seen-ledger dedup: `google_mail_scanned_messages` table (migration
  `20260718000001_create_google_mail_scanned_messages.sql`) + `scanSelection.ts` (tested).
- AI gateway routing fix in `emailClassificationService.ts`.
- Connection health honesty: `"unknown"` state distinct from `"healthy"`, plus a 5-minute cache, in
  `googleMailConnectionService.ts`.
- Dead code removed: `getMailAccessContext`, old per-feature `connect`/`disconnect` hook functions.
- Fixed the `email_notifications` upsert to use an explicit `onConflict` target.
- New tests: `scanSelection.test.ts`, `googleMailNotificationService.test.ts` (email parsing was
  completely untested before).

## 5. What's fixed and verified — the later, uncommitted redesign (§0)

- Signup restricted to Google-only (§3.1).
- Single connect entry point: Notifications page's "Connect Gmail" now triggers the same combined
  consent used at signup (`signInWithGoogle()` in `client/src/lib/googleAuth.ts`), with an info
  tooltip explaining it grants both Gmail and Calendar access.
- Single disconnect entry point: new `POST /api/google/disconnect`
  (`server/src/modules/google/googleDisconnectService.ts` +
  `googleBootstrapController.ts`/`googleBootstrapRoutes.ts`) tears down both connections together,
  fault-tolerant per feature.
- Calendar sidebar (`GoogleConnect.tsx`) made read-only, no action buttons.

---

## 6. Full outstanding work list, in the order I'd tackle it

1. Commit or discard the uncommitted work in §0 before starting anything new.
2. Decide whether/how to push `gmail-scan-integration` and reconcile with the teammate's branch and
   `main` — three branches are currently diverged.
3. Decide whether to resume the automated multi-user polling feature (§1b) — confirm it's still
   wanted before building it, since it's what actually delivers on "scan email automatically."
4. Add a rate-limit/cooldown to the manual "Scan Gmail" button.
5. Clean up now-dead backend routes: `POST /api/google-mail/connect` and
   `POST /api/google-calendar/connect` are unreachable from the UI after §5's consolidation but
   still exist server-side.
6. Drop the unused `history_id` column on `google_mail_connections` (superseded by the seen-ledger
   approach, never wired up).
7. Verify Google's documented 7-day refresh-token-expiry-for-unverified-apps behavior empirically —
   flagged as a real policy but never confirmed against this app, since both real connections were
   too recently created (hours old) when last checked. Query `connected_at` age vs. current health
   now that time has passed.
