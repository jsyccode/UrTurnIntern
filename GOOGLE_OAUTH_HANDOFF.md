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
- Two connected test accounts exist in the live database. One (`fe2c801b-6360-4784-96f5-2f9a53ed7953`)
  is working correctly. The other (`4814141e-cda9-4843-bb03-4a71756fed72`) fails on **every** scan
  with `Unsupported state or unable to authenticate data` — a token-decryption failure (Node's
  crypto module reporting an AES-GCM auth-tag mismatch), almost certainly because that row's refresh
  token was encrypted under a different `TOKEN_ENCRYPTION_KEY` than what's currently in `.env`, or is
  stale test data. **Not yet fixed** — harmless (fault-isolated, doesn't affect other users), but
  that one test account needs to disconnect and reconnect to start working again.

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
3. **A single unparseable/poison-pill email can permanently and silently stall one user's scanning.**
   `scanGoogleMail` has no per-candidate try/catch; a message that reliably throws during fetch,
   parse, or classification aborts the whole call. Since it's never recorded as scanned, it's the
   first thing every future scheduled poll re-encounters for that user — permanently wedged, with
   only a `[mailPoll] scan failed for user X` log line (that nobody is watching) as the only trace.
   The batch loop's per-*user* fault isolation doesn't help here; the problem is within one user's
   own scan.
4. **`saveMailConnection` and `seedMailScanBaseline` aren't atomic.** A scheduled poll that happens
   to reach a brand-new user in the narrow window between those two calls would find an empty seen-
   ledger and backscan their full matching inbox, defeating "starts clean" for that one connect
   event. Narrow, rare, but real.
5. **Dead/revoked connections are retried forever with no backoff.** `listConnectedMailUserIds`
   returns every connection unconditionally; nothing filters out a connection that's known-dead. A
   user who revokes access outside the app (without disconnecting in-app) gets retried and logged as
   a failure on every single cron cycle, forever — permanent noise that can bury genuinely new
   failures.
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
2. **Fix the still-broken test connection** (`4814141e-cda9-4843-bb03-4a71756fed72`, §1) —
   disconnect and reconnect it once real scheduled scanning is live, to confirm end-to-end.
3. **~~Decide on and address §5's findings, particularly #1 and #2~~ — #1 and #2 addressed 2026-07-19
   (see §9).** Still open from §5: #3 (poison-pill emails), #4 (save/seed atomicity), #5 (dead
   connections retried forever), #6's remaining `seedMailScanBaseline` duplication note.
4. **Add test coverage** for `establishMailConnection`, `hasMailScanHistory`, `seedMailScanBaseline`,
   `listConnectedMailUserIds`, and `scanAllConnectedMailUsers`. Correction to how this was originally
   framed: this codebase does have an established test convention (`node:test` + `tsx`, 8 files, 72
   tests as of §9 — colocated `*.test.ts`, pure functions only, run via `npm test`), it's just that
   nothing has ever mocked `supabaseAdmin` or the Gmail API through it. These five functions are the
   ones that actually need that, and building the mocking convention (or committing to real local-
   Supabase integration tests instead — `supabase start` already works for CI's `migrations` job) is
   the real, non-trivial part, not "no tests exist."
5. **Build §2.4's deferred concurrency/overlap protection** — manual click racing a scheduled run, or
   a scheduled run overlapping a still-running previous one. The idiomatic tool, if this becomes
   necessary, is a Postgres advisory lock (`pg_advisory_lock`/`pg_try_advisory_lock`) — genuinely
   different from §9's soft pacing signal, which does not provide mutual exclusion.

---

## 7. Carried forward from the previous handoff, still genuinely untouched

None of these were addressed this session — they're not urgent, but they're real and still open:

- **Clean up now-dead backend routes**: `POST /api/google-mail/connect` and
  `POST /api/google-calendar/connect` are unreachable from the UI after the connect/disconnect
  consolidation, but still exist server-side (and, since this session, `callbackMailHandler` — the
  handler behind the Gmail-only route — now also runs the new seeding logic, so it's slightly less
  "dead" than before, just still unreachable from the current UI). Decide: delete, or leave dormant.
- **Drop the unused `history_id` column** on `google_mail_connections` — leftover from a never-built
  "ask Gmail what changed since X" sync approach, fully superseded by the seen-ledger. Small
  migration, zero functional impact.
- **Verify Google's documented 7-day refresh-token-expiry-for-unverified-apps behavior empirically.**
  Still never confirmed against this app's actual behavior. This matters *more* now than when it was
  first flagged — once scanning is genuinely unattended, a silently-expiring connection means the
  automation quietly stops for that user with nobody around to notice. Query `connected_at` age vs.
  current health on real connections.
- **The scope/verification tension** (old §1a): manual 100-person whitelist vs. "anyone who uses the
  app naturally should have this feature." Still deliberately unresolved pending real usage numbers —
  raise it again if the user base is approaching that ceiling.
- **Per-user vs. shared Gemini API key** — still deferred. §5.2 above is the concrete reason this
  will need a real decision once real user counts exist, not just a theoretical concern anymore.

---

## 8. Quick reference

- **Seeding gate**: `hasMailScanHistory` checks `google_mail_scanned_messages`, not
  `google_mail_connections` — this is what makes reconnect resume instead of re-seed.
- **Scan stop condition**: `selectUnseenMessages` (`server/src/modules/googleMail/scanSelection.ts`)
  walks newest-first, stops at the FIRST already-seen id. One seeded marker is enough to skip an
  entire backlog behind it — don't re-derive a "need full coverage" argument without re-reading §2.6.
- **Broken test connection**: `4814141e-cda9-4843-bb03-4a71756fed72` — decrypt failure, needs
  reconnect, not a code bug.
- **Working test connection**: `fe2c801b-6360-4784-96f5-2f9a53ed7953`.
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
