# Google OAuth (Gmail + Calendar) + Automated Scanning — Handoff

Written at the end of a long working session to hand off to a fresh Claude session. This
**supersedes the previous version of this file** — everything in the old version has either been
resolved, superseded, or is folded forward into §7 below. Read this before touching the
OAuth/Gmail-scanning system again; don't re-litigate §2 ("Decisions already made") without new
information. §5 and §6 are the real work lists.

---

## 0. Orientation — what this system is trying to become

The original ask, months ago, was: **"scan email automatically, like a webhook"** — the app should
notice internship-related emails on its own, with no user action required, and surface them (and
suggested kanban moves) as notifications. Everything in this document is in service of that one
goal. Nearly all of it is now built. What's left is genuinely the last mile: wiring up the actual
schedule trigger, and hardening a handful of known gaps a thorough review surfaced.

---

## 1. Current state — branch, merge, and live database

- **Branch `gmail-scan-integration` has been merged into `main`** (GitHub PR #34, merge commit
  `472f481`). This is no longer "uncommitted work sitting in a tree" — it's live, on `main`, on
  GitHub. A fresh session should probably branch off `main` for further work, not reuse
  `gmail-scan-integration`.
- **Both pending database migrations are applied to the real (cloud) Supabase project**, confirmed
  by directly running `npm run poll-mail` against it post-migration (see §1.1 for the messy story of
  getting there — worth reading if migrations ever look out of sync again).
- As of 2026-07-21, 4 connections exist in the live database (the original `4814141e-...` account
  mentioned in an earlier version of this doc is gone — no longer present). `fe2c801b-6360-4784-96f5-2f9a53ed7953`
  (the oldest, 3.04 days old) and one newer one are healthy. Two connections created 2026-07-20 fail
  with the exact same `Unsupported state or unable to authenticate data` decrypt error the old account
  had — see §7's "7-day refresh-token-expiry claim" entry for the fuller writeup and the likely
  `TOKEN_ENCRYPTION_KEY` explanation. **Not yet fixed** — harmless (fault-isolated, doesn't affect
  other users), but those two accounts need to disconnect and reconnect to start working again.

### 1.1 If migrations ever look "already applied but the CLI disagrees" again

This happened this session and is worth understanding, not just remembering the fix. `supabase
migration list` can show a migration as NOT applied on remote while the columns it would add
**already physically exist** on the real table — this happens when someone (in this case, almost
certainly the teammate building `mas/google-integrations`) applied a migration's SQL directly or
from their own machine without it going through this checkout's tracked history. Pushing normally
then fails with `column "X" already exists`. The fix, confirmed working:
```
npx supabase migration repair --status applied <version> --linked --yes
npx supabase db push --include-all --yes
```
`migration repair` only edits Supabase's bookkeeping table — it never touches real schema or data.
Always verify with a real read (e.g. the PostgREST OpenAPI description at `GET {SUPABASE_URL}/rest/v1/`
with the service key, which lists every table's actual columns) before assuming a repair is safe —
don't repair-and-hope; confirm the columns genuinely already exist first.

Also worth knowing: **the Claude Code harness's own safety classifier blocks `supabase db push` /
`migration repair` when run by the agent** (these are real writes to shared infrastructure) — these
commands must be run by the human in their own terminal, every time. Don't burn time trying to route
around it with a different tool; just hand the exact command to the user.

---

## 2. Decisions made this session — do not re-litigate without new information

1. **Scanning starts clean at connect time, not by backscanning history.** Rejected an earlier plan
   (pagination through Gmail results with a per-run cap and a multi-run "catching up" flag) in favor
   of something simpler: at a user's genuinely first-ever Gmail connection, do one cheap ID-only
   Gmail search and mark those message ids as "already seen" **without** reading or classifying them.
   Scanning then only ever surfaces mail that arrives *after* connecting. This eliminated an entire
   class of complexity (backlog pagination, catch-up state) in one move. See §3.1 for the actual
   implementation.
2. **Reconnect resumes, it does not re-seed ("Option B").** Seeding fires ONLY on a genuinely
   first-ever connection (gated by checking whether `google_mail_scanned_messages` already has rows
   for that user — not by checking the connection row, since disconnecting doesn't delete scan
   history). A disconnect→reconnect cycle resumes from wherever scanning left off, so mail that
   arrived while disconnected still gets processed — it is not silently discarded the way it would
   be if reconnect were treated as a fresh start.
3. **The manual "Scan Gmail" button is being deprioritized, not removed, in favor of the schedule
   being the real product behavior.** User's own framing: connecting should show nothing
   immediately, then internship-relevant emails should appear passively once the schedule catches
   them. Do not design around the button being the primary interaction.
4. **Concurrency/overlap protection is deliberately deferred to last**, on the explicit assumption
   that realistically nobody is spamming the manual button and the scheduled task is the only real
   caller. This covers: two scans for the same user running at once, and a scheduled run overlapping
   a still-running previous run. **Revisit this before it's actually safe to rely on the schedule
   running unattended for real** — see §5 for why this may need to move up in priority.
5. **The scheduled poll runs as a standalone script, not an HTTP endpoint.** `pollMail.ts` is meant
   to be run directly by a Render Cron Job (`node dist/scripts/pollMail.js`), not pinged over HTTP —
   this avoids needing a separate auth scheme for a network-reachable trigger endpoint, and means the
   batch scan is never tied to a live request/response cycle. See §6.1 for what's left to actually
   wire this up on Render.
6. **Seeding's search cap stays at 30 (matching the real scan), not 500.** First implemented as 500
   under the (wrong) assumption that seeding needs to cover a user's *entire* pre-existing backlog to
   work. It doesn't: `selectUnseenMessages` stops walking the moment it hits ONE already-seen id, so
   seeding only needs to land a single marker at (or above) the top of the backlog — everything below
   it gets skipped regardless of how large it is. 30 is a small safety margin against Gmail's search
   ordering not being perfectly stable across two separate API calls for near-simultaneous messages,
   not a "coverage" requirement. Do not re-inflate this number without re-deriving why 30 is already
   sufficient — see `seedMailScanBaseline`'s comment in the code.
7. From the *previous* session (still holds): signup is Google-only (email/password signup form
   removed; login still supports it for pre-existing accounts), one connect/disconnect entry point
   lives on the Notifications page only, per-user vs. shared Gemini API key is still explicitly
   deferred.

---

## 3. What's built and verified this session

### 3.1 Connect-time seeding — `establishMailConnection`

`server/src/modules/googleMail/googleMailNotificationService.ts` (~line 184 onward). Three pieces:

- `establishMailConnection(params)` — the new single entry point for "a Gmail connection was just
  established." **Saves the connection first, unconditionally** (this ordering was itself a bugfix —
  see §4), then, best-effort and logged on failure, checks `hasMailScanHistory` and seeds if this is
  a genuinely first-ever connection.
