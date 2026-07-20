# JD Parsing, Scoring & AI Tailoring — How It All Works

*A detailed, plain-language walkthrough of the three AI subsystems I built: reading a job
description, scoring a résumé against it, and helping the user improve it. Every file is
covered, along with exactly what talks to what and how data flows through the system.*

---

## 1. The 30-second summary

The feature answers three questions for a candidate applying to an internship:

1. **"What does this job actually want?"** → **JD Parsing** reads the pasted job description and
   turns it into a clean, structured list of requirements.
2. **"How well does my résumé match it?"** → **Scoring** grades the résumé against each
   requirement (met / partial / missing) and produces a 0–100 fit score with a full breakdown.
3. **"How do I make it better?"** → **AI Tailoring** is a chat assistant that rewrites weak
   bullet points to genuinely raise the score — without lying about the candidate's experience.

All three run on **Google Gemini's free tier**, so a huge amount of the engineering is about
squeezing quality out of a small quota (one AI call per action, caching, retries, a request
governor). Everything is on the **backend** (Node + Express + TypeScript) — the browser never
calls Gemini directly.

```
   ┌──────────┐     ┌─────────────┐     ┌───────────┐     ┌──────────────┐
   │  Job     │ ──▶ │  JD Parsing │ ──▶ │  Scoring  │ ──▶ │ AI Tailoring │
   │  posting │     │ (structure) │     │ (grade)   │     │  (improve)   │
   └──────────┘     └─────────────┘     └───────────┘     └──────────────┘
        │                  │                  │                   │
     pasted text     structured JSON     0–100 score +      chat + ready-to-
                     of requirements     per-req verdicts   paste rewrites
```

The three feed each other: parsing produces the requirements that scoring grades against, and
scoring produces the "weak spots" that tailoring tries to fix. After a tailoring edit, the
résumé is **re-scored**, closing the loop.

---

## 2. The shared foundation (the "AI plumbing")

Before the three subsystems, there's a shared layer every AI call goes through. This is what
keeps us alive on the free tier. It lives in [server/src/modules/ai/](InternshipTracker/server/src/modules/ai/).

| File | Job in one line |
|---|---|
| [aiGateway.ts](InternshipTracker/server/src/modules/ai/aiGateway.ts) | **The single door** every Gemini call passes through — serializes, spaces, budgets, and counts calls. |
| [aiRetryService.ts](InternshipTracker/server/src/modules/ai/aiRetryService.ts) | **Retry brain** — knows the difference between "wait a few seconds" and "you're out for the day". |
| [aiJsonService.ts](InternshipTracker/server/src/modules/ai/aiJsonService.ts) | **JSON rescuer** — reliably turns the model's text reply into a usable JSON object. |
| [thinkingLevel.ts](InternshipTracker/server/src/modules/ai/thinkingLevel.ts) | **Reasoning-depth dial** — maps a config word (`low`/`medium`/`high`) to the SDK's setting. |
| [aiUsageService.ts](InternshipTracker/server/src/modules/ai/aiUsageService.ts) | **Daily counter** — tracks how many calls we've spent today, per model, so we can show "N actions left". |
| [aiController.ts](InternshipTracker/server/src/modules/ai/aiController.ts) + [aiRoutes.ts](InternshipTracker/server/src/modules/ai/aiRoutes.ts) | **Budget endpoint** — `GET /api/ai/budget` tells the UI how many actions remain. |
| [resumeParseAiService.ts](InternshipTracker/server/src/modules/ai/resumeParseAiService.ts) | **Résumé reader** — turns an uploaded PDF/text into the structured résumé the scorer needs. |

### How the plumbing behaves

**`generateContentGoverned()` in [aiGateway.ts](InternshipTracker/server/src/modules/ai/aiGateway.ts)** is the choke point. Every AI feature calls
*this*, never Gemini directly. It does four things:

1. **Serialize** — all calls share one queue, so a "score → tailor" burst never fires two
   requests at the same instant.
2. **Space** — consecutive calls to the same model are held apart by `GEMINI_MIN_SPACING_MS`
   (6 seconds) to stay under the per-minute limit.
3. **Preflight** — if today's budget for that model is already spent, it fails *immediately*
   with an `AiQuotaError` instead of wasting a doomed request.
4. **Count** — a successful call bumps the shared daily counter; a real "you're done for today"
   error snaps the counter to empty so the UI corrects instantly.

