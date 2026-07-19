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

1. **The scheduled poll's AI rate limiter isn't actually shared with the live API server.**
   `server/src/modules/ai/aiGateway.ts`'s spacing/queue state is in-process memory. `pollMail.ts`
   runs as a **separate OS process** from the main server — so if the cron poll and a live user's AI
   feature (résumé tailoring, etc.) run at the same time, each process independently paces its own
   Gemini calls with zero coordination between them. The whole point of routing scan classification
   through a "shared" gateway (see the old §1's "Related MEDIUM items") was to prevent exactly the
   429 storm this can still cause across the process boundary.
2. **Batch runtime scales linearly with total new emails across every user, not per-user.** Every
   classification call — regardless of which user it's for — funnels through the same fixed minimum
   spacing (`GEMINI_MIN_SPACING_MS`, default 6000ms). At 100 users (this app's own stated scale
   ceiling) each with just 1 new email between polls, that's already a 10-minute forced-spacing floor
   per run. If the cron interval is shorter than that, this risks the next scheduled run starting
   before the previous one finishes — the exact overlap scenario §2.4's deferred concurrency
   protection was meant to prevent. **This may mean §2.4 needs to move up in priority sooner than
   "later" once real user counts exist.**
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
   not a bug); `MailPollSummary`'s `usersFailed` counter and the per-user `scanned/created/skipped`
   fields on success are currently unused dead weight (`pollMail.ts` only reads the error message on
   failure).

---

## 6. What's NOT built yet — the real remaining work, in order

1. **Create the actual Render Cron Job.** Nothing in this repo can do this — no `render.yaml`
   (infra-as-code) exists, and the agent has no Render dashboard access. Needs the human, in Render's
   dashboard: new **Cron Job** service (not Web Service), root directory `server`, build command
   `npm install && npm run build`, start command `npm run poll-mail`, same env vars as the existing
   web service, schedule of your choosing (e.g. every 15 minutes).
2. **Fix the still-broken test connection** (`4814141e-cda9-4843-bb03-4a71756fed72`, §1) —
   disconnect and reconnect it once real scheduled scanning is live, to confirm end-to-end.
3. **Decide on and address §5's findings**, particularly #1 and #2 (the AI-gateway process split and
   batch-runtime scaling) before trusting the schedule to run fully unattended at any real user
   count.
4. **Add test coverage** for `establishMailConnection`, `hasMailScanHistory`, `seedMailScanBaseline`,
   `listConnectedMailUserIds`, and `scanAllConnectedMailUsers`. None exist yet — this codebase has no
   mocking harness for Supabase/Gmail-touching service functions, so this is real, non-trivial setup
   work, not just writing test cases.
5. **Build §2.4's deferred concurrency/overlap protection** — manual click racing a scheduled run, or
   a scheduled run overlapping a still-running previous one.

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