- `hasMailScanHistory(userId)` — existence check against `google_mail_scanned_messages`.
- `seedMailScanBaseline(userId, accessToken)` — one Gmail search (ids only, `maxResults: 30`, same
  query the real scanner uses), bulk-inserted into `google_mail_scanned_messages` as already-seen.
  Never fetches message content, never calls the AI, never creates a notification.

Wired into both places a Gmail connection actually gets created:
- `server/src/modules/googleMail/googleMailController.ts` — `callbackMailHandler` (the older
  standalone Gmail-only OAuth callback; still reachable, see §7).
- `server/src/modules/google/googleBootstrapService.ts` — `bootstrapGoogleConnections` (the live
  path, since signup/reconnect goes through the combined Google consent).

### 3.2 Multi-user batch loop — `scanAllConnectedMailUsers`

- `listConnectedMailUserIds()` — new, in `googleMailConnectionService.ts`. Every `user_id` currently
  in `google_mail_connections`, no filtering.
- `scanAllConnectedMailUsers()` — new file, `server/src/modules/googleMail/googleMailPollingService.ts`.
  Loops every connected user **sequentially** (deliberate — see §5 for why this may need revisiting),
  calls the existing per-user `scanGoogleMail`, isolates each user's failure in its own try/catch so
  one user's error (dead connection, transient Gmail/AI error) never stops the batch. Returns a
  summary: `usersProcessed`, `usersFailed`, and a per-user result list.

### 3.3 The actual scheduled entry point — `pollMail.ts`