**`withAiRetry()` in [aiRetryService.ts](InternshipTracker/server/src/modules/ai/aiRetryService.ts)** wraps the call and reads Gemini's errors carefully.
The free tier throws two very different "429 Too Many Requests" errors, and treating them the
same was a real bug:

- **Per-minute burst** → recovers in seconds → wait the delay Gemini asks for, retry once.
- **Per-day exhaustion** → hopeless until midnight Pacific → fail fast with a clear message.
- **Transient 5xx / "overloaded" / bad JSON** → short exponential backoff (2s, 6s, 15s).
- **Timeout / network stall** → retry once quickly, then an honest "took too long" message.

This is why a busy moment shows *"the AI is busy, try again in a few seconds"* rather than a
scary 500 error.

**Everything is best-effort where it should be:** the usage counter failing never blocks a real
AI call, and a cache write failing just means we recompute next time.

---

## 3. Subsystem 1 — JD Parsing

**Goal:** take a messy, free-text job description and turn it into a precise, machine-readable
list of requirements that the scorer can grade against.

### Files involved

| File | Role |
|---|---|
| [jobContextRoutes.ts](InternshipTracker/server/src/modules/jobContexts/jobContextRoutes.ts) | Defines the two endpoints (GET + POST) and requires login. |
| [jobContextController.ts](InternshipTracker/server/src/modules/jobContexts/jobContextController.ts) | HTTP layer — validates the request, calls the service, returns JSON. |
| [jobContextSchema.ts](InternshipTracker/server/src/modules/jobContexts/jobContextSchema.ts) | The **Zod validation rules** — checks the AI's output has the right shape. |
| [jobContextTypes.ts](InternshipTracker/server/src/modules/jobContexts/jobContextTypes.ts) | The TypeScript **types** (`JobContext`, `AtomicRequirement`, DB row, DTO). |
| [jobContextService.ts](InternshipTracker/server/src/modules/jobContexts/jobContextService.ts) | Business logic — ownership check + save to the database. |
| [jobContextAiService.ts](InternshipTracker/server/src/modules/ai/jobContextAiService.ts) | **The actual AI call** + the "must-have coverage guard". |

### The data flow, step by step

```
User pastes JD  →  POST /api/job-contexts/:applicationId
                          │
                          ▼
        jobContextController.analyzeJobContextHandler
                          │  validates body with analyzeJobSchema
                          ▼
        jobContextService.analyzeJobDescription
                          │  1. checks the application belongs to this user
                          ▼
        jobContextAiService.extractJobContextWithAi
                          │  2. builds a big instruction prompt
                          │  3. generateContentGoverned() → Gemini
                          │  4. jobContextSchema.parse() validates the JSON
                          │  5. backfillMissingMustHaves() safety net
                          ▼
        jobContextService  →  saves to `job_contexts` table (upsert)
                          ▼
              returns structured JobContext to the client
```

### What the AI is asked to do

The prompt in [jobContextAiService.ts](InternshipTracker/server/src/modules/ai/jobContextAiService.ts) is deliberately strict because **a dropped requirement
silently inflates the score**. It instructs the model to:

- Split every requirement into **atomic items** — "data structures, algorithms, and OOP" becomes
  *three* separate requirements, not one.
- Mark each as **must-have** or **preferred**, with an importance and a category (technical /
  domain / soft skill / responsibility / qualification / other).
- Group **interchangeable alternatives** — "React or Angular or Vue" share one `alternativeGroup`
  so the scorer knows having *any one* satisfies it. Degrees are handled the same way (a candidate
  only has one degree).
- Copy a **verbatim evidence quote** from the JD for each requirement (used later to catch the AI
  making things up).
- Also produce a role summary, seniority, tailoring strategy, and an analytics classification
  (role family + industry) for dashboards.

It runs on **`gemini-3.5-flash`** at **MEDIUM** reasoning depth, `temperature: 0` (deterministic),
and is told to return JSON only.

### Two safety nets worth calling out

1. **The `null` crash fix** — LLMs love returning `null` for an empty optional field. A plain
   schema would *reject* that and crash the whole parse (this actually happened: a JD with no
   degree field nulled `fieldOfStudy` and killed the analysis). [jobContextSchema.ts](InternshipTracker/server/src/modules/jobContexts/jobContextSchema.ts) now
   quietly converts `null` → "absent" before validating.

