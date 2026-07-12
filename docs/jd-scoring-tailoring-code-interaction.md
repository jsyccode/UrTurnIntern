# Code Interaction & Data-Flow Trace (Developer Reference)

*This is the technical companion to
[jd-scoring-tailoring-architecture.md](InternshipTracker/docs/jd-scoring-tailoring-architecture.md). Where that doc explains the **concepts**, this one
traces the **actual code**: which function calls which, what data shape crosses each boundary, and
how one type morphs into the next until a score or a suggestion comes out. Read it with the files
open — every function is line-linked.*

---

## 0. How to read this doc

- **`FILE › functionName(args): ReturnType`** names a function and where it lives.
- Indented trees are **call stacks** — deeper indentation = called by the line above it.
- **`// ▸ shape`** comments annotate what data looks like at that point in the flow.
- Function/type names are in `code`; file names are clickable links.

The single most important idea: **every subsystem bottoms out at the same two functions** —
`withAiRetry(() => generateContentGoverned(...))`. Learn that inner path once (section 2) and the
three subsystems are just different prompts feeding it.

---

## 1. The cast — every file and its key functions

### Shared AI plumbing — [server/src/modules/ai/](InternshipTracker/server/src/modules/ai/)

| File | Key functions (signature) |
|---|---|
| [aiGateway.ts](InternshipTracker/server/src/modules/ai/aiGateway.ts) | `generateContentGoverned(args): Promise<Result>` · `enqueue<T>(task)` · `getClient()` |
| [aiRetryService.ts](InternshipTracker/server/src/modules/ai/aiRetryService.ts) | `withAiRetry<T>(op): Promise<T>` · `classifyRateLimit(err)` · `isRateLimitError(err)` · `isTimeoutOrNetworkError(err)` · `class AiQuotaError` |
| [aiUsageService.ts](InternshipTracker/server/src/modules/ai/aiUsageService.ts) | `capForModel(model)` · `getUsage(model)` · `incrementUsage(model)` · `markExhausted(model)` · `getRemaining(model)` · `pacificDate()` |
| [aiJsonService.ts](InternshipTracker/server/src/modules/ai/aiJsonService.ts) | `parseAiJson(content: string): unknown` |
| [thinkingLevel.ts](InternshipTracker/server/src/modules/ai/thinkingLevel.ts) | `thinkingLevel(name): ThinkingLevel` |
| [resumeParseAiService.ts](InternshipTracker/server/src/modules/ai/resumeParseAiService.ts) | `parseResumeWithAi(input): Promise<ResumeJson>` · `normalizeResumeJson(raw)` |

### JD Parsing — [server/src/modules/jobContexts/](InternshipTracker/server/src/modules/jobContexts/)

| File | Key functions |
|---|---|
| [jobContextRoutes.ts](InternshipTracker/server/src/modules/jobContexts/jobContextRoutes.ts) | route table: `GET/POST /:applicationId` |
| [jobContextController.ts](InternshipTracker/server/src/modules/jobContexts/jobContextController.ts) | `analyzeJobContextHandler(req,res,next)` · `getJobContextHandler(...)` |
| [jobContextService.ts](InternshipTracker/server/src/modules/jobContexts/jobContextService.ts) | `analyzeJobDescription(userId, appId, sourceUrl, sourceText): Promise<JobContextDto>` · `getJobContextForApplication(userId, appId)` |
| [ai/jobContextAiService.ts](InternshipTracker/server/src/modules/ai/jobContextAiService.ts) | `extractJobContextWithAi({company,role,sourceText}): Promise<JobContext>` · `backfillMissingMustHaves(ctx, sourceText): void` |
| [jobContextSchema.ts](InternshipTracker/server/src/modules/jobContexts/jobContextSchema.ts) | `jobContextSchema` · `analyzeJobSchema` · `optionalString` |
| [jobContextTypes.ts](InternshipTracker/server/src/modules/jobContexts/jobContextTypes.ts) | `JobContext` · `AtomicRequirement` · `JobSignal` · `jobContextRowToDto()` |

### Scoring — [server/src/modules/resumes/](InternshipTracker/server/src/modules/resumes/) + [lib/](InternshipTracker/server/src/lib/)