`server/src/scripts/pollMail.ts` + a `poll-mail` npm script in `server/package.json`
(`node dist/scripts/pollMail.js`). Calls `scanAllConnectedMailUsers()`, logs a `[mailPoll]`-tagged
summary, exits 0 normally or 1 only if the batch call itself throws before per-user isolation kicks
in (a real infra problem, e.g. can't even list connections — should surface as a failed run in
Render's cron dashboard).

**Nothing calls this yet in production.** It's proven to work locally against the real database
(see §1), but the actual Render Cron Job resource that would run it on a schedule does not exist —
that's the single biggest remaining piece of work. See §6.1.

---

## 4. Post-implementation code review — what it found, what got fixed

A structured 8-angle review (correctness × 3, reuse, simplification, efficiency, altitude,
CLAUDE.md conventions) was run against all of §3 before merging. Two of the ten findings were fixed
immediately; the rest are real and deliberately left for later — see §5, ranked.

**Fixed:**
1. **`establishMailConnection` could fail to save a valid connection on a transient hiccup.**
   Originally, `hasMailScanHistory` was checked *before* `saveMailConnection` — so a transient read
   failure in that check threw before the save ever ran, discarding a freshly-obtained, single-use
   OAuth refresh token and forcing the user to redo the entire consent flow. Fixed by reordering:
   save unconditionally first, then best-effort (logged) check-and-seed after. This also closed a
   separate finding (seeding failures were silently swallowed with zero logging) as a side effect of
   the same reorder.
2. **Seeding's search cap was initially set to 500**, reasoning it needed to cover a user's whole
   pre-existing backlog to avoid missing old mail. This was wrong — see §2.6 for why 30 is actually
   correct and sufficient. Reverted.

---

## 5. Known, unresolved issues from the review — ranked, real, not yet fixed

Ordered most-severe-first. None of these are blocking — the system works — but a fresh session
should know about them rather than rediscover them.

1. **RESOLVED 2026-07-19 (see §9).** ~~The scheduled poll's AI rate limiter isn't actually shared
   with the live API server.~~ `server/src/modules/ai/aiGateway.ts`'s spacing/queue state was
   in-process memory, and `pollMail.ts` runs as a **separate OS process** from the main server — so
   the cron poll and a live user's AI feature (résumé tailoring, etc.) could run at the same time
   with zero coordination. Fixed with an opt-in, asymmetric cross-process pacing signal: see §9 for
   what it does and does not cover (it's a best-effort signal, not a mutex).
2. **PARTIALLY ADDRESSED 2026-07-19 (see §9).** Batch runtime scales linearly with total new emails
   across every user, not per-user — every classification call funnels through the same fixed
   minimum spacing (`GEMINI_MIN_SPACING_MS`, default 6000ms), so at 100 users each with 1 new email
   between polls, that's already a 10-minute forced-spacing floor per run. **The underlying scaling
   risk itself is not fixed** — `pollMail.ts` now measures and logs its own wall-clock duration and
   total scanned/created counts (§9), so there's finally real data to size the Render Cron interval
   against, but nothing yet prevents a run overlapping the next one if the interval is too short.
   That's still §2.4's deferred concurrency protection, and this data may be what tips it up in
   priority — see §6 item 3.
3. **RESOLVED 2026-07-21 (see §10).** ~~A single unparseable/poison-pill email can permanently and
   silently stall one user's scanning.~~ `scanGoogleMail`'s per-candidate loop was extracted into a
   pure, tested `processWithIsolation` helper — one message throwing no longer blocks the rest.
4. **RESOLVED 2026-07-21 (see §10).** ~~`saveMailConnection` and `seedMailScanBaseline` aren't
   atomic.~~ `establishMailConnection` now seeds first and saves last (unconditionally), closing the
   window where the cron could see a brand-new connection before its baseline was in place.
5. **RESOLVED 2026-07-21 (see §10).** ~~Dead/revoked connections are retried forever with no
   backoff.~~ `scanAllConnectedMailUsers` now recognizes a confirmed-dead grant (`GoogleMailTokenError`
   with `invalidGrant`) and files it under a distinct `skipped_expired` count instead of the noisy
   generic error bucket — no extra API calls, reuses the refresh attempt `scanGoogleMail` already made.
6. Minor, lower-stakes: `seedMailScanBaseline` duplicates `scanGoogleMail`'s search parameters and
   `recordScannedMessage`'s upsert shape instead of reusing shared helpers (a maintenance-drift risk,
   not a bug). ~~`MailPollSummary`'s `usersFailed` counter and the per-user `scanned/created/skipped`
   fields on success are currently unused dead weight~~ **RESOLVED 2026-07-19** — `pollMail.ts` now
   aggregates and logs `scanned`/`created` totals across users alongside the new duration figure
   (see §9); `skipped` remains unused.

---

## 6. What's NOT built yet — the real remaining work, in order

1. **Create the actual Render Cron Job.** Nothing in this repo can do this — no `render.yaml`
   (infra-as-code) exists, and the agent has no Render dashboard access. Needs the human, in Render's
   dashboard: new **Cron Job** service (not Web Service), root directory `server`, build command
   `npm install && npm run build`, start command `npm run poll-mail`, same env vars as the existing
   web service, schedule of your choosing (e.g. every 15 minutes). Before the first real run, the
   `ai_gateway_pacing` migration from §9 needs to be pushed to the live Supabase project (same
   human-only `db push` step as always, see §1.1) — no new env vars required. Once a few real cron
   runs have happened, `pollMail.ts`'s new duration/count logging (§9) gives real data to size or
   tighten the interval.
2. **The old test connection issue is moot** — the specific account (`4814141e-...`) mentioned here no
   longer exists in the live database. A *different*, more general decrypt-failure finding replaced
   it — see §7's "7-day refresh-token-expiry claim" entry and §10.
3. **RESOLVED 2026-07-21 (see §10).** All of §5 #3/#4/#5 are now fixed. #6's remaining
   `seedMailScanBaseline` duplication note is still genuinely open (low-stakes, unaddressed).
4. **Add test coverage** for `establishMailConnection`, `hasMailScanHistory`, `seedMailScanBaseline`,
   `listConnectedMailUserIds`, and `scanAllConnectedMailUsers` — **deliberately still deferred as of
   2026-07-21.** This codebase has an established test convention (`node:test` + `tsx`, colocated
   `*.test.ts`, pure functions only, 95 tests as of §10, run via `npm test`), but nothing has ever
   mocked `supabaseAdmin` or the Gmail API through it. These five functions are the ones that actually
   need that. Building a mocking convention (or committing to real local-Supabase integration tests
   instead — `supabase start` already works for CI's `migrations` job) is a genuine, sizable
   architectural investment — a new testing paradigm for the whole codebase, not a quick addition — so
   it was intentionally left for a dedicated pass rather than folded into this session's fixes.
5. **§2.4's deferred concurrency/overlap protection — deliberately still not built, and possibly not
   needed.** The idiomatic tool, if this ever becomes necessary, is a Postgres advisory lock
   (`pg_advisory_lock`/`pg_try_advisory_lock`) — genuinely different from §9's soft pacing signal,
   which provides no mutual exclusion. However, `.github/workflows/poll-mail.yml` already sets
   `concurrency: { group: poll-mail, cancel-in-progress: false }`, which already prevents two
   scheduled runs from overlapping at the GitHub Actions level. A real gap would only remain if this
   app ever moves off GitHub Actions to a scheduler without built-in concurrency control, or if manual
   `workflow_dispatch` runs need protecting from a concurrently-scheduled run too (the `concurrency`
   group above covers both triggers sharing one group, so this may already be closed — revisit if an
   actual overlapping-run incident is ever observed).

---

## 7. Carried forward from the previous handoff, still genuinely untouched

None of these were addressed this session — they're not urgent, but they're real and still open:

- **Dead backend routes — still a decision, not resolved.** `POST /api/google-mail/connect` and
  `POST /api/google-calendar/connect` (plus their paired `GET /callback` and `DELETE /connect`
  handlers on both routers) are confirmed unreachable from the current UI — the client only ever
  calls the combined `/api/google/bootstrap` and `/api/google/disconnect` endpoints now. Removing
  them would cascade into ~4 now-otherwise-unused OAuth-service functions
  (`buildAuthUrl`/`exchangeCodeForTokens` and their Mail equivalents) and would let
  `GOOGLE_REDIRECT_URI`/`GOOGLE_GMAIL_REDIRECT_URI` be dropped from the documented env vars.
  Deliberately NOT deleted this session — it's a real "keep dormant standalone-connect capability for
  later vs. delete it now" call, not a bug fix, so it's left for the project owner to decide.
- **`history_id` column: RESOLVED.** Dropped end-to-end — both `google_mail_connections.history_id`
  and `email_notifications.gmail_history_id` (neither was ever read back anywhere, only written).
  Migration: `supabase/migrations/20260721000001_drop_gmail_history_id.sql` — needs
  `npx supabase db push --include-all --yes` run against the real project to take effect; all
  corresponding TypeScript (types, params, insert/upsert calls) already updated and building clean.
- **7-day refresh-token-expiry claim: attempted empirically on 2026-07-21, inconclusive — plus a
  more urgent finding.** Ran a real check against the live `google_mail_connections` table (age vs.
  live health). Result: 4 real connections, ages 0.73–3.04 days — none has reached 7 days yet, so the
  expiry claim is still neither confirmed nor refuted. Re-run this once a connection crosses 7 days.
  **More urgent:** 2 of those 4 connections (both created 2026-07-20) fail to decrypt locally with
  the *exact same* `Unsupported state or unable to authenticate data` signature already noted above
  for the older `4814141e-...` test account — an AES-GCM auth-tag mismatch, meaning those rows'
  stored refresh tokens don't decrypt under the `TOKEN_ENCRYPTION_KEY` currently in local `.env`. This
  has now happened three separate times across different connections. Two real possibilities: (a)
  Render's deployed `TOKEN_ENCRYPTION_KEY` was changed at some point after these two connected (a
  key rotation would explain rows before vs. after the change decrypting differently), or (b) local
  `.env`'s key has simply drifted from Render's actual configured value. Not fixed here — deliberately
  not guessing at a re-encryption without confirming which key is actually live in Render, which could
  make currently-working connections stop working too. **Action needed:** compare local `.env`'s
  `TOKEN_ENCRYPTION_KEY` against Render's dashboard value; the two affected users will need to
  disconnect and reconnect regardless (that re-encrypts under whichever key is live going forward).
- **The scope/verification tension** (old §1a): manual 100-person whitelist vs. "anyone who uses the
  app naturally should have this feature." Still deliberately unresolved pending real usage numbers —
  raise it again if the user base is approaching that ceiling.
- **Per-user vs. shared Gemini API key** — still deferred, still a real product/cost decision, not an
  engineering one: one shared key means one user's heavy usage and cost is absorbed by (and can
  throttle) everyone else on the same quota; per-user keys push the cost and setup friction onto each
  user instead. Needs an actual choice once real user counts exist, not something to default into
  silently.