2. **The must-have coverage guard** (`backfillMissingMustHaves`) — the extractor occasionally drops
   an *entire category* of required skills. If that happens, this function rebuilds those must-haves
   from the more-stable `requiredSkills` list so they still get scored, and adds a warning. It only
   acts on whole-category gaps, so it never double-counts.

The final structured object is stored in the **`job_contexts`** table as JSON, keyed by
application, with a `ready` status.

---

## 4. Subsystem 2 — Scoring (the heart of the system)

**Goal:** grade the résumé against the parsed requirements and produce an honest, stable,
explainable 0–100 score.

This is the most involved subsystem. The design principle is: **keep everything deterministic
except one AI judgment call.** The AI decides *met / partial / missing* per requirement; all the
maths around it (weighting, grouping, banding) is plain, testable code.

### Files involved

| File | Role |
|---|---|
| [matchService.ts](InternshipTracker/server/src/modules/resumes/matchService.ts) | **Compiles** the JobContext into a scored requirement list; owns the weighting rules and the public types. |
| [llmMatchService.ts](InternshipTracker/server/src/modules/resumes/llmMatchService.ts) | **The LLM judge** — the live scorer. The single AI call + caching + backstops + final scoring maths. |
| [matchLedgerService.ts](InternshipTracker/server/src/modules/resumes/matchLedgerService.ts) | Saves/loads the **user truth ledger** (the "I have this" / "not mine" decisions). |
| [lib/eligibility.ts](InternshipTracker/server/src/lib/eligibility.ts) | Detects recruiter **knockouts** (work-auth, GPA, visa…) so they aren't scored as skills. |
| [lib/skillNormalize.ts](InternshipTracker/server/src/lib/skillNormalize.ts) | Turns "K8s" and "Kubernetes" into the same **canonical key** so they de-duplicate. |
| [resumeController.ts](InternshipTracker/server/src/modules/resumes/resumeController.ts) | The `POST /:id/match-analysis` endpoint that orchestrates a scoring run. |
| [scoringViewModel.ts](InternshipTracker/client/src/features/resumeBuilder/scoringViewModel.ts) *(client)* | Turns the raw score into the UI's breakdown, buckets, and tailoring targets. |

### Step 1 — Compile the requirements ([matchService.ts](InternshipTracker/server/src/modules/resumes/matchService.ts))

`compileRequirements()` turns the parsed JobContext into a clean `Requirement[]`. Along the way it:

- **Prefers the atomic requirements** (the good, split-up list). If they're missing (an old record),
  it falls back to the raw signal lists.
- **Drops eligibility knockouts** — work authorization, visa, GPA cutoffs, enrollment, on-site, etc.
  These aren't skills; scoring them as "missing" used to unfairly cap strong candidates at 74.
  They're pulled out separately (`extractEligibilityChecks`) and shown as *self-confirm* checkboxes.
- **Drops hallucinated requirements** — if the AI's evidence quote isn't actually in the JD text,
  the requirement is discarded (`evidenceQuoteIsSupported`, using a punctuation-tolerant match).
- **Drops pure duration phrases** — "3+ years of experience" is not a skill (`isExperienceDuration`),
  but "3+ years of *Python*" keeps the Python part.
- **Assigns a weight** to each requirement so more important ones count for more:

  ```
  weight = tier_base  ×  importance  ×  category
           (must=1.0,     (high=1.0,     (technical/domain/qualification=1.0,
            technical=0.7,  medium=0.8,    responsibility=0.6, other=0.5,
            preferred=0.4)  low=0.6)       soft_skill=0.3)
  ```

  These numbers mirror how real structured-hiring scorecards weight things (a must-have counts
  ~2.5× a nice-to-have; a hard skill far above a soft skill).

- **Collapses all degree alternatives into one group** (`coalesceDegreeAlternatives`) so five
  acceptable degrees show as one requirement worth one slot, not five.

[lib/skillNormalize.ts](InternshipTracker/server/src/lib/skillNormalize.ts) provides the `canonical()` key used to de-duplicate (so "Postgres" and
"PostgreSQL" merge), and [lib/eligibility.ts](InternshipTracker/server/src/lib/eligibility.ts) provides the regex knockout detector.

### Step 2 — Judge each requirement ([llmMatchService.ts](InternshipTracker/server/src/modules/resumes/llmMatchService.ts))

This is the one place the AI makes a judgment. `callJudge()`:

