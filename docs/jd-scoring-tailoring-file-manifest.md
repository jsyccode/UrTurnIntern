# My Part — Complete File Manifest & Summary Kit

> **Purpose (read me first).** This is a reference index of *every* file that makes up my portion of
> InternshipTracker — the **JD parsing**, **scoring**, and **AI tailoring** subsystems (plus the shared
> AI infrastructure they run on). It exists so that when the project is finished and I'm asked again to
> *"summarise the data flow, code infrastructure, and logic handling of my whole portion,"* the exact
> file set, reading order, and reference material are already collated — no re-discovery needed.
>
> **Freshness:** captured 2026-07-05. Verified against live code (`.from("…")` table usage + the client
> endpoint map). Re-verify the inventory with the commands in §9 before trusting it, since files may have
> been added/renamed after this date.

---

## 0. How to regenerate the summary (the recipe for future me)

1. **Re-verify this manifest** — run the sweep commands in [§9](#9-verification--re-discovery-commands);
   reconcile any new/renamed/deleted files against the tables below.
2. **Read the three existing summary docs first** ([§1](#1-the-existing-summary-docs-prior-output)) — they
   are the prior deliverable. The task is usually to *update/expand* them, not start from scratch.
3. **Read the files in dependency order** ([§8 reading order](#8-recommended-reading-order)) — shared AI
   plumbing → JD parsing → scoring → tailoring → client loop.
4. **Cross-check the "why" against memory** ([§7](#7-reference-material--background-context)) — the design
   decisions (free-tier constraints, judge-vs-tailor tension, degree rule, cleanup conventions) live in
   the memory notes, not always in code comments.
5. **Confirm nothing shifted** — models/thinking levels ([§6](#6-configuration--env-knobs)) and DB tables
   ([§5](#5-database-tables--migrations)) are the most likely things to have changed.

**Scope reminder — what IS my part:** JD parsing, résumé↔JD scoring, AI tailoring, and the shared Gemini
plumbing (gateway/retry/usage/json/thinking) + résumé parsing that feeds the scorer.
**What is NOT my part:** Google Calendar, in-app calendar, documents, applications CRUD (except the
ownership check my code depends on), and auth — list these as out of scope.

---

## 1. The existing summary docs (prior output)

These three already exist in `docs/` — the deliverables from the first summary pass. Build on them.

| Doc | What it is |
|---|---|
| [jd-scoring-tailoring-onepager.md](InternshipTracker/docs/jd-scoring-tailoring-onepager.md) | 2-minute skim: the three features, how they connect, headline ideas, stats. |
| [jd-scoring-tailoring-architecture.md](InternshipTracker/docs/jd-scoring-tailoring-architecture.md) | Conceptual deep dive: per-file roles, data flows, DB tables, config, design principles, known limitations. |
| [jd-scoring-tailoring-code-interaction.md](InternshipTracker/docs/jd-scoring-tailoring-code-interaction.md) | Developer trace: function-by-function call graph, data-shape morphs, cache/stability machinery, precedence order. |

---

## 2. Backend files — `server/src/`

### 2a. Shared AI plumbing — [server/src/modules/ai/](InternshipTracker/server/src/modules/ai/) (every AI call routes through here)

| File | Role | Key exports |
|---|---|---|
| [aiGateway.ts](InternshipTracker/server/src/modules/ai/aiGateway.ts) | **The single door to Gemini** — serialize, space, preflight budget, count. | `generateContentGoverned()` |
| [aiRetryService.ts](InternshipTracker/server/src/modules/ai/aiRetryService.ts) | Retry brain — per-day vs per-minute 429, timeouts, 5xx backoff. | `withAiRetry()`, `classifyRateLimit()`, `AiQuotaError` |
| [aiUsageService.ts](InternshipTracker/server/src/modules/ai/aiUsageService.ts) | Daily free-tier counter (Pacific day) in `ai_usage_daily`. | `capForModel()`, `getUsage()`, `incrementUsage()`, `markExhausted()`, `getRemaining()` |
| [aiJsonService.ts](InternshipTracker/server/src/modules/ai/aiJsonService.ts) | Robustly parse model text → JSON (strips fences). | `parseAiJson()` |
| [thinkingLevel.ts](InternshipTracker/server/src/modules/ai/thinkingLevel.ts) | Maps env word → SDK `ThinkingLevel`. | `thinkingLevel()` |
| [resumeParseAiService.ts](InternshipTracker/server/src/modules/ai/resumeParseAiService.ts) | PDF/text résumé → structured `ResumeJson` (feeds scorer). | `parseResumeWithAi()` |
| [jobContextAiService.ts](InternshipTracker/server/src/modules/ai/jobContextAiService.ts) | **JD parsing AI call** + must-have coverage guard. | `extractJobContextWithAi()`, `backfillMissingMustHaves()` |
| [aiController.ts](InternshipTracker/server/src/modules/ai/aiController.ts) | `GET /api/ai/budget` handler (remaining actions/day). | `aiBudgetHandler()` |
| [aiRoutes.ts](InternshipTracker/server/src/modules/ai/aiRoutes.ts) | Mounts the budget route (auth-guarded). | `aiRouter` |

### 2b. JD Parsing — [server/src/modules/jobContexts/](InternshipTracker/server/src/modules/jobContexts/)

| File | Role | Key exports |
|---|---|---|
| [jobContextRoutes.ts](InternshipTracker/server/src/modules/jobContexts/jobContextRoutes.ts) | Routes: `GET/POST /api/job-contexts/:applicationId`. | `jobContextsRouter` |
| [jobContextController.ts](InternshipTracker/server/src/modules/jobContexts/jobContextController.ts) | HTTP layer — validate, call service, return JSON. | `analyzeJobContextHandler()`, `getJobContextHandler()` |
| [jobContextService.ts](InternshipTracker/server/src/modules/jobContexts/jobContextService.ts) | Ownership check + upsert into `job_contexts`. | `analyzeJobDescription()`, `getJobContextForApplication()` |
| [jobContextSchema.ts](InternshipTracker/server/src/modules/jobContexts/jobContextSchema.ts) | Zod validation (incl. the `null→undefined` crash fix). | `jobContextSchema`, `analyzeJobSchema` |
| [jobContextTypes.ts](InternshipTracker/server/src/modules/jobContexts/jobContextTypes.ts) | `JobContext`, `AtomicRequirement`, `JobSignal`, row/DTO. | types + `jobContextRowToDto()` |

### 2c. Scoring + Tailoring — [server/src/modules/resumes/](InternshipTracker/server/src/modules/resumes/)

| File | Role | Key exports |
|---|---|---|
| [llmMatchService.ts](InternshipTracker/server/src/modules/resumes/llmMatchService.ts) | **The LLM judge (live scorer)** — 1 AI call + cache + backstops + scoring maths. | `llmJudgeMatch()`, `callJudge()`, `scoreFromVerdicts()`, `requirementCacheKeys()`, `groundVerdicts()`, `preserveMetVerdicts()` |
| [matchService.ts](InternshipTracker/server/src/modules/resumes/matchService.ts) | Compile `JobContext` → scored `Requirement[]`; weights; types. | `compileRequirements()`, `extractEligibilityChecks()`, `coalesceDegreeAlternatives()` |
| [matchLedgerService.ts](InternshipTracker/server/src/modules/resumes/matchLedgerService.ts) | Persist/load user truth ledger (`resume_match_ledgers`). | `getMatchLedger()`, `saveMatchLedger()`, `ledgerToMap()` |
| [tailorChatService.ts](InternshipTracker/server/src/modules/resumes/tailorChatService.ts) | **AI tailoring chat** — prompt build, weak-spot grouping, cleanup. | `tailorChat()`, `groupTargetsByEvidence()`, `buildWeakSpotBlock()`, `hasPlaceholder()` |
| [resumeController.ts](InternshipTracker/server/src/modules/resumes/resumeController.ts) | Hosts my endpoints: `match-analysis`, `tailor-chat`, `parse` (+ résumé CRUD). | `matchAnalysisHandler()`, `tailorChatHandler()`, `parseResumeHandler()` |
| [resumeRoutes.ts](InternshipTracker/server/src/modules/resumes/resumeRoutes.ts) | Routes incl. `POST /:id/match-analysis`, `/:id/tailor-chat`, `/parse`. | `resumesRouter` |
| [resumeSchema.ts](InternshipTracker/server/src/modules/resumes/resumeSchema.ts) | Zod `resumeJsonSchema` (used by parser + match input). | `resumeJsonSchema`, `createResumeSchema`, `updateResumeSchema` |
| [resumeTypes.ts](InternshipTracker/server/src/modules/resumes/resumeTypes.ts) | `ResumeJson` + entry types (server mirror of client canonical). | types + `rowToDto()`, `createEmptyResume()` |
| [resumeService.ts](InternshipTracker/server/src/modules/resumes/resumeService.ts) | Résumé CRUD on `resumes` (ownership-scoped). *Adjacent — supplies the scored `ResumeJson`.* | `getResume()`, `listResumes()`, `updateResume()` … |

### 2d. Scoring libs — [server/src/lib/](InternshipTracker/server/src/lib/)

| File | Role | Key exports |
|---|---|---|
| [eligibility.ts](InternshipTracker/server/src/lib/eligibility.ts) | Regex knockout detector (work-auth, GPA, visa…) — pulled out of scoring. | `classifyEligibility()`, `EligibilityFamily` |
| [skillNormalize.ts](InternshipTracker/server/src/lib/skillNormalize.ts) | Canonical skill key + ~40 aliases (k8s→kubernetes). | `canonical()`, `normalize()`, `ALIASES` |

### 2e. Shared plumbing (dependencies my code relies on — not exclusively mine)

| File | Why it's in scope |
|---|---|
| [config/env.ts](InternshipTracker/server/src/config/env.ts) | **All my model/thinking/cap knobs** live here (see §6). |
| [lib/supabase.ts](InternshipTracker/server/src/lib/supabase.ts) | `supabaseAdmin` — every service's DB client. |
| [app.ts](InternshipTracker/server/src/app.ts) | Mounts my routers + maps `AiQuotaError → HTTP 429`. |
| [server.ts](InternshipTracker/server/src/server.ts) | Process boot / listen. |
| [modules/auth/authMiddleware.ts](InternshipTracker/server/src/modules/auth/authMiddleware.ts) | `requireAuth` — guards every one of my routes. |
| [modules/auth/authRequest.ts](InternshipTracker/server/src/modules/auth/authRequest.ts) | `AuthenticatedRequest` type used by my handlers. |

---

## 3. Client files — `client/src/`

### 3a. JD-analysis UI — [client/src/features/applications/](InternshipTracker/client/src/features/applications/)

| File | Role |
|---|---|
| [components/ApplicationJobContextTab.tsx](InternshipTracker/client/src/features/applications/components/ApplicationJobContextTab.tsx) | The "Job Context" tab — triggers JD analysis, shows the parsed result. |
| [components/JobDescriptionFields.tsx](InternshipTracker/client/src/features/applications/components/JobDescriptionFields.tsx) | JD text / source-URL input fields. |
| [hooks/useJobContext.ts](InternshipTracker/client/src/features/applications/hooks/useJobContext.ts) | Data hook: `GET` + `POST /api/job-contexts/:applicationId` (`analyzeJob`). |
| [jobContextTypes.ts](InternshipTracker/client/src/features/applications/jobContextTypes.ts) | Client mirror of the server `JobContext` types. |

### 3b. Score + Tailor UI — [client/src/features/resumeBuilder/](InternshipTracker/client/src/features/resumeBuilder/)

| File | Role |
|---|---|
| [components/AIResumeBuilderPage.tsx](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | **The orchestrator** — score → tailor → apply → re-score loop; ledger + priorVerdicts. |
| [scoringViewModel.ts](InternshipTracker/client/src/features/resumeBuilder/scoringViewModel.ts) | Transforms server `MatchAnalysis` → UI model (breakdown buckets, tailoring targets). |
| [components/ScoreReport.tsx](InternshipTracker/client/src/features/resumeBuilder/components/ScoreReport.tsx) | Renders the score report — headline, must-haves, breakdown, gaps. |
| [components/TailorSidebars.tsx](InternshipTracker/client/src/features/resumeBuilder/components/TailorSidebars.tsx) | The tailor chat panel (`TailorPanel`) + apply-suggestion UI + preview. |
| [components/ResumeSectionsPanel.tsx](InternshipTracker/client/src/features/resumeBuilder/components/ResumeSectionsPanel.tsx) | Live-editable résumé sections (centre panel). |
| [components/ResumePreviewPane.tsx](InternshipTracker/client/src/features/resumeBuilder/components/ResumePreviewPane.tsx) | Résumé preview pane + section highlight/scroll. |
| [hooks/useAiBudget.ts](InternshipTracker/client/src/features/resumeBuilder/hooks/useAiBudget.ts) | `GET /api/ai/budget` — "N actions left today". |
| [types.ts](InternshipTracker/client/src/features/resumeBuilder/types.ts) | Client mirrors: `MatchAnalysis`, `RequirementRow`, `TailorSuggestion`, `TailorTarget`. |

### 3c. Résumé data + library — [client/src/features/resumes/](InternshipTracker/client/src/features/resumes/)

| File | Role |
|---|---|
| [types.ts](InternshipTracker/client/src/features/resumes/types.ts) | **Canonical `ResumeJson`** + entry types (server `resumeTypes.ts` mirrors this). |
| [hooks/useResume.ts](InternshipTracker/client/src/features/resumes/hooks/useResume.ts) | Load one résumé (`GET /:id`), save (`PATCH`), parse upload (`POST /parse`). |
| [hooks/useResumes.ts](InternshipTracker/client/src/features/resumes/hooks/useResumes.ts) | List / create / delete résumés. |
| [components/ResumeEditor.tsx](InternshipTracker/client/src/features/resumes/components/ResumeEditor.tsx) | Résumé editor (was site of the fixed NUL-byte bug). |
| [components/ResumePreview.tsx](InternshipTracker/client/src/features/resumes/components/ResumePreview.tsx) | Résumé preview (`PreviewSectionKey`). |
| components/{ResumeLibraryPage, ResumeDetailPage, ResumeCard, CreateResumeModal}.tsx | *Adjacent* résumé-library CRUD surface (context, not core to scoring/tailoring logic). |

### 3d. Client shared

| File | Role |
|---|---|
| [lib/api.ts](InternshipTracker/client/src/lib/api.ts) | `api()` (JSON + Bearer auth) and `apiUpload()` (multipart) — every hook calls these. |

---

## 4. API endpoint ↔ file map (the wiring)

| Endpoint | Client caller | Server route → controller → service |
|---|---|---|
| `POST /api/job-contexts/:appId` | [useJobContext.ts](InternshipTracker/client/src/features/applications/hooks/useJobContext.ts) | jobContextRoutes → `analyzeJobContextHandler` → `analyzeJobDescription` → `extractJobContextWithAi` |
| `GET /api/job-contexts/:appId` | [useJobContext.ts](InternshipTracker/client/src/features/applications/hooks/useJobContext.ts) | jobContextRoutes → `getJobContextHandler` → `getJobContextForApplication` |
| `POST /api/resumes/parse` | [useResume.ts](InternshipTracker/client/src/features/resumes/hooks/useResume.ts) (`apiUpload`) | resumeRoutes → `parseResumeHandler` → `parseResumeWithAi` |
| `POST /api/resumes/:id/match-analysis` | [AIResumeBuilderPage.tsx](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | resumeRoutes → `matchAnalysisHandler` → `llmJudgeMatch` |
| `POST /api/resumes/:id/tailor-chat` | [AIResumeBuilderPage.tsx](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | resumeRoutes → `tailorChatHandler` → `tailorChat` |
| `GET /api/ai/budget` | [useAiBudget.ts](InternshipTracker/client/src/features/resumeBuilder/hooks/useAiBudget.ts) | aiRoutes → `aiBudgetHandler` → `getRemaining` |
| `GET/POST/PATCH/DELETE /api/resumes` | [useResumes.ts](InternshipTracker/client/src/features/resumes/hooks/useResumes.ts) / [useResume.ts](InternshipTracker/client/src/features/resumes/hooks/useResume.ts) | resumeRoutes → CRUD handlers → resumeService |

---

## 5. Database tables & migrations — `supabase/migrations/`

**Live tables my code touches** (verified via `.from("…")`):

| Table | Migration | Written/read by |
|---|---|---|
| `job_contexts` | [20260601000003_create_job_contexts.sql](InternshipTracker/supabase/migrations/20260601000003_create_job_contexts.sql) | jobContextService (JD parsing output) |
| `resumes` | [20260601000001_create_resumes.sql](InternshipTracker/supabase/migrations/20260601000001_create_resumes.sql) | resumeService (the scored `ResumeJson`) |
| `ai_match_verdicts` | [20260617000002_add_verdict_cache.sql](InternshipTracker/supabase/migrations/20260617000002_add_verdict_cache.sql) | llmMatchService (per-requirement verdict cache) |
| `resume_match_ledgers` | [20260622000001_create_resume_match_ledgers.sql](InternshipTracker/supabase/migrations/20260622000001_create_resume_match_ledgers.sql) | matchLedgerService (user truth ledger) |
| `ai_usage_daily` | [20260702000001_create_ai_usage_daily.sql](InternshipTracker/supabase/migrations/20260702000001_create_ai_usage_daily.sql) | aiUsageService (+ `increment_ai_usage` RPC) |
| `applications` | [20260522093912_initial_core_schema.sql](InternshipTracker/supabase/migrations/20260522093912_initial_core_schema.sql) | *shared* — ownership check my services depend on |

**Context / historical migrations (know they exist):**
- [20260624000001_drop_match_embeddings.sql](InternshipTracker/supabase/migrations/20260624000001_drop_match_embeddings.sql) — dropped the **dead** deterministic/embedding scorer; explains why scoring is LLM-judge-only now. See [[scoring-system-rewrite-plan]].
- [20260601000002_create_resume_versions.sql](InternshipTracker/supabase/migrations/20260601000002_create_resume_versions.sql) (`resume_versions`) and [20260601000004_create_ai_tailoring_runs.sql](InternshipTracker/supabase/migrations/20260601000004_create_ai_tailoring_runs.sql) (`ai_tailoring_runs`) — tables/types exist but are **NOT wired into live code** (tailoring is stateless chat). Mention only as "defined, unused."

---

## 6. Configuration & env knobs (all in [config/env.ts](InternshipTracker/server/src/config/env.ts))

| Job | Model env | Model (default) | Thinking env | Default | Daily cap |
|---|---|---|---|---|---|
| JD parsing | `GEMINI_PARSE_MODEL` | `gemini-3.5-flash` | `GEMINI_PARSE_THINKING_LEVEL` | medium | `GEMINI_PARSE_DAILY_CAP` = 200 |
| Scoring (judge) | `GEMINI_JUDGE_MODEL` | `gemini-3.1-flash-lite` | `GEMINI_JUDGE_THINKING_LEVEL` | medium | shares `GEMINI_DAILY_CAP` = 1000 |
| Résumé parse | `GEMINI_MODEL` | `gemini-3.1-flash-lite` | `GEMINI_RESUME_PARSE_THINKING_LEVEL` | low | shares `GEMINI_DAILY_CAP` |
| Tailoring | `GEMINI_MODEL` | `gemini-3.1-flash-lite` | `GEMINI_TAILOR_THINKING_LEVEL` | low | shares `GEMINI_DAILY_CAP` |

Other knobs: `GEMINI_MIN_SPACING_MS` (6000), `GEMINI_REQUEST_TIMEOUT_MS` (90000). **Two free-tier buckets:**
`GEMINI_PARSE_MODEL` (JD parse) vs `GEMINI_MODEL` (everything else) — they don't starve each other.
*If defaults changed, trust the code over this table.* Background in [[ai-request-governor]].

---

## 7. Reference material / background context

**Docs** (§1): onepager, architecture, code-interaction.

**Memory notes** (the "why" behind decisions — consult when explaining rationale):
- [[prefers-free-llm-tier]] — the free-tier constraint that shapes everything.
- [[ai-resume-builder-progress]] — phase status of the whole builder.
- [[scoring-system-rewrite-plan]] — live scorer = LLM judge only; dead engine deleted.
- [[ai-request-governor]] — models, thinking levels, gateway serialization.
- [[jd-pipeline-dryrun-findings]] — measured JD-parse leaks (e.g. `fieldOfStudy:null` crash).
- [[tailor-vs-judge-contradiction]] — why tailoring can't always lift a score.
- [[tailor-trusts-user-claims]] — honesty guard: user's explicit claims = ground truth.
- [[production-code-cleanup-conventions]] — no version suffixes, no changelog comments, **no tests/dev-scripts in my part** (removed 2026-07-04).

**Design principles to restate in any summary:** one AI call per action · deterministic except the single
judgment · the AI is judged not trusted (grounding) · the user has final say (ledger) · stability by
determinism not freezing · honest failure (quota/timeout messages).

---

## 8. Recommended reading order

To rebuild the mental model fast, read in this dependency order:

```
1. config/env.ts                    (the knobs)
2. ai/aiGateway.ts → aiRetryService.ts → aiUsageService.ts → aiJsonService.ts → thinkingLevel.ts   (plumbing)
3. jobContexts/*  +  ai/jobContextAiService.ts                                                       (JD parsing)
4. lib/skillNormalize.ts → lib/eligibility.ts → resumes/matchService.ts → resumes/llmMatchService.ts (scoring)
5. resumes/tailorChatService.ts                                                                      (tailoring)
6. resumes/resumeController.ts + resumeRoutes.ts                                                     (HTTP wiring)
7. client: useJobContext.ts → AIResumeBuilderPage.tsx → scoringViewModel.ts → useResume.ts           (the loop)
```

---

## 9. Verification / re-discovery commands

Run these from `InternshipTracker/` to confirm the manifest is still accurate before summarising:

```bash
# Backend file set for my part (non-test):
find server/src/modules/ai server/src/modules/jobContexts server/src/modules/resumes server/src/lib -name "*.ts"

# Which DB tables the live code actually touches:
grep -rhoE '\.from\("[a-z_]+"\)|rpc\("[a-z_]+"' server/src --include="*.ts" | sort | uniq -c | sort -rn

# Which client files call my endpoints:
grep -rn "/api/\(resumes\|job-contexts\|ai\)" client/src/features --include="*.ts*"

# Production compiles cleanly:
cd server && npm run typecheck
```

*(There is intentionally no test suite / dev-script for my part — removed 2026-07-04 per
[[production-code-cleanup-conventions]]. Verification is `typecheck` only.)*