---

## 8. Quick reference

- **Seeding gate**: `hasMailScanHistory` checks `google_mail_scanned_messages`, not
  `google_mail_connections` — this is what makes reconnect resume instead of re-seed.
- **Scan stop condition**: `selectUnseenMessages` (`server/src/modules/googleMail/scanSelection.ts`)
  walks newest-first, stops at the FIRST already-seen id. One seeded marker is enough to skip an
  entire backlog behind it — don't re-derive a "need full coverage" argument without re-reading §2.6.
- **Currently-broken connections** (decrypt failure, need reconnect, not a code bug): the two
  connections created 2026-07-20 — see §7's "7-day refresh-token-expiry claim" entry for the likely
  `TOKEN_ENCRYPTION_KEY` explanation. (`4814141e-...`, mentioned in earlier versions of this doc, no
  longer exists.)
- **Working connections**: `fe2c801b-6360-4784-96f5-2f9a53ed7953` and one other, as of 2026-07-21.
- **Migration repair recipe**: see §1.1 if `db push` ever errors with "column already exists" again.
- **The agent cannot run `supabase db push` / `migration repair` / create Render resources / create
  GitHub PRs directly** (`gh` CLI is not installed in this environment) — these all need the human,
  every time. Don't waste time re-attempting them through workarounds.