- Serializes the résumé into clean text blocks (one per section: summary, education, experience,
  projects, skills).
- Sends **one** Gemini call (`gemini-3.1-flash-lite`, MEDIUM thinking, `temperature: 0`) with a
  long, carefully-tuned prompt asking for a verdict per requirement:
  - **met** = the résumé directly shows it (names or demonstrates it). Synonyms count (Git = version
    control, Golang = Go), and a higher credential satisfies a lower one.
  - **partial** = real, adjacent work that doesn't quite name the specific mechanism (e.g. an
    "N-tier backend" is *partial* for "distributed systems" — the reason states the gap).
  - **missing** = genuinely nothing.
- Each verdict comes with a **≤20-word reason**, the **résumé section** the evidence is in, and a
  **verbatim evidence snippet**.

The credit rubric is simple: **met = full marks (1.0), partial = 0.4, missing = 0.**

The prompt encodes several hard-won rules, e.g.:
- **A degree never proves a specific skill.** A "BSc Computer Science" does *not* satisfy "strong
  understanding of algorithms" unless a bullet actually demonstrates algorithms. (This was the bug
  that motivated a lot of the design: skills marked "met" pointing at a degree line the user could
  never see.)
- **Cross-credit** — one named mechanism can satisfy several areas at once ("MongoDB with sharding"
  is *both* databases *and* distributed systems).

### Step 3 — Three deterministic backstops around the AI

Because the model isn't perfectly reliable or perfectly stable, three plain-code guards wrap the
judgment:

1. **Per-requirement caching** (`requirementCacheKeys`, `ai_match_verdicts` table) — each verdict is
   cached against a hash of *(requirement + the relevant résumé content + model + prompt version)*.
   A no-change re-score reproduces the same keys → **all cache hits → zero AI calls → the exact same
   score**. Stability comes from determinism, not from freezing anything. A solid "met" is pinned to
   just its evidence section, so editing an *unrelated* section doesn't needlessly re-grade it.

2. **`preserveMetVerdicts` (regression guard)** — after a tailoring edit, if a requirement was
   previously "met" and the exact evidence it cited *is still in the résumé*, its match is restored.
   This stops the judge's natural wobble from mysteriously downgrading a match the edit never touched.
   It only fires when the proof literally still exists.

3. **`groundVerdicts` (the final authority over the AI)** — a "met"/"partial" whose evidence *isn't
   physically in the résumé* is demoted to "missing", and a specific skill "proven" only by the degree
   line is demoted. This deterministically enforces the contract no matter what the model says.

### Step 4 — Turn verdicts into a score ([scoreFromVerdicts](InternshipTracker/server/src/modules/resumes/llmMatchService.ts))

Pure maths, fully testable without a network call:

- **Collapse alternative groups** to one displayed requirement (`buildGroups`) — the best member
  supplies the verdict.
- **The user truth ledger wins over the AI** — if the user said "I have this", it's met; if they said
  "not mine", it's missing. Their word is final.
- **Weighted coverage** → `Σ(weight × credit) / Σ(weight)` → the 0–100 headline.
- **Soft knockout** — if a high-importance *must-have* is missing, the score is capped at 74 so the
  number can't claim "strong" while a must-have is absent.
- **Band** — strong (75+) / moderate (50+) / emerging (25+) / low.
- **Requirement rows** — every requirement with its verdict, reason, evidence, marks, and which
  résumé section it maps to (this is what powers the expandable breakdown and the tailoring targets).

### Step 5 — The endpoint that runs all of this ([resumeController.ts](InternshipTracker/server/src/modules/resumes/resumeController.ts))

`POST /api/resumes/:id/match-analysis` (`matchAnalysisHandler`):

1. Validates the body (application id, optional live résumé draft, optional user ledger, optional
   prior verdicts, optional `forceRescore`).
2. Fetches the résumé (verifying ownership) and the job context (must be `ready`).
3. Resolves the ledger — a ledger in the request replaces and re-saves the stored one; otherwise the
   saved one is reloaded.
4. Calls `llmJudgeMatch(...)` and returns the `MatchAnalysis`.

The client's [scoringViewModel.ts](InternshipTracker/client/src/features/resumeBuilder/scoringViewModel.ts) then reshapes that into the on-screen report: an overall
score, must-haves met, a **weight-reconciling breakdown** (Technical / Experience / Education / Soft
/ Other — the pieces literally add up to the headline), and the list of gaps grouped by résumé
section for tailoring.