| File | Key functions |
|---|---|
| [resumeController.ts](InternshipTracker/server/src/modules/resumes/resumeController.ts) | `matchAnalysisHandler(req,res,next)` · `tailorChatHandler(...)` |
| [matchService.ts](InternshipTracker/server/src/modules/resumes/matchService.ts) | `compileRequirements(jobContext, sourceText?): Requirement[]` · `extractEligibilityChecks(...)` · `coalesceDegreeAlternatives(reqs)` · `deriveImportance()` · `evidenceQuoteIsSupported()` · `isExperienceDuration()` |
| [llmMatchService.ts](InternshipTracker/server/src/modules/resumes/llmMatchService.ts) | `llmJudgeMatch(...): Promise<MatchAnalysis>` · `callJudge(...)` · `requirementCacheKeys(...)` · `perReqHash()` · `loadVerdict()`/`saveVerdict()` · `preserveMetVerdicts()` · `groundVerdicts()` · `scoreFromVerdicts()` · `buildGroups()` · `groupMembership()` |
| [matchLedgerService.ts](InternshipTracker/server/src/modules/resumes/matchLedgerService.ts) | `getMatchLedger()` · `saveMatchLedger()` · `ledgerToMap(entries): UserLedger` |
| [lib/eligibility.ts](InternshipTracker/server/src/lib/eligibility.ts) | `classifyEligibility(text): EligibilityFamily \| null` |
| [lib/skillNormalize.ts](InternshipTracker/server/src/lib/skillNormalize.ts) | `canonical(raw): string` · `normalize()` · `ALIASES` |

### AI Tailoring + Client

| File | Key functions |
|---|---|
| [tailorChatService.ts](InternshipTracker/server/src/modules/resumes/tailorChatService.ts) | `tailorChat(opts): Promise<TailorChatResult>` · `groupTargetsByEvidence()` · `buildWeakSpotBlock()` · `hasPlaceholder()` · `normaliseSuggestion()` |
| [scoringViewModel.ts](InternshipTracker/client/src/features/resumeBuilder/scoringViewModel.ts) *(client)* | `buildScoringViewModel(analysis): ScoringViewModel` · `toItem()` · `sectionFor()` · `bucketForCategory()` |
| [AIResumeBuilderPage.tsx](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) *(client)* | `runAnalysis()` · `onChatSend()` · `onApplySuggestion()` · `submitVerdict()` · `scheduleRescore()` · `deriveLedger()` · `toPriorVerdicts()` · `applySuggestionToResume()` |

---

## 2. The shared AI call path (learn this once)

Every AI feature calls this exact two-layer sandwich. Nothing talks to the Gemini SDK directly.

```
withAiRetry(async () => {                          // aiRetryService.ts:107  — the RETRY layer
   const res = await generateContentGoverned({     // aiGateway.ts:56        — the GOVERNOR layer
      model, contents, config: { temperature, responseMimeType, thinkingConfig }
   })
   if (!res.text) throw new Error("Empty …")
   return parseAiJson(res.text)                     // aiJsonService.ts:1     — text → JSON object
})
```

### 2a. Inside `generateContentGoverned(args)` — [aiGateway.ts:56](InternshipTracker/server/src/modules/ai/aiGateway.ts#L56)

```
generateContentGoverned(args)
 └─ enqueue(task)                        // one global promise chain → calls run one-at-a-time
     └─ task():
        1. await getUsage(model) >= capForModel(model)   // aiUsageService — PREFLIGHT the daily budget
             → if spent: throw new AiQuotaError("daily")  // fail fast, no wasted request
        2. wait (GEMINI_MIN_SPACING_MS − sinceLastCall)  // SPACE calls to this model (6s default)
        3. getClient().models.generateContent(args)      // the actual Gemini SDK call
        4. await incrementUsage(model)                   // COUNT this successful call
           catch (err):
             if classifyRateLimit(err).kind === "perDay"
                → await markExhausted(model)              // snap the bucket to 0 so the UI corrects
             throw err
```

Key point: `enqueue` chains every call onto one shared `Promise`, so a burst (score → auto-rescore
→ tailor) is **serialized**, never parallel. That's what keeps us under the per-minute request limit.

### 2b. Inside `withAiRetry(operation)` — [aiRetryService.ts:107](InternshipTracker/server/src/modules/ai/aiRetryService.ts#L107)