---

## 9. This session's follow-up (2026-07-19): cross-process AI pacing + batch runtime visibility

Done on branch `gmail-scan-followups` (forked from `main` post-merge), addressing §5 #1 and #2.
Also discovered: this handoff's own detailed §0–§8 rewrite had been sitting **uncommitted** in the
working tree the whole time (never part of PR #34) — committed and pushed at the start of this
session so it isn't lost. If you're reading this on `main`, that means `gmail-scan-followups` has
since been merged; if you're reading it on `gmail-scan-followups` itself, it hasn't yet.

**What changed:**

- New migration `supabase/migrations/20260719000001_create_ai_gateway_pacing.sql` — a
  `ai_gateway_pacing` table (`model text primary key, last_called_at timestamptz`), RLS enabled with
  zero policies (matching `google_mail_scanned_messages`, not `ai_match_verdicts` — this table has
  no legitimate client use case). **Not yet pushed to the live Supabase project** — same human-only
  `db push` step as always (§1.1).
- `server/src/modules/ai/aiGateway.ts` — `generateContentGoverned` now optionally consults and
  updates that table. Gated behind a new `enableCrossProcessPacing()` toggle that **only
  `pollMail.ts` calls**; the 4 live interactive AI features (tailoring chat, résumé parse, match
  judge, job-context extraction) are completely unchanged and never pay a DB round-trip or wait on
  this. The wait-time arithmetic is a new pure exported function, `computeSpacingWait`.
- `server/src/scripts/pollMail.ts` — calls `enableCrossProcessPacing()` at startup (logged), and now
  logs wall-clock run duration plus aggregated `scanned`/`created` totals across all users.
- New tests: `server/src/modules/ai/aiGateway.test.ts` (6 tests, pure-function only — no Supabase
  mocking added; 72 tests total now, up from 66).

**Design decisions made and confirmed with the user this session, worth not re-litigating:**

1. **Asymmetric, not symmetric.** Only the batch/cron process yields to recent activity; live
   interactive requests are never delayed by this. Rejected making all 5 features coordinate
   symmetrically because that would add a mandatory DB round-trip (and occasional real wait) to
   every résumé parse / tailoring message / match analysis / job-context extraction, even when no
   cron run is happening at all — a latency regression for unrelated users to protect against a risk
   that only the batch process (the one capable of firing calls in a loop) actually poses.
2. **This is a best-effort signal, not mutual exclusion.** It reduces collision *frequency* between
   the cron batch and live traffic; it does not guarantee zero collisions (there's a real, accepted
   timing gap: the live side's write is deliberately fire-and-forget so it never blocks a user
   request, so the cron side can race ahead of a write that hasn't landed yet). The existing
   `withAiRetry` safety net (unchanged) is what actually survives that rare remaining case via
   automatic 429 retry — this was walked through with the user as a concrete before/after timeline
   before they signed off.
3. **It also does not solve two `pollMail.ts` runs overlapping each other** — that's strictly better
   than today's zero-coordination baseline, but still a check-then-sleep-then-act race, not a lock.
   Real overlap protection (§2.4/§6 item 5) needs a Postgres advisory lock if it's ever built — a
   different mechanism, deliberately not attempted here.
4. **Pacing is scoped per Gemini model string, not globally across all 5 features** — matches how
   Google actually enforces Gemini rate limits (per-model RPM, not one project-wide bucket) and
   matches the *existing* code's own design (`lastCallAt` was already keyed by model before this
   session). Confirmed explicitly with the user via a concrete example: email classification
   (`GEMINI_MODEL`) and job-context extraction (`GEMINI_PARSE_MODEL`) default to **different** model
   strings today, so a long-running job-context call has zero effect on the cron's pacing decisions
   — this is intentional, not a gap. Where two features *do* share a model (classification and the
   match-judge both default to the same string today), a long call on one process still only costs
   the other process up to `GEMINI_MIN_SPACING_MS` (default 6s), never the full duration of the slow
   call — the signal tracks "when was the last call *dispatched*," not "is it still running."
5. **Test scope stayed narrow on purpose.** No Supabase-mocking harness was built. See the corrected
   §6 item 4 above — this codebase's test convention is real and well-established, it just has never
   mocked a DB or external API through it, and that's a separate, sizable decision (three viable
   approaches were scoped out, not chosen: `node:test`'s `mock.method`, Node's
   `--experimental-test-module-mocks` flag, or real local-Supabase integration tests).