---

## 5. Subsystem 3 — AI Tailoring

**Goal:** a short, honest chat that helps the user rewrite weak bullets so they *actually* score
higher — never by inventing experience.

### Files involved

| File | Role |
|---|---|
| [tailorChatService.ts](InternshipTracker/server/src/modules/resumes/tailorChatService.ts) | The whole tailoring assistant — prompt building, weak-spot grouping, the AI call, and output cleanup. |
| [resumeController.ts](InternshipTracker/server/src/modules/resumes/resumeController.ts) | The `POST /:id/tailor-chat` endpoint. |

### The data flow

```
User opens the tailor panel for a weak section (e.g. "Personal Projects")
                          │  sends: section + chat history + the weak requirements
                          ▼
        resumeController.tailorChatHandler   (validates, loads résumé + job context)
                          ▼
        tailorChatService.tailorChat
                          │  1. groups the weak spots by the résumé LINE each came from
                          │  2. builds a section-aware, honesty-bound prompt
                          │  3. generateContentGoverned() → Gemini
                          │  4. drops any fill-in-the-blank "[Database]" placeholder suggestions
                          ▼
        returns { reply, suggestions[] }  →  user applies a suggestion → re-score
```

### What makes the tailoring trustworthy

The assistant runs on `gemini-3.1-flash-lite` (LOW thinking, `temperature: 0.3` for a natural
voice) and is bound by explicit honesty rules:

- **Two sources of truth only:** (a) what's already in the résumé, and (b) **what the user explicitly
  tells it in the conversation.** The candidate is the authority on their own history — if they say
  "I used Redis", it believes them and weaves it in. But it will *never* invent a tool, employer, or
  metric on its own initiative.
- **It won't fake progress.** For a specific technical area (databases, networking…), full credit
  needs a *concrete named mechanism*. If the résumé doesn't have one, no rewrite can honestly lift it
  — so instead of sprinkling keywords around (which would manufacture *new* fake partial matches), it
  **asks the user** a clear question ("Which database did you use — Postgres, MongoDB, Redis?").
- **Weak spots are grouped by the exact bullet they come from** (`groupTargetsByEvidence`). When
  several requirements trace to one line, it produces **one** rewrite of that line (using cross-credit)
  rather than scattering skills across unrelated bullets.
- **Placeholders are stripped deterministically** (`hasPlaceholder`) — if the model disobeys and hands
  back "Built API with `[Framework]`", that suggestion is dropped because it isn't paste-ready.

Each suggestion is either a **new line** or a **contextual rewrite** of an existing line (`replaces`),
so the tailored phrasing reads naturally inside the sentence instead of being tacked on.

The **section shapes the output**: the Summary returns one finished paragraph (it's replaced
wholesale), Skills returns a short comma-separated list to merge, and the entry sections rewrite a
specific bullet in place.

---

## 6. The full end-to-end loop (how a real session flows)

The client page [AIResumeBuilderPage.tsx](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) is the conductor. A typical session:

```
1.  Analyze the job    ── POST /api/job-contexts/:appId ──▶  structured requirements stored
        │
2.  Load / parse résumé ── (POST /api/resumes/parse if from PDF) ──▶  ResumeJson
        │
3.  Score               ── POST /api/resumes/:id/match-analysis ──▶  score report + per-req verdicts
        │
4.  Open a weak section, chat
        │               ── POST /api/resumes/:id/tailor-chat ──▶  reply + ready-to-paste rewrites
        │
5.  Apply a suggestion  ── edits the local draft, then schedules a re-score
        │               ── POST /api/resumes/:id/match-analysis (with priorVerdicts) ──▶  new score
        │
6.  Confirm "I have this"/"not mine"
                        ── POST /api/resumes/:id/match-analysis (with userLedger) ──▶  updated score
```

Two smart details in the loop:

- **Coalesced re-scoring** — applying several suggestions in a row (or typing) doesn't fire a Gemini
  call each time. Edits are batched into a single trailing re-score (1.2s after applied suggestions,
  2.5s after manual typing) to respect the quota.
- **`priorVerdicts` are carried on every re-score** — they're a *cache hint only* (they tell the
  server which matches to pin), so a helpful edit can never noisily downgrade an untouched
  requirement, and the user's accept/reject decisions are never lost.

---

## 7. Who talks to whom (dependency map)