An infinite loop that runs `operation()` and *classifies* any error:

```
for (;;) try { return await operation() } catch (err):
   err is AiQuotaError            → throw it            (terminal — preflight already decided)
   isTimeoutOrNetworkError(err)   → retry once fast, else "took too long"
   isRateLimitError(err):
        classifyRateLimit(err).kind === "perDay"  → throw AiQuotaError("daily")   (hopeless till midnight PT)
        === "perMinute"                            → sleep(retryDelay), retry once  (recovers in seconds)
   isRetryableAiError(err)        → exponential backoff [2s, 6s, 15s], up to 3×
   else                           → rethrow
```

`classifyRateLimit` [aiRetryService.ts:67](InternshipTracker/server/src/modules/ai/aiRetryService.ts#L67) reads Gemini's structured error body
(`error.details[].violations[].quotaId`) to tell per-day from per-minute, and falls back to scanning
the message text. **Per-day always wins** if both are present (it's the worse constraint).

Finally, when an `AiQuotaError` bubbles all the way up, the Express error handler in
[app.ts:47](InternshipTracker/server/src/app.ts#L47) turns it into an HTTP **429** with a machine-readable `code`
(`ai_daily_quota` / `ai_minute_quota`) so the client shows the right state.

> **Everything below just builds a different prompt and hands it to this path.**

---

## 3. Trace A — JD Parsing

**Endpoint:** `POST /api/job-contexts/:applicationId` → **Output:** a `JobContext` row in the DB.

```
HTTP POST { pastedJobDescription, sourceUrl? }
 │
 ▼ jobContextRoutes.ts:25 ──requireAuth──▶ analyzeJobContextHandler         // controller
 │     body = analyzeJobSchema.parse(req.body)   // jobContextSchema.ts:83 — min 50 chars
 │
 ▼ jobContextService.ts:21 › analyzeJobDescription(userId, appId, sourceUrl, sourceText)
 │     1. supabase.from("applications").select("company, role")…  // OWNERSHIP CHECK (401/404 if not yours)
 │        // ▸ { company, role }
 │     2. extractJobContextWithAi({ company, role, sourceText })
 │     3. supabase.from("job_contexts").upsert({ context_json, status:"ready", … }, { onConflict:"application_id" })
 │
 ▼ ai/jobContextAiService.ts:60 › extractJobContextWithAi({ company, role, sourceText })
 │     systemPrompt + userPrompt  (the big "split every requirement into atomic items" instructions)
 │     parsed = await withAiRetry(() => generateContentGoverned({          // ◀── shared path (§2)
 │                  model: env.GEMINI_PARSE_MODEL,        // gemini-3.5-flash
 │                  config:{ temperature:0, responseMimeType:"application/json",
 │                           thinkingConfig:{ thinkingLevel: thinkingLevel(env.GEMINI_PARSE_THINKING_LEVEL) } } })  // MEDIUM
 │              → parseAiJson(res.text))
 │     // ▸ parsed: unknown (raw model JSON)
 │     context = jobContextSchema.parse(parsed)          // jobContextSchema.ts:56 — throws ZodError→400
 │     // ▸ context: JobContext  { requirements[], requiredSkills[], preferredSkills[], technicalKeywords[], … }
 │     backfillMissingMustHaves(context, sourceText)     // MUTATES context in place (coverage guard)
 │     return context
 ▼
 stored → job_contexts.context_json (JSON)   +  returned to client as JobContextDto
```

### The two guards inside this trace

- **`optionalString`** [jobContextSchema.ts:8](InternshipTracker/server/src/modules/jobContexts/jobContextSchema.ts#L8) — a Zod `preprocess` that maps `null → undefined`
  *before* validation. Without it, the model returning `"fieldOfStudy": null` throws a ZodError and
  the whole parse 500s. This is the fix for the measured "frontend JD with no degree field crashed
  the analysis" bug.
- **`backfillMissingMustHaves(ctx, sourceText)`** [jobContextAiService.ts:22](InternshipTracker/server/src/modules/ai/jobContextAiService.ts#L22) — loops the
  scored categories (`technical`, `domain`, `qualification`); if `ctx.requirements` has **no** `tier:"must"`
  item for a category that `ctx.requiredSkills` *does* list, it rebuilds those must-haves from the
  signal list and pushes a `warnings[]` note. It early-returns when `requirements` is empty (so the
  scorer's signal-list fallback isn't suppressed).

---

## 4. Trace B — Scoring (the deep one)

**Endpoint:** `POST /api/resumes/:id/match-analysis` → **Output:** a `MatchAnalysis`.

### 4a. Controller: assemble the inputs — [resumeController.ts:154](InternshipTracker/server/src/modules/resumes/resumeController.ts#L154)

```
matchAnalysisHandler
 │  { applicationId, userLedger?, priorVerdicts?, resumeJson?, forceRescore? } = matchAnalysisSchema.parse(body)
 │  resume       = await getResume(userId, resumeId)            // ownership; resumeService.ts:21
 │  scoringJson  = clientResumeJson ?? resume.resumeJson        // prefer the live unsaved draft
 │  jobContext   = await getJobContextForApplication(userId, applicationId)   // must be status "ready"
 │  ── resolve the truth ledger ──
 │     bodyLedger provided?  → saveMatchLedger(...)  (persist, it's the new truth)
 │     else                  → ledgerEntries = getMatchLedger(...)   (reload saved decisions)
 │     userLedger = ledgerEntries.length ? ledgerToMap(ledgerEntries) : undefined   // Map<reqKey, {verdict,snippet}>
 │
 ▼ llmJudgeMatch(scoringJson, jobContext.contextJson, userLedger, jobContext.sourceText, priorVerdicts, forceRescore)
```

### 4b. The orchestrator — [llmMatchService.ts:612](InternshipTracker/server/src/modules/resumes/llmMatchService.ts#L612) `llmJudgeMatch(...)`

This is the spine. Each arrow is a data transformation:

```
llmJudgeMatch(resume, jobContext, ledger?, sourceText?, priorVerdicts?, forceRescore?)
 │
 │ 1. reqs = compileRequirements(jobContext, sourceText)         // JobContext ──▶ Requirement[]
 │        eligibilityChecks = extractEligibilityChecks(...)      // knockouts pulled aside
 │        if reqs.length === 0 → return { score:0, band:"low", … }  (early exit)
 │
 │ 2. resumeText = resumeToText(resume)                          // ResumeJson ──▶ string (≤6000 chars, per-section)
 │
 │ 3. keys = requirementCacheKeys(reqs, resume, resumeText, priorVerdicts)   // Requirement[] ──▶ string[] (sha256 hashes)
 │
 │ 4. cached = forceRescore ? [null…] : await Promise.all(keys.map(loadVerdict))   // read ai_match_verdicts
 │    missIdx = indices where cached[i] === null
 │    if missIdx.length:
 │       fresh = await gradeAll(resumeText, missReqs, seniority)  // ──▶ ONE Gemini judge call (callJudge)
 │       Promise.all(missIdx.map save to ai_match_verdicts)
 │       splice fresh into cached
 │    judged = cached as Judged[]                                // Requirement[] now has a parallel Judged[]
 │
 │ 5. judged = preserveMetVerdicts(reqs, judged, resumeText, priorVerdicts)   // restore stable matches
 │ 6. judged = groundVerdicts(reqs, judged, resume, resumeText)               // demote unproven matches
 │
 │ 7. analysis = scoreFromVerdicts(reqs, judged, ledger)         // (Requirement[], Judged[]) ──▶ MatchAnalysis
 └─ return { ...analysis, eligibilityChecks? }
```

### 4c. Step 1 detail — `compileRequirements` — [matchService.ts:197](InternshipTracker/server/src/modules/resumes/matchService.ts#L197)

Turns the parsed JD into scored, de-duplicated requirements. The `upsert()` closure is the filter
gauntlet each candidate requirement runs:

```
compileRequirements(jobContext, sourceText) → Requirement[]
 │  byKey = new Map<string, Requirement>()
 │  upsert(input):                                            // called per requirement / signal
 │     if !isScoredCategory(cat)                    → skip
 │     if classifyEligibility(label+evidence) != null → skip  // eligibility.ts — knockout, not a skill
 │     if !evidenceQuoteIsSupported(evidence, src)  → skip     // hallucination guard (loosened match)
 │     if isExperienceDuration(label)               → skip     // "3+ years" is not a skill
 │     key = canonical(label)                                  // skillNormalize.ts — "K8s" → "kubernetes"
 │     importance = deriveImportance(origin, category)         // DERIVED, not from the LLM
 │     weight = LIST_BASE[origin] × IMPORTANCE_MUL[importance] × CATEGORY_MUL[category]
 │     byKey.set(key, {…})  // keep the HIGHER-weight one on key collision
 │
 │  ── source selection ──
 │  if jobContext.requirements (atomic list) present & non-empty:
 │        upsert each atomic req (origin = tier==="must" ? "required" : "preferred")
 │  else  // fallback for old records
 │        process(requiredSkills,"required"); process(technicalKeywords,"technical"); process(preferredSkills,"preferred")
 │
 └─ return coalesceDegreeAlternatives([...byKey.values()])     // force every qualification into ONE "degree" group
```

`deriveImportance` [matchService.ts:135](InternshipTracker/server/src/modules/resumes/matchService.ts#L135) deliberately **ignores the LLM's importance tag**
(measured: the parser collapses ~every must-have to "high", so the tag carries no signal). Instead:
`preferred → low`; required **hard** skill → `high`; required **soft** skill/responsibility → `medium`.
Only a missing `high` fires the soft knockout later.

### 4d. Step 3+4 detail — the cache, and what triggers a re-grade

This is the subtlest machinery in the whole system, so it gets its own section — see **§7**. In
short: `requirementCacheKeys` decides *what slice of the résumé* each requirement's verdict depends
on, so an edit only re-grades the requirements it could actually affect.

### 4e. Step 4 detail — `callJudge` — [llmMatchService.ts:145](InternshipTracker/server/src/modules/resumes/llmMatchService.ts#L145)

The one AI judgment. Builds a numbered requirement list, sends the big rubric prompt, maps results
back **by index**:

```
callJudge(resumeText, reqs, seniority) → Judged[]
 │  reqList = reqs.map((r,i) => `${i}. [${tier}·${category}·alt:${group}] ${label} (JD:"${evidence}")`)
 │  prompt  = <the met/partial/missing rubric + degree rule + cross-credit + worked examples + self-check>
 │  parsed  = await withAiRetry(() => generateContentGoverned({          // ◀── shared path (§2)
 │              model: env.GEMINI_JUDGE_MODEL,       // gemini-3.1-flash-lite
 │              config:{ temperature:0, responseMimeType:"application/json",
 │                       thinkingConfig:{ thinkingLevel: thinkingLevel(env.GEMINI_JUDGE_THINKING_LEVEL) } } })  // MEDIUM
 │            → parseAiJson(res.text))
 │  validated = judgeSchema.parse(parsed)            // { results: [{ index, verdict, reason, section, evidence }] }
 └─ return reqs.map((_, i) => match by index, normaliseSection(section), or fallback {verdict:"missing"})
```

`normaliseSection` [llmMatchService.ts:116](InternshipTracker/server/src/modules/resumes/llmMatchService.ts#L116) coerces the model's free-text section label
("personal projects") to a canonical token (`project`) instead of throwing.

### 4f. Steps 5–6 — the two deterministic backstops (order matters)

```
preserveMetVerdicts(reqs, judged, resumeText, priorVerdicts)   // llmMatchService.ts:578 — RESTORE
   for each prior verdict that was "met" AND whose cited evidence snippet is STILL in resumeText:
      if the group no longer grades as met on this re-roll → restore "met" on its representative member
   // stops judge noise from downgrading an untouched match after a helpful edit. No-op on first analysis.

groundVerdicts(reqs, judged, resume, resumeText)               // llmMatchService.ts:542 — DEMOTE  (FINAL authority)
   for each met/partial:
      if evidence not physically in resumeText (stripToWords match)        → demote to "missing"
      if non-qualification req whose evidence IS an education header line   → demote to "missing"
   // enforces "evidence must exist" + "a degree never proves a specific skill" regardless of the model
```

Order is intentional: **preserve runs first** so a restored "met" is still re-validated by grounding
(an invalid restore is caught). Both skip user-ledger'd requirements — the ledger wins in step 7.

### 4g. Step 7 — `scoreFromVerdicts` → `MatchAnalysis` — [llmMatchService.ts:689](InternshipTracker/server/src/modules/resumes/llmMatchService.ts#L689)

Pure maths, no network — deterministic and side-effect-free.

```
scoreFromVerdicts(reqs, judged, ledger) → MatchAnalysis
 │  groups = buildGroups(reqs, judged, ledger)          // collapse alt-groups → Group[] (one per displayed req)
 │     · best (highest CREDIT) member supplies the displayed verdict/evidence
 │     · LEDGER OVERRIDE: accepted anywhere → "met"; else rejected → "missing"   (final authority)
 │  CREDIT = { met:1, partial:0.4, missing:0 }
 │  overall = weightedCoverage(groups)  =  Σ(weight·credit) / Σ(weight)          // 0..1
 │  hasUnmetHighMustHave = required groups.some(high && missing)
 │  overallMatchScore = hasUnmetHighMustHave ? min(74, round(100·overall)) : round(100·overall)   // SOFT KNOCKOUT
 │  band = bandFor(score, hasUnmetHighMustHave)          // strong≥75 / moderate≥50 / emerging≥25 / low
 │  rows = groups.sort(gaps-first, must-haves-first).map(→ RequirementRow{ mark, credit, state, evidence, section })
 └─ return { overallMatchScore, band, strongMatches, missingSignals, recommendedActions, requirementRows }
```

`buildGroups` → `groupMembership` [llmMatchService.ts:410](InternshipTracker/server/src/modules/resumes/llmMatchService.ts#L410) is what makes "React or Angular
or Vue" show as **one** row: members sharing an `alternativeGroup` collapse, and the group's stable
identity (`repKey`) is its highest-weight member — chosen **independently of verdicts** so the key
never shifts between re-judges (the cache and `preserveMetVerdicts` look groups up by it).

### 4h. Data-shape morph (Trace B in one line)

```
JobContext ──compileRequirements──▶ Requirement[] ──callJudge──▶ Judged[]
           ──preserve/ground──▶ Judged[]′ ──buildGroups──▶ Group[] ──scoreFromVerdicts──▶ MatchAnalysis
```

---

## 5. Trace C — AI Tailoring

**Endpoint:** `POST /api/resumes/:id/tailor-chat` → **Output:** `{ reply, suggestions[] }`.

```
HTTP POST { section, applicationId?, messages[], targetRequirements[]? }
 │
 ▼ resumeController.ts:240 › tailorChatHandler
 │     parse tailorChatSchema; resume = getResume(...); jobContext = getJobContextForApplication(...)?.contextJson
 │
 ▼ tailorChatService.ts:208 › tailorChat({ resume, jobContext, section, messages, targetRequirements })
 │  1. { grouped, ungrounded } = groupTargetsByEvidence(targets)     // cluster weak spots by the résumé LINE they cite
 │        · key = stripToWords(evidence)  → same-line targets land in ONE TargetGroup
 │        · targets with no evidence (missing reqs) → `ungrounded`
 │  2. weakSpotBlock = buildWeakSpotBlock(targets, isEntrySection)   // the "BULLET n: … scores PARTIAL on: …" block
 │        + the credit rubric + "DO NOT FAKE PROGRESS" honesty rules
 │  3. formatNote = per-section output contract (summary=one paragraph / skills=CSV list / entry=rewrite-in-place)
 │  4. prompt = résumé (resumeToText) + job (jobContextToText) + weakSpotBlock + history + HARD RULES
 │  5. return withAiRetry(() => generateContentGoverned({           // ◀── shared path (§2)
 │             model: env.GEMINI_MODEL,          // gemini-3.1-flash-lite
 │             config:{ temperature:0.3, responseMimeType:"application/json",
 │                      thinkingConfig:{ thinkingLevel: thinkingLevel(env.GEMINI_TAILOR_THINKING_LEVEL) } } })  // LOW
 │           → chatSchema.parse(parseAiJson(res.text)))
 │        suggestions = parsed.suggestions
 │              .map(normaliseSuggestion)                 // string | {text,replaces} → {text, replaces?}
 │              .filter(s => s && !hasPlaceholder(s.text))  // DROP "[Database Name]" template rewrites
 └─ { reply, suggestions }
```

The honesty machinery is entirely in the **prompt** (`buildWeakSpotBlock` + HARD RULES) plus one
deterministic post-filter: `hasPlaceholder` [tailorChatService.ts:204](InternshipTracker/server/src/modules/resumes/tailorChatService.ts#L204) drops any suggestion
containing `[…letters…]` or `{{…}}` — the model is told to *ask the user* instead of emitting a
fill-in-the-blank, and this catches it when it disobeys.

`groupTargetsByEvidence` is the key correctness helper: by clustering weak spots that cite the *same*
bullet, the prompt can instruct **one rewrite per bullet** (using cross-credit) rather than smearing a
skill across unrelated bullets and manufacturing new fake partials.

---

## 6. The client loop — who calls the endpoints, and when

[AIResumeBuilderPage.tsx](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) is the orchestrator. It keeps a live `draftRef` (unsaved edits),
a `ledgerRef` (accept/reject decisions), and `rowsRef` (current verdicts).

```
── SCORE ──────────────────────────────────────────────────────────────────
runAnalysis({ ledger?, priorVerdicts?, force? })          // AIResumeBuilderPage.tsx:196
   body = { applicationId, resumeJson: draftRef.current, userLedger?, priorVerdicts?, forceRescore? }
   data = await api POST /api/resumes/:id/match-analysis
   setAnalysis(data.analysis);  setLedger(deriveLedger(data.analysis))
        │
        ▼ vm = buildScoringViewModel(analysis)             // scoringViewModel.ts:245  → the on-screen report
              · toItem() computes points = 100·weight·credit / Σweight   (per-req contribution)
              · sectionFor(row) routes each gap to a résumé section (drives the tailoring panel)
              · breakdown[] = weight-reconciling buckets (Σ points == headline)

── TAILOR ─────────────────────────────────────────────────────────────────
onChatSend(section, messages, targetRequirements)          // AIResumeBuilderPage.tsx:305
   await api POST /api/resumes/:id/tailor-chat  →  { reply, suggestions }

── APPLY + RE-SCORE (the loop closes) ─────────────────────────────────────
onApplySuggestion(section, text, targetId, replaces?)      // AIResumeBuilderPage.tsx:338
   next = applySuggestionToResume(draft, section, text, targetId, replaces)   // line:600
        · summary → replace whole text ;  skills → merge de-duped ;  entry → rewrite bullet matching `replaces`
   setDraft(next);  scheduleRescore(1200)
        │
        ▼ scheduleRescore(delay) debounces, then:
             runAnalysis({ ledger: ledgerRef.current, priorVerdicts: toPriorVerdicts(rowsRef.current) })

── USER VERDICT ───────────────────────────────────────────────────────────
submitVerdict(reqKey, "accepted"|"rejected")               // AIResumeBuilderPage.tsx:287
   runAnalysis({ ledger: next, priorVerdicts: toPriorVerdicts(rowsRef.current) })
```

Two transforms bridge client ↔ server:
- **`deriveLedger(analysis)`** [line 46](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L46) — pulls the `userVerdict` fields out of the returned rows
  back into the flat `LedgerEntry[]` wire shape.
- **`toPriorVerdicts(rows)`** [line 55](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L55) — projects each row down to `{ key, state, section,
  evidence, reason, userVerdict? }` — exactly what the server's `priorVerdicts` cache-hint expects.

---

## 7. Deep dive — the cache & stability machinery

This is what makes the score **stable** (a no-change re-score returns the identical number) without
ever *freezing* a verdict. It lives in three functions.

### 7a. `perReqHash(req, projection)` — [llmMatchService.ts:278](InternshipTracker/server/src/modules/resumes/llmMatchService.ts#L278)

```
sig  = `${req.key}:${req.origin}:${req.category}:${req.evidence}`
hash = sha256(`${sig}||${projection}||${env.GEMINI_JUDGE_MODEL}||${PROMPT_VERSION}`)
```

So a cached verdict is invalidated automatically if the requirement, the **model**, or the
`PROMPT_VERSION` changes. (Editing the judge prompt requires bumping `PROMPT_VERSION` by hand — the
one manual step.)

### 7b. `requirementCacheKeys(...)` — [llmMatchService.ts:296](InternshipTracker/server/src/modules/resumes/llmMatchService.ts#L296) — the clever bit

The `projection` folded into each hash is *what slice of the résumé the verdict depends on*:

```
for each group (via groupMembership):
   prior = priorByKey.get(repKey)
   if prior exists, isn't user-ledger'd, and its state maps to "met" and has a section:
        projection = `@${section}:${sections[section]}`     // ▸ MET → pin to JUST its evidence section
   else:
        projection = resumeText                             // ▸ partial/missing → whole résumé
   assign perReqHash to every member of the group
```

Why this matters:
- A **met** requirement already has full marks — no headroom — so it's pinned to its own section.
  Edit an *unrelated* section → its projection is unchanged → **cache hit → not re-graded → can't
  wobble**.
- A **partial/missing** requirement is keyed on the whole résumé → **any** edit re-grades it, so a
  genuine improvement is always caught.

### 7c. Putting it together — why a no-change re-score is free

```
same résumé + same JD + same model + same PROMPT_VERSION
   → requirementCacheKeys produces the identical hashes
   → loadVerdict hits ai_match_verdicts for every one
   → missIdx = []  → ZERO Gemini calls
   → groundVerdicts is deterministic → identical Judged[]
   → scoreFromVerdicts is pure → identical MatchAnalysis
```

The `forceRescore` flag (the manual "Re-analyse" button) bypasses the **read** (`cached = [null…]`)
so every requirement is re-judged fresh in one call — otherwise an unchanged résumé would return
byte-identical cached verdicts and the button would look broken. Fresh verdicts are still written
back, keeping the cache warm.

---

## 8. Precedence — who overrides whom

When several mechanisms disagree about a single requirement's verdict, this is the resolution order
(highest authority last, since it runs last / wins):

```
1. LLM judge            — the initial met/partial/missing guess
2. preserveMetVerdicts  — restores a prior MET whose evidence still physically exists
3. groundVerdicts       — DEMOTES any met/partial with absent or degree-only evidence   (beats 1 & 2)
4. user truth ledger    — accept → met, reject → missing  (in buildGroups/scoreFromVerdicts — beats ALL)
```

So: the model proposes, the deterministic guards discipline it, and **the human has the last word**.

---

## 9. One-glance dependency graph (functions, not files)

```
 matchAnalysisHandler ─┬─ getResume
                       ├─ getJobContextForApplication
                       ├─ getMatchLedger / saveMatchLedger ── ledgerToMap
                       └─ llmJudgeMatch ─┬─ compileRequirements ─┬─ classifyEligibility        (eligibility.ts)
                                         │                       ├─ evidenceQuoteIsSupported
                                         │                       ├─ isExperienceDuration
                                         │                       ├─ canonical                  (skillNormalize.ts)
                                         │                       ├─ deriveImportance
                                         │                       └─ coalesceDegreeAlternatives
                                         ├─ extractEligibilityChecks
                                         ├─ resumeToText
                                         ├─ requirementCacheKeys ── perReqHash / groupMembership
                                         ├─ loadVerdict / saveVerdict            (ai_match_verdicts)
                                         ├─ gradeAll ── callJudge ──┐
                                         ├─ preserveMetVerdicts     ├─ withAiRetry ── generateContentGoverned
                                         ├─ groundVerdicts          │      └─ getUsage/incrementUsage/markExhausted
                                         └─ scoreFromVerdicts ──────┘         parseAiJson · thinkingLevel
                                              └─ buildGroups ── groupMembership · weightedCoverage · bandFor

 analyzeJobContextHandler ── analyzeJobDescription ── extractJobContextWithAi ──┐
                                                          jobContextSchema.parse ├─ withAiRetry ── generateContentGoverned
                                                          backfillMissingMustHaves┘

 tailorChatHandler ── tailorChat ─┬─ groupTargetsByEvidence
                                  ├─ buildWeakSpotBlock
                                  ├─ resumeToText / jobContextToText
                                  ├─ withAiRetry ── generateContentGoverned
                                  └─ normaliseSuggestion / hasPlaceholder
```

Everything on the right edge converges on **`generateContentGoverned`** — the one door out to Gemini.

---

*See also: [jd-scoring-tailoring-architecture.md](InternshipTracker/docs/jd-scoring-tailoring-architecture.md) (concepts, DB tables, config) and
[jd-scoring-tailoring-onepager.md](InternshipTracker/docs/jd-scoring-tailoring-onepager.md) (the skim version).*