**Still open after this change** (unchanged from §6, not solved here): the Render Cron Job itself
doesn't exist yet, the broken test connection, §5 #3/#4/#5, the actual concurrency/overlap lock, and
the Supabase-mocking decision for `establishMailConnection` et al.

---

## 10. This session's follow-up (2026-07-21): production-hardening pass across the full checklist

Done directly on `main` (uncommitted as of this writing — not yet committed or pushed). By this
point the Render Cron Job idea from §6 item 1 had been superseded: hosting ended up as Render (Web
Service, free) + Vercel (client) + a GitHub Actions scheduled workflow
(`.github/workflows/poll-mail.yml`) for the poll itself, confirmed working by the project owner with
a real hourly schedule firing on its own. This section covers a full pass through every remaining
item from §5, §6, and §7, one at a time, each proposed and confirmed before implementing.

**Fixed, in order:**

1. **Role-blind application matching.** `applicationMatcher.ts`'s single-company-match branch
   accepted a match unconditionally, even when the classification's `role` clearly contradicted it.
   Now rejects a single match if a given role doesn't loosely match, mirroring the existing
   multi-match disambiguation logic.
2. **Poison-pill email isolation (§5 #3).** See above.
3. **Classification schema validation moved inside `withAiRetry`.** `emailClassificationService.ts`
   was validating the AI's JSON shape with a raw `.parse()` call **outside** the retry wrapper — a
   wrong-shaped response (e.g. `confidence: 90` instead of `0.9`) crashed immediately instead of being
   retried. Switched to the existing `parseAiResponse`/`AiFormatError` helper (already used by 4 other
   AI features, but never actually wired into the retry classifier), and taught
   `aiRetryService.ts`'s `isRetryableAiError`/`classifyRetryableCode` to recognize `AiFormatError` —
   this retroactively improves retry robustness for résumé parsing, JD extraction, tailoring chat, and
   AI Interview too, not just email classification. Also stated the confidence range explicitly in
   the classification prompt.
4. **Calendar connection health mirrored onto Mail's model.** `googleConnectionService.ts`'s
   `getConnectionHealth` caught every failure (network blip, a `decryptSecret` throw) except a
   confirmed dead grant and reported it as `"healthy"` — a false positive. Now has the same 3-tier
   model Mail already had (`none`/`healthy`/`expired`/`unknown`), plus the same 5-minute health cache.
5. **Duplicate notifications/suggestions for the same real-world event.** Two failure modes existed:
   (a) a second message in the same Gmail thread (e.g. an interview invite + a reminder) created a
   second notification card; (b) a second match to an application with an already-unresolved
   suggestion created a second live "Accept/Dismiss" prompt for the same decision. Fixed with two new
   pure, tested functions (`isDuplicateThreadEvent`, `hasUnresolvedSuggestion`) checked against a
   per-scan snapshot of the user's existing notifications.
6. **Explicit fetch timeouts.** All 19 raw `fetch()` calls across `googleMailOAuthService.ts` (6) and
   `googleOAuthService.ts` (11, the Calendar twin) had no timeout — a stalled Google endpoint could
   hang a live connect/sync request, or the batch scan's per-user loop, indefinitely. Added
   `signal: AbortSignal.timeout(10_000)` to every one.
7. **Save/seed non-atomicity race (§5 #4).** See above.
8. **Dead/revoked connections retried forever (§5 #5).** See above.
9. **Borderline-confidence silent loss + the unjustified 0.62 threshold.** Traced the confidence gate
   back through git history — unexplained since the very first commit that introduced it. Redesigned:
   confidence now gates only the auto-suggested board move, not whether a classified-as-relevant email
   gets a notification at all. Previously, a genuine but borderline-scored interview invite could be
   silently dropped and marked scanned, gone forever with zero trace; now it's always shown, just
   without an auto-suggestion attached below the threshold. Value intentionally left at 0.62 (no data
   to justify a different number) — `email_notifications` already stores both `confidence` and
   `suggestion_resolution` on every row, so the real path to calibrating this later is querying actual
   accept/dismiss rate by confidence bucket, not re-guessing.
10. **Email parsing hardening.** Three issues in `collectBodyParts`/`decodeBase64Url`: (a) inline
    attachments (Gmail always sets `filename` on these) were being concatenated into what the AI reads
    as the email body — now skipped; (b) forwarded/quoted content has no structural marker separating
    it from new content — rather than build a fragile quote-stripping parser, added one line to the
    classification prompt telling the AI to focus on the newest message; (c) body parts always decoded
    as UTF-8 regardless of a declared charset — now reads the part's own `Content-Type` header and
    uses `latin1` (=ISO-8859-1) when declared, still falling back to UTF-8 for anything else
    (deliberately did not add `iconv-lite` for full charset coverage — see below).
11. *(Not built — see "Deliberately not done" below.)*
12. **Raw `error.message` leaking to API clients.** `app.ts`'s central error handler's fallback branch
    sent any unhandled exception's raw message straight to the client — a real information-disclosure
    risk (could carry a Supabase error string, a file path, a stack fragment). Now always responds
    with a generic "Something went wrong" for anything not already classified into a safe-to-share
    error type; full detail still goes to `console.error` server-side only.
13. **Silent bootstrap/disconnect failures now logged.** `googleBootstrapService.ts` and its sibling
    `googleDisconnectService.ts` both had bare `catch {}` blocks swallowing the actual error on every
    failure path — meant zero server-side trace existed if "Continue with Google" partially failed.
    Both now log which step failed, for which user, with the real error message.
14. **Render single-instance constraint — documented, not code.** Render's free Web Service tier runs
    exactly one instance, so the in-memory OAuth-state store (below) holds today. Documented directly
    in its file with the concrete remediation path if this ever changes (a shared Supabase table,
    following the `ai_gateway_pacing` precedent).
15. **OAuth-state nonce namespace de-duplicated.** `server/src/modules/googleCalendar/oauthState.ts`
    was imported by both the Calendar AND Mail controllers despite living under `googleCalendar/` —
    purely a naming/organization issue (nonces are random and single-use, so there was never an actual
    collision risk). Moved to the existing cross-cutting `server/src/modules/google/` module (which
    already holds `googleBootstrapService.ts`/`googleDisconnectService.ts`), both controllers'
    imports updated.
16. *(Not built — see "Deliberately not done" below.)*
17. **`history_id` column dropped end-to-end.** Confirmed via the original migration's own comment
    ("Gmail history state for incremental scans") that this was for a never-built incremental-sync
    approach, fully superseded by the search-query + seen-ledger design actually implemented — never
    read back anywhere, only written. Dropped both `google_mail_connections.history_id` and
    `email_notifications.gmail_history_id` (migration:
    `supabase/migrations/20260721000001_drop_gmail_history_id.sql`, **not yet pushed to the live
    project** — same human-only `db push` step as always), and removed all the now-dead
    plumbing (`GmailProfile.historyId`, `GmailMessage.historyId`, `establishMailConnection`'s
    `historyId` param, both call sites).
    - Also ran the §7 "verify the 7-day refresh-token-expiry claim empirically" item for real, against
      the live database: 4 real connections, ages 0.73–3.04 days — none has reached 7 days yet, so the
      claim is still neither confirmed nor refuted (re-run once one does).
    - **New finding, more urgent than the 7-day question:** 2 of those 4 connections (both created
      2026-07-20) fail to decrypt locally with the exact same `Unsupported state or unable to
      authenticate data` signature the old (`4814141e-...`, since removed) test connection had. This
      has now happened three times across different connections — see §7 for the full writeup and the
      likely `TOKEN_ENCRYPTION_KEY`-mismatch explanation. **Needs the project owner to check Render's
      actual configured key against local `.env`** — not something to guess-fix, since a wrong
      re-encryption attempt could break the currently-working connections too.
    - Dead routes (`POST /api/google-mail/connect`, `POST /api/google-calendar/connect`) and the
      per-user-vs-shared Gemini API key question were investigated but deliberately left as decisions
      for the project owner, not resolved — see §7 for both, and "Needs a decision" below.
18. **Stale markdown cleanup.** Removed 3 confirmed-stale files: `AI_RESUME_BUILDER_HANDOFF_RECTIFIED.md`
    (explicitly self-labeled "HISTORICAL — SUPERSEDED" at the top, pointed to its own replacement
    docs), `docs/week-2-revised-workflow.md` (a frozen sprint-status snapshot from 2026-05-25,
    describing since-resolved gaps as current), and `docs/local-setup.md` (an 8-line stub fully
    redundant with CLAUDE.md's own `npm run supabase:start/stop/reset` docs). Also fixed a dead image
    reference in `docs/application-fetch-data-flow.md`. **Left as a decision, not deleted:**
    `SYSTEM_DESIGN_AND_FEATURE_TRACE.md` — see "Needs a decision" below.

**Deliberately not done, with reasoning:**

- **Item 11 — Postgres advisory-lock overlap protection.** Not built. `.github/workflows/poll-mail.yml`
  already sets `concurrency: { group: poll-mail, cancel-in-progress: false }`, which already prevents
  two scheduled (or manual) runs from overlapping at the GitHub Actions level — the practical risk
  this would protect against looks largely already covered. Revisit only if an actual overlapping-run
  incident is ever observed, or if this app ever moves off GitHub Actions to a scheduler without
  built-in concurrency control.
- **Item 16 — test coverage for the 5 untested Gmail-scan functions.** Not built. This is the one
  genuinely large remaining task: it requires building a Supabase/Gmail mocking convention this
  codebase has never had, a real architectural investment (a new testing paradigm going forward), not
  a quick addition. Left for a dedicated pass rather than folded in here.
- **charset decoding was not extended with `iconv-lite`.** Node natively covers UTF-8 and
  ISO-8859-1/latin1; broader charsets (windows-1252, etc.) would need a new dependency. Given this is
  a small, mostly-English/tech-recruiting use case, judged not worth adding a new package for a
  low-probability long tail — falls back to the previous UTF-8 behavior for anything else, no worse
  than before.

**Needs a decision from the project owner (not resolved, and shouldn't be guessed at):**

1. **Dead routes** — delete the now-unreachable standalone connect/callback/disconnect routes on both
   Mail and Calendar (a real, cascading cleanup: ~4 OAuth-service functions and 2 env vars would also
   become removable), or leave them dormant in case standalone per-feature connect is ever wanted
   again.
2. **Per-user vs. shared Gemini API key** — a cost/product decision (one shared key means one user's
   heavy usage and cost is absorbed by everyone; per-user keys push cost and setup friction onto each
   user), not an engineering one.
3. **The `TOKEN_ENCRYPTION_KEY` mismatch finding above** — check Render's actual dashboard value
   against local `.env`; the two affected connections need to disconnect and reconnect regardless.
4. **`SYSTEM_DESIGN_AND_FEATURE_TRACE.md`** — a large (1548-line), otherwise well-organized whole-repo
   design trace, but confirmed stale in at least the Google-integration area (predates this session's
   Gmail-scanning work entirely, and still references the old `oauthState.ts` path moved in item 15).
   Given its "complete" framing, a stale version arguably misleads more than having none — but it's
   also the single largest, most ambitious reference doc in the repo, so this was flagged rather than
   unilaterally deleted.

**Build/test verification:** `npm run build` clean on both server and client throughout; server test
suite grew from 84 to 95 tests across this pass (new coverage for the duplicate-notification checks,
attachment-skip/charset behavior, and the `AiFormatError`-retryable classification), zero regressions
at every step.