```
                         ┌─────────────────────────────────────────────┐
                         │           SHARED AI PLUMBING                 │
                         │  aiGateway ─ aiRetryService ─ aiJsonService  │
                         │  aiUsageService ─ thinkingLevel              │
                         └───────────────▲───────────▲──────────▲──────┘
                                         │           │          │
             ┌───────────────────────────┘           │          └──────────────────┐
             │                                        │                             │
   ┌─────────┴──────────┐              ┌──────────────┴───────────┐      ┌──────────┴───────────┐
   │   JD PARSING       │              │       SCORING            │      │    AI TAILORING       │
   │                    │              │                          │      │                       │
   │ jobContextAiService│              │ llmMatchService (judge)  │      │ tailorChatService     │
   │        ▲           │              │        ▲                 │      │        ▲              │
   │        │           │              │        │ uses            │      │        │              │
   │ jobContextService  │              │ matchService (compile) ──┼──┐   │        │              │
   │        ▲           │              │        │                 │  │   │        │              │
   │ jobContextController│             │ matchLedgerService       │  │   │        │              │
   │        ▲           │              │        ▲                 │  │   │        │              │
   │ jobContextRoutes   │              │ resumeController ────────┼──┼───┼── resumeController    │
   └────────────────────┘              └──────────────────────────┘  │   └───────────────────────┘
             │                                     │                  │              │
             ▼                                     ▼            uses  │              ▼
      job_contexts (DB)              ai_match_verdicts (DB)     lib/eligibility   (returns chat)
                                     resume_match_ledgers (DB)  lib/skillNormalize
                                     resumes (DB)
```

- **Scoring depends on JD Parsing's output** (the `JobContext`) and on the résumé (`ResumeJson`).
- **Tailoring depends on Scoring's output** (the weak-spot list) and the résumé + job context.
- **All three depend on the shared AI plumbing** for every Gemini call.
- `resumeController.ts` is the shared entry point for both scoring and tailoring endpoints.

---

## 8. Where the data lives (database tables)

| Table | Written by | Holds |
|---|---|---|
| `job_contexts` | JD Parsing ([jobContextService.ts](InternshipTracker/server/src/modules/jobContexts/jobContextService.ts)) | The structured requirements for each application (JSON), plus source text + status. |
| `resumes` | Résumé CRUD ([resumeService.ts](InternshipTracker/server/src/modules/resumes/resumeService.ts)) | The structured `ResumeJson` the scorer grades. |
| `ai_match_verdicts` | Scoring ([llmMatchService.ts](InternshipTracker/server/src/modules/resumes/llmMatchService.ts)) | The per-requirement verdict cache (hash → verdict), so scores are stable and cheap. |
| `resume_match_ledgers` | Scoring ([matchLedgerService.ts](InternshipTracker/server/src/modules/resumes/matchLedgerService.ts)) | The user's "I have this / not mine" decisions per résumé + application. |
| `ai_usage_daily` | Plumbing ([aiUsageService.ts](InternshipTracker/server/src/modules/ai/aiUsageService.ts)) | Today's Gemini call count per model (for the "N actions left" budget). |

---

## 9. The models & config knobs

All configured in [config/env.ts](InternshipTracker/server/src/config/env.ts). We split work across **two separate free-tier buckets**
so JD parsing and scoring/tailoring don't starve each other.

| Job | Model | Thinking depth | Why |
|---|---|---|---|
| JD parsing | `gemini-3.5-flash` | MEDIUM | Quality-critical; its own quota bucket (200/day). |
| Résumé parsing | `gemini-3.1-flash-lite` | LOW | Structural extraction; cheap bucket (1000/day). |
| **Scoring (the judge)** | `gemini-3.1-flash-lite` | MEDIUM | High RPM absorbs re-score bursts; MEDIUM claws back quality. |
| Tailoring chat | `gemini-3.1-flash-lite` | LOW | Interactive, so latency matters most. |

Key tuning facts (all captured in code comments):
- **Thinking tokens are free for us** — the free tier's binding limit is *requests per day/minute*,
  not tokens. So reasoning depth trades **latency**, not cost.
- **HIGH thinking was too slow** on the judge — it made Google's gateway return a 504 timeout. MEDIUM
  is the safe ceiling.
- Every depth is **env-tunable** (`GEMINI_*_THINKING_LEVEL`) with no redeploy, so any one call can be
  pushed up if its quality regresses or down for speed.

---

## 10. Design principles, in one place

If someone asks *"why is it built this way?"*, these are the recurring ideas:

1. **One AI call per action.** The free-tier daily request cap is the real constraint, so scoring and
   tailoring each spend at most one Gemini request — with heavy private reasoning inside that one call.
2. **Deterministic everywhere except the single judgment.** All weighting, grouping, banding, and the
   backstops are plain code, so the maths is testable and the score is reproducible.
3. **The AI is judged, not trusted.** Hallucination guards, evidence grounding, and the degree rule
   deterministically override the model when it's wrong or invents evidence.
4. **The user is the final authority on their own history.** The truth ledger overrides the AI in
   scoring, and tailoring treats the user's explicit claims as ground truth.
5. **Stability by determinism, not by freezing.** A no-change re-score returns the identical score
   because the caches reproduce identical keys — not because anything is locked.
6. **Honest failure.** Quota limits, timeouts, and busy states surface as clear, human messages, never
   raw 500s.

---

## 11. Known limitations & trade-offs (honest caveats)

None of these are bugs — they're the deliberate trade-offs the free-tier constraint forced, and
the places I'd look first if quality ever regresses.

| Area | The trade-off / limit | Why it's acceptable today |
|---|---|---|
| **One call grades everything** | All cache-missed requirements are judged in a *single* Gemini call ([callJudge](InternshipTracker/server/src/modules/resumes/llmMatchService.ts)). A JD with many requirements crams more into one prompt. | The daily request cap is the binding limit, so one call per score is non-negotiable; quality is held up by MEDIUM thinking + the self-check + the deterministic backstops. |
| **The judge isn't perfectly deterministic** | Even at `temperature: 0`, the model can wobble a verdict between runs. | This is exactly why `preserveMetVerdicts` (regression guard) and the per-requirement cache exist — a no-change re-score is byte-identical, and untouched matches don't drift. |
| **Résumé is truncated** | The judge sees at most **6000 chars** of résumé text, tailoring **5000** ([MAX_RESUME_CHARS](InternshipTracker/server/src/modules/resumes/llmMatchService.ts)). A very long résumé gets cut off. | Intern résumés are short; the cap protects latency and token use. Worth revisiting for senior CVs. |
| **Eligibility detection is regex-based** | [lib/eligibility.ts](InternshipTracker/server/src/lib/eligibility.ts) matches knockouts (work-auth, GPA, visa…) with hand-written patterns. Novel phrasings can slip through or over-match. | Deterministic and stable beats an LLM tag here; patterns are kept specific and easy to extend. |
| **Skill aliases are hand-curated (~40)** | [lib/skillNormalize.ts](InternshipTracker/server/src/lib/skillNormalize.ts) only hard-codes common abbreviations (k8s→kubernetes, etc.). | Open-ended synonyms are handled by the LLM judge ("Golang = Go"), so the alias list only needs the high-frequency cases. |
| **Cache invalidation is manual** | `PROMPT_VERSION` in [llmMatchService.ts](InternshipTracker/server/src/modules/resumes/llmMatchService.ts) must be bumped by hand after editing the judge prompt, or old cached verdicts stay live. | Swapping the *model* auto-invalidates (it's in the hash); only prompt edits need the manual bump — a known checklist item. |
| **Backfill guard acts on whole categories only** | `backfillMissingMustHaves` rebuilds a *dropped category* of must-haves, but a single item dropped *within* a present category still slips. | Acting only on whole-category gaps avoids double-counting items the extractor already split; the whole-category case was the damaging one. |
| **Judge vs. tailor tension** | The judge demands a *named mechanism* for full credit; the tailor can only add one if it's truthfully available — so some weak spots can't be lifted, only surfaced as a question. | This is intentional honesty (no faked progress), but it means the score sometimes can't reach 100 without the user supplying a real fact. |

### Natural next steps
- **Batch very large JDs** across more than one judge call if requirement counts grow.
- **Widen the alias table / eligibility patterns** as more real JDs are observed.
- **Surface the coverage-guard warnings** (`ctx.warnings`) in the UI so the user knows when a
  must-have was auto-recovered.

---

*Files referenced live under [InternshipTracker/server/src/](InternshipTracker/server/src/) (backend) and
[InternshipTracker/client/src/features/resumeBuilder/](InternshipTracker/client/src/features/resumeBuilder/) (the score/tailor UI).*
