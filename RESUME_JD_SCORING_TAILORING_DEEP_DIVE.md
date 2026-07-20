# Résumé · JD Parsing · Scoring · Tailoring — Deep Dive & Code Review

> **Who this is for.** Two readers at once.
> - 🧑‍🎓 **The non-technical reader** — every feature opens with a plain-English "What it does / How it
>   works in one breath" so you never need to read code to understand the product.
> - 🧑‍💻 **The code reviewer** — every feature then lists **every single file** that participates
>   (frontend → backend → AI → database), walks the **exact code snippets** that do the work with
>   `file:line` references, and ends with a **diagram of the whole flow** plus review notes.
>
> All file links are clickable relative paths (VS Code preview + GitHub). Deep technical jargon is
> quarantined into clearly-marked **"⚙️ Technical notes"** blocks so the main narrative stays readable.

---

## Table of contents

1. [The system, end to end — how the tech stack fits together](#1-the-system-end-to-end)
2. [The shared AI plumbing every feature rides on](#2-the-shared-ai-plumbing)
3. [Feature A — Résumé Parsing (PDF/text → structured résumé)](#3-feature-a--résumé-parsing)
4. [Feature B — JD Parsing (job description → structured requirements)](#4-feature-b--jd-parsing)
5. [Feature C — Scoring (résumé ↔ JD fit)](#5-feature-c--scoring)
6. [Feature D — AI Tailoring (chat that rewrites bullets to raise the score)](#6-feature-d--ai-tailoring)
7. [Database tables your portion touches](#7-database-tables)
8. [Code-review findings & risks](#8-code-review-findings)

---

## 1. The system, end to end

### 1.1 In one breath (non-technical)

Your portion is a loop that makes a résumé measurably better for a *specific* job:

1. **Upload a résumé** → the AI reads the PDF and turns it into clean, editable fields.
2. **Paste a job description** → the AI extracts exactly what the job asks for (skills, degree,
   eligibility rules).
3. **Score the fit** → the AI grades each requirement *met / partial / missing*, and the app turns
   those grades into an honest percentage with a breakdown you can click into.
4. **Tailor** → a chat assistant rewrites your bullets truthfully to close the gaps — and the score
   updates as you apply its suggestions.

### 1.2 The tech stack and how the layers talk

| Layer | Technology | Your portion uses it for |
|---|---|---|
| **Frontend** | React 19 + Vite + TypeScript + Tailwind | The résumé library, the editor, and the flagship 3-pane "fit analysis" workbench |
| **API client** | `fetch` wrapper ([`client/src/lib/api.ts`](client/src/lib/api.ts)) | Attaches the Supabase JWT to every request; turns error responses into a typed `ApiError` with a `code` |
| **Backend** | Node + Express (TypeScript, ESM) | Controller → service → schema modules; validates the JWT; is the **only** place that talks to Gemini |
| **AI** | Google Gemini via `@google/genai` | Résumé parse, JD parse, the scoring "judge", and the tailoring chat |
| **Database / Auth** | Supabase (Postgres + Auth) | Stores résumés & job contexts; Row-Level Security isolates every user's data; caches AI verdicts |

The golden rule from [`CLAUDE.md`](CLAUDE.md) — **AI calls never happen from the browser** — is what
shapes the whole design. The browser only ever calls *your own* Express API; the server holds the
Gemini key and funnels every model call through one governed gateway.

**The canonical request shape (every one of your features follows it):**

```
🖥️  React component
      │  user does something (upload / paste / pick / type)
      ▼
🪝  React hook or page state  ──►  🌐 lib/api.ts  (adds "Authorization: Bearer <JWT>")
      │
      ▼
🛣️  Express route  ──►  requireAuth (validates the JWT, sets req.user)
      │
      ▼
🎛️  Controller  ──►  Zod-validates the request body
      │
      ▼
⚙️  Service (business logic)
      │
      ├──► 🤖 AI service  ──►  ☁️ aiGateway  ──►  Gemini
      │
      └──► 🗄️ Supabase (service-role client, scoped by user_id + RLS)
      │
      ▼
↩️  JSON response  ──►  hook/state  ──►  component re-renders
```

### 1.3 Where each feature's code lives (the map)

```
client/src/
├── features/resumes/                 ← Résumé library, editor, PDF upload  (Feature A)
│   ├── components/CreateResumeModal.tsx
│   ├── components/ResumeDetailPage.tsx
│   ├── hooks/useResume.ts            ← parseResume() + load/save one résumé
│   └── types.ts                     ← ResumeJson shape (client copy)
├── features/applications/            ← JD paste + analyse UI  (Feature B)
│   ├── components/ApplicationJobContextTab.tsx
│   └── hooks/useJobContext.ts
└── features/resumeBuilder/           ← The flagship scoring + tailoring workbench  (C + D)
    ├── components/AIResumeBuilderPage.tsx   ← the orchestrator (3-pane page)
    ├── components/ScoreReport.tsx           ← the left "score" pane
    ├── components/ResumeSectionsPanel.tsx   ← the middle editable résumé pane
    ├── components/TailorSidebars.tsx        ← the right AI-chat / preview pane
    ├── scoringViewModel.ts                  ← turns the server MatchAnalysis into UI data
    └── types.ts                             ← client mirror of the scoring contract

server/src/
├── modules/ai/                       ← Shared Gemini plumbing + the two "parse" services
│   ├── aiGateway.ts                  ← the single choke point to Gemini
│   ├── aiRetryService.ts             ← retry + quota classification
│   ├── aiJsonService.ts              ← safe JSON parsing of model output
│   ├── thinkingLevel.ts             ← reasoning-depth resolver
│   ├── resumeParseAiService.ts       ← Feature A brain
│   └── jobContextAiService.ts        ← Feature B brain
├── modules/resumes/                  ← Résumé CRUD + the scorer + tailoring
│   ├── resumeRoutes.ts / resumeController.ts / resumeService.ts
│   ├── resumeSchema.ts / resumeTypes.ts
│   ├── matchService.ts               ← compiles JD → weighted Requirement[]  (Feature C)
│   ├── llmMatchService.ts            ← the judge + all scoring math + guards  (Feature C)
│   ├── matchLedgerService.ts         ← the "I have this" truth ledger        (Feature C)
│   └── tailorChatService.ts          ← the tailoring assistant               (Feature D)
├── modules/jobContexts/              ← JD persistence  (Feature B)
│   └── jobContextService.ts / …Controller.ts / …Types.ts / …Schema.ts
└── lib/
    ├── eligibility.ts                ← deterministic knockout (GPA/visa/…) detector
    └── skillNormalize.ts             ← canonical skill names (k8s → kubernetes)

supabase/migrations/
├── 20260601000001_create_resumes.sql
├── 20260601000003_create_job_contexts.sql
└── 20260617000002_add_verdict_cache.sql   ← the AI verdict cache
```

---

## 2. The shared AI plumbing

Before the four features, understand the four small files they **all** depend on. This is the
"survive the free tier and never crash on bad AI output" layer.

**Files:**

| File | Role |
|---|---|
| [`server/src/modules/ai/aiGateway.ts`](server/src/modules/ai/aiGateway.ts) | The one door to Gemini. Serializes + spaces calls. |
| [`server/src/modules/ai/aiRetryService.ts`](server/src/modules/ai/aiRetryService.ts) | Retries transient failures; classifies quota errors into typed codes. |
| [`server/src/modules/ai/aiJsonService.ts`](server/src/modules/ai/aiJsonService.ts) | Parses model text into JSON; validates shape without blaming the user. |
| [`server/src/modules/ai/thinkingLevel.ts`](server/src/modules/ai/thinkingLevel.ts) | Maps an env string to Gemini's reasoning-depth enum. |

### 2.1 The gateway — one door, held open just wide enough

Every model call in your entire portion goes through **one function**, `generateContentGoverned`
([`aiGateway.ts:50`](server/src/modules/ai/aiGateway.ts#L50)). Why it exists:

```ts
// aiGateway.ts:41-60
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);      // chain onto one global promise queue
  queue = run.then(() => undefined, () => undefined); // a failure never poisons later calls
  return run;
}

export async function generateContentGoverned(args) {
  return enqueue(async () => {
    const wait = env.GEMINI_MIN_SPACING_MS - (Date.now() - (lastCallAt.get(model) ?? 0));
    if (wait > 0) await sleep(wait);       // space calls to the same model
    lastCallAt.set(model, Date.now());
    return getClient().models.generateContent(args);
  });
}
```

**Plain English:** the app is on Gemini's *free tier*, where the limit is "how many requests per
minute/day", not "how many words". So the gateway makes calls line up single-file and spaces them
out, so a burst (score → then tailor → then re-score) can never fire two requests on top of each
other and trip the limit.

> **⚙️ Technical notes.** `httpOptions.retryOptions.attempts: 1`
> ([`aiGateway.ts:22`](server/src/modules/ai/aiGateway.ts#L22)) disables the SDK's *hidden* internal
> retry (default 5) so a stalled call isn't silently retried 5× before surfacing — retries are owned
> entirely by `withAiRetry`. An explicit `timeout` replaces undici's silent 300s default.

### 2.2 The retry/quota layer — turn ugly errors into honest messages

`withAiRetry` ([`aiRetryService.ts:148`](server/src/modules/ai/aiRetryService.ts#L148)) wraps every
call and sorts failures into **one closed set of typed codes**
([`aiRetryService.ts:29-36`](server/src/modules/ai/aiRetryService.ts#L29)):

- `ai_daily_quota` → today's free requests are spent → **fail fast**, tell the user to come back
  tomorrow (retrying is pointless).
- `ai_minute_quota` → per-minute burst → **wait the API-suggested delay and retry once**.
- `ai_overloaded` / `ai_timeout` / `ai_upstream` → transient → short exponential backoff
  (`[2s, 6s, 15s]`).
- `ai_bad_response` → the model answered but the shape was wrong.

This is why the scoring panel can say *"You've reached today's free AI limit"* vs *"try again in a
moment"* — the client branches on `err.code`, not on message text
([`AIResumeBuilderPage.tsx:582`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L582)).

### 2.3 Safe JSON — never blame the user for the model's mistake

`parseAiJson` ([`aiJsonService.ts:32`](server/src/modules/ai/aiJsonService.ts#L32)) strips code
fences and extracts the `{…}` if the model wrapped it in prose. `parseAiResponse`
([`aiJsonService.ts:20`](server/src/modules/ai/aiJsonService.ts#L20)) validates against a Zod schema
and throws an **`AiFormatError`** (→ HTTP 502 "the AI returned an unexpected format") instead of a raw
`ZodError` (→ HTTP 400 "bad request"). The distinction matters: a bad *model* response is not a bad
*user* request.

---

## 3. Feature A — Résumé Parsing

> **What it does (non-technical).** You upload your existing résumé PDF; a few seconds later every
> section — contact, summary, education, experience, projects, skills — is filled in as tidy,
> editable fields. Nothing is invented: it only captures what your résumé already says.

### 3.1 Every file involved

| # | File | Layer | Its job in this feature |
|---|---|---|---|
| 1 | [`CreateResumeModal.tsx`](client/src/features/resumes/components/CreateResumeModal.tsx) | 🖥️ UI | "Create résumé" modal; lets you attach a PDF to parse in the background |
| 2 | [`ResumeDetailPage.tsx`](client/src/features/resumes/components/ResumeDetailPage.tsx) | 🖥️ UI | "Upload PDF" button inside the editor that replaces the draft with parsed fields |
| 3 | [`hooks/useResume.ts`](client/src/features/resumes/hooks/useResume.ts) | 🪝 Hook | `parseResume()` — sends the file to the API |
| 4 | [`lib/api.ts`](client/src/lib/api.ts) | 🌐 API client | `apiUpload()` — multipart POST with the JWT |
| 5 | [`resumeRoutes.ts`](server/src/modules/resumes/resumeRoutes.ts) | 🛣️ Route | `/parse` route + `multer` file buffering + MIME allowlist |
| 6 | [`resumeController.ts`](server/src/modules/resumes/resumeController.ts) | 🎛️ Controller | `parseResumeHandler` — validates there's a file or text, calls the AI service |
| 7 | [`resumeParseAiService.ts`](server/src/modules/ai/resumeParseAiService.ts) | 🤖 AI | **The brain** — prompts Gemini, normalizes, validates |
| 8 | [`resumeSchema.ts`](server/src/modules/resumes/resumeSchema.ts) | 🧩 Schema | `resumeJsonSchema` — the final shape guarantee |
| 9 | [`resumeTypes.ts`](server/src/modules/resumes/resumeTypes.ts) | 🧩 Types | `ResumeJson`, `ResumeBullet`, … the canonical résumé shape |
| 10 | [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) · [`aiRetryService.ts`](server/src/modules/ai/aiRetryService.ts) · [`aiJsonService.ts`](server/src/modules/ai/aiJsonService.ts) | ☁️ Plumbing | Governed call + retry + JSON parse |
| — | [`create_resumes.sql`](supabase/migrations/20260601000001_create_resumes.sql) | 🗄️ DB | Where the résumé is stored *after* the user reviews & saves (parsing itself is **stateless**) |

### 3.2 How it's built — the walk-through

**Step 1 — Upload, without blocking the UI.** In
[`CreateResumeModal.tsx`](client/src/features/resumes/components/CreateResumeModal.tsx), the file is
just held in state; the modal creates the résumé immediately and hands the file back to the caller to
parse **in the background** — so the modal never freezes on a slow AI call
([`CreateResumeModal.tsx:31-40`](client/src/features/resumes/components/CreateResumeModal.tsx#L31)).
The alternative entry point, the editor's "Upload PDF" button
([`ResumeDetailPage.tsx:43-56`](client/src/features/resumes/components/ResumeDetailPage.tsx#L43)),
parses and drops the result straight into the editable draft.

**Step 2 — The hook sends the raw file.**

```ts
// useResume.ts:8-14
export async function parseResume(files: File[], accessToken: string): Promise<ResumeJson> {
  const data = await apiUpload<{ resumeJson: ResumeJson }>('/api/resumes/parse', { files, accessToken })
  return data.resumeJson
}
```

**Step 3 — The route buffers the file and guards the type.** `multer.memoryStorage()` keeps the PDF
in memory (never written to disk), capped at 10 MB, and only `application/pdf` / `text/plain` pass the
filter ([`resumeRoutes.ts:33-46`](server/src/modules/resumes/resumeRoutes.ts#L33)). Note the ordering
comment: `/parse` is declared **before** `/:id` so it isn't captured as an id.

**Step 4 — The AI service is where the intelligence lives.** `parseResumeWithAi`
([`resumeParseAiService.ts:150`](server/src/modules/ai/resumeParseAiService.ts#L150)) does three
things:

- **Sends the PDF *natively* to Gemini** (as base64 inline data), so the model reads the actual
  document layout rather than pre-extracted text
  ([`resumeParseAiService.ts:156-159`](server/src/modules/ai/resumeParseAiService.ts#L156)):
  ```ts
  if (input.buffer && input.mimeType === "application/pdf") {
    contents.push({ inlineData: { mimeType: "application/pdf", data: input.buffer.toString("base64") } });
  }
  ```
- **A strict "capture everything, invent nothing" system prompt**
  ([`resumeParseAiService.ts:119-130`](server/src/modules/ai/resumeParseAiService.ts#L119)): "Use
  ONLY information present… Capture EVERY bullet… copy tools verbatim into `technologies`… numbers
  into `metrics`… never reformat dates." The prompt runs at **`temperature: 0`** (deterministic) with
  a tunable thinking level (default `LOW`).
- **Defensive normalization** before validation. Because model output is untrusted, tiny helpers
  (`str`, `optStr`, `strArray` at
  [`resumeParseAiService.ts:16-28`](server/src/modules/ai/resumeParseAiService.ts#L16)) coerce every
  field, `normalizeResumeJson`
  ([`resumeParseAiService.ts:90`](server/src/modules/ai/resumeParseAiService.ts#L90)) assigns fresh
  UUIDs and defaults `isIncluded: true`, and finally `parseAiResponse(resumeJsonSchema, …)` is the
  last gate ([`resumeParseAiService.ts:116`](server/src/modules/ai/resumeParseAiService.ts#L116)).

**Step 5 — Stateless return.** The handler returns `{ resumeJson }` and writes **nothing** to the DB
([`resumeController.ts:112-117`](server/src/modules/resumes/resumeController.ts#L112)). The user
reviews the parsed fields, *then* an explicit save persists them to the `resumes` table. This is a
deliberate "human in the loop before persistence" design.

### 3.3 The flow, start to finish

```text
🖥️  User uploads a PDF
     CreateResumeModal / ResumeDetailPage
  │
  ▼
🪝  parseResume()
     useResume.ts
  │
  ▼
🌐  apiUpload → POST /api/resumes/parse   (+JWT)
     lib/api.ts
  │
  ▼
🛣️  requireAuth + multer buffers the file
     resumeRoutes.ts  (/parse)
  │
  ▼
🎛️  parseResumeHandler
     resumeController.ts
  │
  ▼
🤖  parseResumeWithAi
     resumeParseAiService.ts
  │
  ▼
☁️  generateContentGoverned → Gemini
     PDF sent natively · temperature 0
  │
  ▼
🧩  parseAiJson → normalizeResumeJson
     fresh UUIDs · isIncluded = true
  │
  ▼
🧩  parseAiResponse(resumeJsonSchema)
     final shape gate
  │
  ▼
↩️  { resumeJson } — NOT saved yet
  │
  ▼
🖥️  User reviews the fields in the editor
  │
  ▼
🪝  Save → POST / PATCH /api/resumes
     → 🗄️ resumes table
```

---

## 4. Feature B — JD Parsing

> **What it does (non-technical).** You paste a job description; the AI reads the whole posting and
> pulls out a clean checklist: the **required** skills, the **nice-to-have** skills, the degree, and
> the **eligibility rules** (GPA, visa, citizenship, time commitment). This checklist is what the
> scorer later grades your résumé against — so getting it complete and accurate is critical.

### 4.1 Every file involved

| # | File | Layer | Its job |
|---|---|---|---|
| 1 | [`ApplicationJobContextTab.tsx`](client/src/features/applications/components/ApplicationJobContextTab.tsx) | 🖥️ UI | Paste box + "Analyze job" button; renders the extracted skills/warnings |
| 2 | `JobDescriptionFields.tsx` | 🖥️ UI | The URL + description text inputs (child of the tab) |
| 3 | [`useJobContext.ts`](client/src/features/applications/hooks/useJobContext.ts) | 🪝 Hook | `analyzeJob()` + loads the saved context |
| 4 | `jobContextRoutes.ts` | 🛣️ Route | `POST /api/job-contexts/:applicationId` |
| 5 | [`jobContextController.ts`](server/src/modules/jobContexts/jobContextController.ts) | 🎛️ Controller | Validates body, calls the service |
| 6 | [`jobContextService.ts`](server/src/modules/jobContexts/jobContextService.ts) | ⚙️ Service | Ownership check → AI extract → upsert to DB |
| 7 | [`jobContextAiService.ts`](server/src/modules/ai/jobContextAiService.ts) | 🤖 AI | **The brain** — the 6-step extraction prompt + two safety guards |
| 8 | [`jobContextSchema.ts`](server/src/modules/jobContexts/jobContextSchema.ts) | 🧩 Schema | Validates the model's JSON |
| 9 | [`jobContextTypes.ts`](server/src/modules/jobContexts/jobContextTypes.ts) | 🧩 Types | `JobContext`, `AtomicRequirement`, `JobSignal` |
| 10 | [`skillNormalize.ts`](server/src/lib/skillNormalize.ts) | 🧩 Util | Canonical skill names, so the guards can de-dupe reliably |
| — | [`create_job_contexts.sql`](supabase/migrations/20260601000003_create_job_contexts.sql) | 🗄️ DB | `job_contexts` — one row per application, `status='ready'` when done |

### 4.2 How it's built — the walk-through

**Step 1 — Paste & analyse.** The tab requires ≥ 50 characters before the button enables
([`ApplicationJobContextTab.tsx:77`](client/src/features/applications/components/ApplicationJobContextTab.tsx#L77)),
then calls `analyzeJob` with the URL and pasted text.

**Step 2 — Ownership then extraction.** The service first confirms the application belongs to the
user, then calls the AI, then upserts the result with `status: "ready"`
([`jobContextService.ts:37-59`](server/src/modules/jobContexts/jobContextService.ts#L37)). The
`unique (application_id)` constraint means re-analysing overwrites cleanly.

**Step 3 — The 6-step extraction prompt (the heart).** `extractJobContextWithAi`
([`jobContextAiService.ts:104`](server/src/modules/ai/jobContextAiService.ts#L104)) asks Gemini to
work through numbered steps before emitting JSON
([`jobContextAiService.ts:130-140`](server/src/modules/ai/jobContextAiService.ts#L130)):

1. Find the MINIMUM/REQUIRED section — everything there is a **must-have**.
2. Split compounds into **atomic** items ("data structures, algorithms, and OOP" → *three*
   requirements).
3. Collapse **interchangeable alternatives** into a shared `alternativeGroup` ("React or Angular or
   Vue").
4. Treat **degrees as alternatives** (a person has only one degree — never charge them for missing
   the other listed fields).
5. Tag **eligibility rules** (`isEligibility: true`) — visa, GPA, enrollment, time commitment.
6. Classify tier / importance / category and derive the summary + analytics labels.

Each requirement carries a **verbatim `evidenceQuote`** copied character-for-character from the JD —
this is the anchor the downstream hallucination guard uses.

**Step 4 — Two safety guards fix the model's mistakes.** The extractor is powerful but occasionally
drops an item. Rather than trust it, two deterministic guards run after parsing:

- **`backfillMissingMustHaves`**
  ([`jobContextAiService.ts:24`](server/src/modules/ai/jobContextAiService.ts#L24)) — treats the
  visible skill chips (`requiredSkills`/`preferredSkills`) as the source of truth and re-inserts any
  that silently fell out of the scored "atomic" list. This closes the nastiest bug class: a skill
  showing in the JD tab but *never being scored*.
- **`deriveSignalListsFromRequirements`**
  ([`jobContextAiService.ts:86`](server/src/modules/ai/jobContextAiService.ts#L86)) — after
  backfilling, it **rebuilds** the chip lists *from* the atomic list, so what the user sees is
  provably the same data the scorer reads (not a second opinion that can drift).

**Step 5 — Model fallback for resilience.** If the dedicated parse model is having a Google-side
outage (not a quota error), the same request is retried once on the general model before surfacing an
error ([`jobContextAiService.ts:252-265`](server/src/modules/ai/jobContextAiService.ts#L252)). Quota
errors are *not* masked this way — they're an honest state the user should see.

### 4.3 The flow, start to finish

```text
🖥️  Paste JD + click Analyze
     ApplicationJobContextTab
  │
  ▼
🪝  analyzeJob()
     useJobContext.ts
  │
  ▼
🌐  POST /api/job-contexts/:appId   (+JWT)
  │
  ▼
🛣️  requireAuth
     jobContextRoutes.ts
  │
  ▼
🎛️  analyzeJobContextHandler
     jobContextController.ts
  │
  ▼
⚙️  analyzeJobDescription  (ownership check)
     jobContextService.ts
  │
  ▼
🤖  extractJobContextWithAi
     6-step prompt · temperature 0
  │
  ▼
    Did the parse model succeed?
  ├─ quota error    → ↩️ honest "limit reached" (stop)
  ├─ transient fail → ☁️ retry once on general model
  └─ success        → continue
  │
  ▼
🧩  parseAiResponse(jobContextSchema)
  │
  ▼
🧩  backfillMissingMustHaves
     re-add any dropped skills
  │
  ▼
🧩  deriveSignalListsFromRequirements
     chips shown == data scored
  │
  ▼
🗄️  upsert job_contexts · status = ready
  │
  ▼
🖥️  Tab renders skills + eligibility + warnings
```

> **⚙️ Technical notes.** The `JobContext.requirements` (atomic list) is optional — old records
> without it fall back to signal-list scoring in `compileRequirements`. Categories are assigned by a
> stop-at-first-match rubric (named tool → `technical`; broad area → `domain`; trait → `soft_skill`;
> role duty → `responsibility`), and a "specialization" exception keeps "operating systems,
> particularly Linux" as **one** requirement rather than splitting it.

---

## 5. Feature C — Scoring

This is the crown jewel. It's also the most defensively-engineered code in the repo, because an LLM
is inherently noisy and a *score that jumps around when you didn't change anything* destroys trust.
Almost every function here exists to make the score **stable, honest, and explainable**.

> **What it does (non-technical).** Pick a résumé and a target job. The app grades every requirement
> the job asks for as **met / partial / missing**, then turns those grades into a percentage with a
> clickable breakdown (technical skills, experience, education…). It lists your missing must-haves and
> your "partial" near-misses. Crucially: the score only moves when the text *relevant to a
> requirement* actually changes — editing an unrelated bullet won't make an unrelated score wobble.

### 5.1 Every file involved

| # | File | Layer | Its job |
|---|---|---|---|
| 1 | [`AIResumeBuilderPage.tsx`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | 🖥️ Orchestrator | The 3-pane page; owns the draft, triggers re-scores, carries prior verdicts |
| 2 | [`ScoreReport.tsx`](client/src/features/resumeBuilder/components/ScoreReport.tsx) | 🖥️ UI | The left pane: headline %, breakdown, gaps, eligibility, "I have this" buttons |
| 3 | [`ResumeSectionsPanel.tsx`](client/src/features/resumeBuilder/components/ResumeSectionsPanel.tsx) | 🖥️ UI | The middle editable résumé, highlighted by which requirement is selected |
| 4 | [`scoringViewModel.ts`](client/src/features/resumeBuilder/scoringViewModel.ts) | 🧩 View-model | Turns the server `MatchAnalysis` into UI-friendly rows, buckets, and totals |
| 5 | [`resumeBuilder/types.ts`](client/src/features/resumeBuilder/types.ts) | 🧩 Types | The client mirror of the scoring contract |
| 6 | [`resumeRoutes.ts`](server/src/modules/resumes/resumeRoutes.ts) | 🛣️ Route | `POST /:id/match-analysis` |
| 7 | [`resumeController.ts`](server/src/modules/resumes/resumeController.ts) | 🎛️ Controller | `matchAnalysisHandler` — validates body, loads résumé + job context, calls the scorer |
| 8 | [`matchService.ts`](server/src/modules/resumes/matchService.ts) | ⚙️ Compile | `compileRequirements` — JD → weighted, de-duped `Requirement[]`; eligibility routing; hallucination guard |
| 9 | [`llmMatchService.ts`](server/src/modules/resumes/llmMatchService.ts) | ⚙️🤖 Scorer | The judge call + the cache + all the guards + the 100-mark scoring math |
| 10 | [`matchLedgerService.ts`](server/src/modules/resumes/matchLedgerService.ts) | 🧩 Ledger | Converts the "I have this / not mine" decisions into the map the scorer honours |
| 11 | [`eligibility.ts`](server/src/lib/eligibility.ts) | 🧩 Util | Deterministic detector for knockouts (GPA/visa/enrollment/on-site…) |
| 12 | [`skillNormalize.ts`](server/src/lib/skillNormalize.ts) | 🧩 Util | Canonical keys so requirements de-dupe (k8s = kubernetes) |
| — | [`add_verdict_cache.sql`](supabase/migrations/20260617000002_add_verdict_cache.sql) | 🗄️ DB | `ai_match_verdicts` — the per-requirement verdict cache (hash → verdict) |
| — | [`create_resumes.sql`](supabase/migrations/20260601000001_create_resumes.sql) · [`create_job_contexts.sql`](supabase/migrations/20260601000003_create_job_contexts.sql) | 🗄️ DB | The inputs |

### 5.2 The pipeline in `llmJudgeMatch`

The whole score is one function, `llmJudgeMatch`
([`llmMatchService.ts:787`](server/src/modules/resumes/llmMatchService.ts#L787)). Read it as an
assembly line:

```
compileRequirements(JD)                          ← matchService.ts: JD → weighted Requirement[]
        │  (+ extractEligibilityChecks: pull knockouts OUT of the score)
        ▼
requirementCacheKeys → loadVerdict (cache read)  ← only re-grade what changed
        │
        ▼
callJudge(...)  ← ONE Gemini call grades every cache-miss met/partial/missing
        │
        ▼
preserveMetVerdicts   ← don't let a helpful edit noisily lower an untouched match
preserveGapVerdicts   ← don't let re-roll noise raise a gap on pre-existing text
groundVerdicts        ← a "met" whose evidence isn't really in the résumé → demote
capDurationBoundedVerdicts ← "1 year of Python" can show the skill but not the year → cap at partial
        │
        ▼
scoreFromVerdicts     ← alternative groups collapse → apportion 100 marks → band → rows
```

### 5.3 Stage 1 — Compile the JD into scorable requirements

`compileRequirements` ([`matchService.ts:241`](server/src/modules/resumes/matchService.ts#L241))
converts the parsed `JobContext` into `Requirement[]`, and this is where the **weighting model**
lives. Each requirement's weight is a product of three real hiring signals
([`matchService.ts:96-117`](server/src/modules/resumes/matchService.ts#L96)):

```
weight = LIST_BASE[tier]        (required 1.0 · technical 0.6 · preferred 0.25)
       × IMPORTANCE_MUL[imp]    (high 1.0 · medium 0.8 · low 0.6)
       × CATEGORY_MUL[category] (hard skill 1.0 … soft_skill 0.3)
```

Three things happen here that are worth flagging for review:

- **Eligibility is pulled out of the score.** `classifyRequirementEligibility`
  ([`matchService.ts:219`](server/src/modules/resumes/matchService.ts#L219)) routes knockouts (visa,
  GPA, enrollment, on-site) to a **self-confirm checklist** instead of scoring them. Rationale, in
  the code comment: scoring "work authorization" as a must-have the résumé "lacks" *deflated genuinely
  strong candidates* (measured: capped at 74). It's a two-signal decision — the parser's semantic
  `isEligibility` tag **primary**, the regex families in
  [`eligibility.ts`](server/src/lib/eligibility.ts) as a deterministic backstop — with the AI tag's
  blast radius deliberately bounded (a skill or a degree is *never* routable to the checklist).
- **The hallucination guard.** `evidenceQuoteIsSupported`
  ([`matchService.ts:179`](server/src/modules/resumes/matchService.ts#L179)) drops any requirement
  whose `evidenceQuote` isn't actually in the JD text — but it compares on a *loosened* form
  (lowercase, unified quotes/dashes, collapsed whitespace) because a verbatim model quote rarely
  matches byte-for-byte ([`matchService.ts:167`](server/src/modules/resumes/matchService.ts#L167)).
- **Degrees are coalesced.** `coalesceDegreeAlternatives`
  ([`matchService.ts:235`](server/src/modules/resumes/matchService.ts#L235)) forces every
  qualification requirement into one group so "CS *or* SE *or* IS" counts as **one** requirement met
  once — fixing the reported "Education 34/34 from 5×+7" over-counting bug.

### 5.4 Stage 2 — Grade with ONE judge call, cached per requirement

**The judge.** `callJudge`
([`llmMatchService.ts:182`](server/src/modules/resumes/llmMatchService.ts#L182)) sends the whole
résumé and every requirement in **one** Gemini request (free-tier friendly) and asks for one verdict
per requirement. The prompt
([`llmMatchService.ts:197-280`](server/src/modules/resumes/llmMatchService.ts#L197)) is long on
purpose — it encodes the grading rubric: synonyms count (Git = version control), a superset satisfies
a subset (a Master's satisfies "Bachelor's"), a **named mechanism** earns *met* while **adjacent
work** earns *partial*, and — the single most emphasised rule — **a degree never proves a specific
skill**. It runs at `temperature: 0` with a private "thinking" budget and a self-check step.

**The repair-don't-reject parsing.** Models drift ("Met" vs "met", `"index":"3"`). Instead of failing
the whole batch, `coerceJudgeRows`
([`llmMatchService.ts:149`](server/src/modules/resumes/llmMatchService.ts#L149)) and
`normaliseVerdict`/`normaliseSection` repair each row independently. Only a *truncated* response that
left more than half the requirements ungraded is retried
([`llmMatchService.ts:311`](server/src/modules/resumes/llmMatchService.ts#L311)) — because at
temperature 0 a retry of a field-drift would just reproduce it.

**The cache is the stability engine.** Each requirement's verdict is stored in `ai_match_verdicts`
keyed by a hash of *(requirement + the relevant slice of the résumé + model + prompt version)*
([`llmMatchService.ts:334`](server/src/modules/resumes/llmMatchService.ts#L334)). The clever part is
`requirementCacheKeys` ([`llmMatchService.ts:369`](server/src/modules/resumes/llmMatchService.ts#L369)):

- A **met** verdict is already full credit, so its key is pinned to **just its evidence section** —
  editing an unrelated section leaves the key unchanged → cache hit → it's never needlessly re-graded.
- A **partial/missing** verdict is keyed on the **whole résumé** → any edit re-grades it, so a genuine
  improvement is always caught.

**Net effect (the headline design goal):** a no-change re-score reproduces identical keys → all cache
hits → **zero** Gemini calls → a byte-identical result. The score is stable *by determinism, not by
freezing*.

### 5.5 Stage 3 — The noise guards (why the score doesn't wobble)

Because the judge isn't perfectly reproducible, four read-time guards run on every score
([`llmMatchService.ts:850-907`](server/src/modules/resumes/llmMatchService.ts#L850)):

| Guard | File:line | What it prevents |
|---|---|---|
| `preserveMetVerdicts` | [`:688`](server/src/modules/resumes/llmMatchService.ts#L688) | A helpful edit re-rolling an **untouched** match down to "partial". Restores the prior "met" **only if** its cited snippet is still physically in the résumé. |
| `preserveGapVerdicts` | [`:751`](server/src/modules/resumes/llmMatchService.ts#L751) | A gap flipping **up** on evidence that *already existed* (pure re-roll noise). An upgrade must cite text the previous résumé didn't contain. |
| `groundVerdicts` | [`:648`](server/src/modules/resumes/llmMatchService.ts#L648) | A "met" whose evidence isn't really in the résumé, or a specific skill "proven" only by the **degree line** → demote to missing. |
| `capDurationBoundedVerdicts` | [`:727`](server/src/modules/resumes/llmMatchService.ts#L727) | "1 year of hands-on Python" scoring full — the skill is shown but a résumé can't verify the *duration*, so it's capped at partial. |

All four are **not freezes**: remove or change the cited line and the requirement re-grades honestly.
The manual **"Re-analyse"** button (`forceRescore`) bypasses the cache entirely for a fully
independent re-grade ([`llmMatchService.ts:830`](server/src/modules/resumes/llmMatchService.ts#L830)).

### 5.6 Stage 4 — Turn verdicts into a reconciling score

`scoreFromVerdicts` ([`llmMatchService.ts:919`](server/src/modules/resumes/llmMatchService.ts#L919))
is pure math (no network), so it's unit-testable:

1. **Collapse alternative groups** — `buildGroups`
   ([`llmMatchService.ts:524`](server/src/modules/resumes/llmMatchService.ts#L524)) merges "X or Y or
   Z" into one displayed requirement, and here the **user ledger is the final authority**: an
   "accepted" anywhere in the group forces `met`; a "rejected" forces `missing`, overriding the LLM
   ([`llmMatchService.ts:539-547`](server/src/modules/resumes/llmMatchService.ts#L539)).
2. **The exam-style 100-mark scheme.** `apportionMarks`
   ([`llmMatchService.ts:453`](server/src/modules/resumes/llmMatchService.ts#L453)) hands out exactly
   100 whole marks across requirements by weight using **largest-remainder (Hamilton) apportionment**,
   with a floor of 1 mark each so no real requirement is worth zero. Then earned = `mark × credit`
   (`met 1.0 · partial 0.5 · missing 0`), and the headline is the rounded sum. This is what lets the
   breakdown *literally add up* — rows → category subtotal → 100 all reconcile, because it's one
   canonical integer per requirement instead of independently-rounded fractions.
3. **Banding with a soft knockout.** `bandFor`
   ([`llmMatchService.ts:475`](server/src/modules/resumes/llmMatchService.ts#L475)): 75+/50/25 →
   strong/moderate/emerging/low, but a missing high-importance must-have caps a would-be "strong" at
   "moderate" — honest, without nuking the number to zero.

### 5.7 Stage 5 — The client view-model and the re-score orchestration

`buildScoringViewModel`
([`scoringViewModel.ts:285`](client/src/features/resumeBuilder/scoringViewModel.ts#L285)) turns the
`MatchAnalysis` into what the UI draws: the headline, the missing must-haves, weak matches, and a
**mutually-exclusive breakdown** into buckets (technical / experience / education / soft / other) that
sums back to the headline ([`scoringViewModel.ts:340-359`](client/src/features/resumeBuilder/scoringViewModel.ts#L340)).
It also decides which résumé section each gap points at (`sectionFor` →
[`scoringViewModel.ts:118`](client/src/features/resumeBuilder/scoringViewModel.ts#L118)).

The orchestration in
[`AIResumeBuilderPage.tsx`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) is
where the stability contract is *driven from the client*:

- It keeps a **live draft** (`draft`) separate from the saved résumé, scores the draft so unsaved
  edits are reflected without persisting
  ([`AIResumeBuilderPage.tsx:206-208`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L206)).
- On every post-edit re-score it sends back **`priorVerdicts`** (each with the exact evidence snippet
  it cited) and **`previousResumeJson`** — the two inputs the server's guards need
  ([`toPriorVerdicts` :55](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L55)).
- Re-scores are **debounced** (1.2s after applying suggestions, 2.5s after typing) and coalesced into
  a single trailing call ([`scheduleRescore` :250](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L250)),
  and a **sequence guard** (`reqSeq`) discards responses from superseded calls
  ([`:223`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L223)) — so idle
  edits cost no Gemini quota and a slow response can't overwrite a newer one.

### 5.8 The full scoring flow

```text
🖥️  Pick a résumé + a target job
     AIResumeBuilderPage → runAnalysis
  │
  ▼
🌐  POST /api/resumes/:id/match-analysis
     body: resumeJson · priorVerdicts ·
           previousResumeJson · userLedger ·
           forceRescore
  │
  ▼
🎛️  matchAnalysisHandler
     load résumé + job context (must be ready)
  │
  ▼
⚙️  llmJudgeMatch
  │
  ▼
🧩  compileRequirements
     weights · drop eligibility ·
     hallucination guard · coalesce degrees
  │
  ▼
🗄️  requirementCacheKeys → loadVerdict
     (ai_match_verdicts)
  │
  ├─ HIT  → reuse stored verdict (no AI call)
  │
  └─ MISS → ☁️ callJudge → Gemini
             ONE call · temp 0 ·
             met / partial / missing + evidence
             → 🗄️ saveVerdict + mirror-write
  │
  ▼
🧩  Guards (in order):
     preserveMet → preserveGap →
     ground → durationCap
  │
  ▼
⚙️  scoreFromVerdicts
     collapse alt groups · ledger override ·
     apportion 100 marks · assign band
  │
  ▼
↩️  { analysis: MatchAnalysis }
  │
  ▼
🧩  buildScoringViewModel
     breakdown buckets · section routing
  │
  ▼
🖥️  ScoreReport renders %, breakdown,
     gaps, eligibility panel
  │
  └─ user edits résumé / applies a suggestion
       │
       ▼
     🪝 scheduleRescore (debounced)
        carries priorVerdicts + previousResume
       │
       └──────► back up to POST match-analysis
```

> **⚙️ Technical notes — the truth ledger.** The "I have this / not mine" overrides are
> **session-only by design** ([`matchLedgerService.ts`](server/src/modules/resumes/matchLedgerService.ts),
> [`resumeController.ts:181-186`](server/src/modules/resumes/resumeController.ts#L181)). The client
> holds them and resends the full set each re-score; nothing is persisted, so a fresh page load shows
> the honest résumé-based verdicts again. The persistence table was intentionally added and then
> dropped once this design settled.

---

## 6. Feature D — AI Tailoring

> **What it does (non-technical).** For a weak section, a chat assistant proposes truthful rewrites of
> your bullets that will raise the score. Its defining trait is **honesty**: it will not invent a tool
> you didn't use. If lifting a gap needs a fact it doesn't have ("which database did you use?"), it
> **asks** instead of guessing. You apply a suggestion with one click; it edits your live draft and
> the score re-runs.

### 6.1 Every file involved

| # | File | Layer | Its job |
|---|---|---|---|
| 1 | [`TailorSidebars.tsx`](client/src/features/resumeBuilder/components/TailorSidebars.tsx) | 🖥️ UI | The right-hand chat panel + "Apply" buttons + live preview |
| 2 | [`AIResumeBuilderPage.tsx`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | 🪝 Orchestrator | `onChatSend`, `onApplySuggestion`, `applySuggestionToResume` (writes into the draft) |
| 3 | [`resumeController.ts`](server/src/modules/resumes/resumeController.ts) | 🎛️ Controller | `tailorChatHandler` — validates the chat + target requirements |
| 4 | [`tailorChatService.ts`](server/src/modules/resumes/tailorChatService.ts) | 🤖 AI | **The brain** — the honesty-enforcing tailoring engine |
| 5 | [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) · [`aiRetryService.ts`](server/src/modules/ai/aiRetryService.ts) · [`aiJsonService.ts`](server/src/modules/ai/aiJsonService.ts) | ☁️ Plumbing | Governed call + retry + parse |
| — | [`create_resumes.sql`](supabase/migrations/20260601000001_create_resumes.sql) | 🗄️ DB | Where the tailored draft lands **only when the user clicks "Save to résumé"** |

### 6.2 How it's built — the honesty machine

`tailorChat` ([`tailorChatService.ts:264`](server/src/modules/resumes/tailorChatService.ts#L264))
takes the résumé, the job context, the section, the conversation, and the **specific weak
requirements** the user is fixing (threaded through from the score report), and produces a friendly
reply plus 0–4 ready-to-paste suggestions. Four pieces of engineering make it trustworthy:

- **Group weak spots by the bullet they come from.** `groupTargetsByEvidence`
  ([`tailorChatService.ts:68`](server/src/modules/resumes/tailorChatService.ts#L68)) clusters targets
  that cite the same résumé line, so the model reasons **per bullet, not per skill** — one rewrite of
  a line can satisfy several co-located gaps via "cross-credit", instead of the skill being smeared
  across unrelated bullets. `buildWeakSpotBlock`
  ([`tailorChatService.ts:97`](server/src/modules/resumes/tailorChatService.ts#L97)) renders this into
  the prompt with the full credit rubric.
- **ASK-OR-SUGGEST, never both.** The prompt forces the model to set `awaitingAnswer: true` and return
  **no** suggestions on any turn where it asks a question — and the server *enforces* it, dropping any
  stray suggestion regardless of what the model did
  ([`tailorChatService.ts:350-356`](server/src/modules/resumes/tailorChatService.ts#L350)). This
  kills the "invented PyTest while asking which test framework you used" failure.
- **Drop fill-in-the-blank templates.** `hasPlaceholder`
  ([`tailorChatService.ts:213`](server/src/modules/resumes/tailorChatService.ts#L213)) deterministically
  removes any suggestion containing `[Database Name]` / `{{X}}` — a placeholder means the model is
  still missing a fact, so it must ask, not hand you a template.
- **Re-question a silently-dropped gap.** `appendDroppedWeakSpotQuestions`
  ([`tailorChatService.ts:233`](server/src/modules/resumes/tailorChatService.ts#L233)) verifies every
  target was either lifted or asked about; anything the model dropped gets a self-labelling question
  appended, so a co-located sibling can never vanish.

The one relaxation, stated explicitly in the rules
([`tailorChatService.ts:309-315`](server/src/modules/resumes/tailorChatService.ts#L309)): **the
candidate is the authority on their own history.** If the user says "I used Redis", that's ground
truth and the model may weave it in — it just can't *invent* it on its own initiative.

### 6.3 Applying a suggestion into the live draft

When the user clicks "Apply", `applySuggestionToResume`
([`AIResumeBuilderPage.tsx:618`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L618))
writes it into the draft, with different mechanics per section:

- **Summary** → replaces the whole paragraph (the suggestion is a finished rewrite).
- **Skills** → merges the comma-split items, de-duplicating.
- **Entry sections** → if `replaces` matches an existing bullet, it **rewrites that bullet in place**
  (so the tailored phrasing reads naturally in-sentence); otherwise it appends one new bullet,
  skipping near-duplicates.

Then `scheduleRescore()` fires the debounced re-score from Feature C — so the tailoring loop and the
scoring loop are the same loop. Nothing persists until "Save to résumé"
([`persistDraft` :177](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx#L177)).

### 6.4 The tailoring flow

```text
🖥️  User chats within a section
     TailorSidebars
  │
  ▼
🪝  onChatSend
     + targetRequirements (from score report)
  │
  ▼
🌐  POST /api/resumes/:id/tailor-chat
  │
  ▼
🎛️  tailorChatHandler
     load résumé + job context
  │
  ▼
🤖  tailorChat
  │
  ▼
🧩  groupTargetsByEvidence → buildWeakSpotBlock
     reason per BULLET, not per skill
  │
  ▼
☁️  Gemini  (temperature 0.3)
  │
  ▼
    Does the reply ask a question?
  ├─ yes → 🧩 force suggestions = []
  │         (ASK-OR-SUGGEST, never both)
  └─ no  → 🧩 drop placeholder templates
  │
  ▼
🧩  appendDroppedWeakSpotQuestions
     re-ask any silently dropped gap
  │
  ▼
↩️  { reply, suggestions }
  │
  ▼
🖥️  User clicks Apply on a suggestion
  │
  ▼
🪝  applySuggestionToResume(draft)
     rewrite-in-place / merge / append
  │
  ▼
🪝  scheduleRescore → Feature C re-scores draft
  │
  ▼
🖥️  Save to résumé → PATCH /api/resumes/:id
     → 🗄️ resumes
```

---

## 7. Database tables

| Table | Migration | Used by | Shape & notes |
|---|---|---|---|
| `resumes` | [`create_resumes.sql`](supabase/migrations/20260601000001_create_resumes.sql) | A, C, D | `resume_json jsonb`; RLS scoped to `auth.uid()`; `set_updated_at` trigger |
| `job_contexts` | [`create_job_contexts.sql`](supabase/migrations/20260601000003_create_job_contexts.sql) | B, C | One row per application (`unique(application_id)`); `context_json jsonb`; `status ∈ pending/ready/failed` |
| `ai_match_verdicts` | [`add_verdict_cache.sql`](supabase/migrations/20260617000002_add_verdict_cache.sql) | C | `hash text primary key → verdict jsonb`; a **shared** cache (no PII, no user column) — any authenticated user may read/insert |

> **⚙️ Technical note on the shared cache.** `ai_match_verdicts` deliberately stores no `user_id`: a
> row is just *(requirement + evidence-snippet slice) → verdict*, which contains no personal data on
> its own, and the hash already folds in the résumé slice, so two users only ever share a row if their
> relevant text is byte-identical. RLS allows any authenticated user to read/write
> ([`add_verdict_cache.sql:13-28`](supabase/migrations/20260617000002_add_verdict_cache.sql#L13)).

---

## 8. Code-review findings

The engineering here is genuinely strong — the determinism guards, the exam-style apportionment, and
the eligibility routing are well-reasoned and heavily commented. A few things worth a look:

### Correctness / robustness

1. **`ledgerToMap` uses `req.user.id` ownership but the ledger is unbounded in size.** The re-score
   body carries `priorVerdicts` (≤ all requirements), `userLedger`, `resumeJson`, **and**
   `previousResumeJson` on every debounced call. For a large résumé this is a sizeable payload sent
   every 1.2–2.5s during active tailoring. Consider diffing or a max-size guard on
   `matchAnalysisSchema` ([`resumeController.ts:128-154`](server/src/modules/resumes/resumeController.ts#L128)).

2. **Shared verdict cache has no eviction / TTL.** `ai_match_verdicts` grows unbounded (`created_at`
   is stored but never read). A periodic cleanup of rows older than N days would keep it healthy;
   right now nothing ever deletes.

3. **`extractEligibilityChecks` and `compileRequirements` both re-run `classifyRequirementEligibility`**
   over the same requirements ([`matchService.ts:258`](server/src/modules/resumes/matchService.ts#L258)
   and [`:351`](server/src/modules/resumes/matchService.ts#L351)). Correct, but the JD is classified
   twice per score. Minor; could be memoized if profiling ever flags it.

4. **`resumeToText` truncates at 6000 chars** ([`llmMatchService.ts:108`](server/src/modules/resumes/llmMatchService.ts#L108))
   and the tailor at 5000 ([`tailorChatService.ts:16`](server/src/modules/resumes/tailorChatService.ts#L16)).
   A very long résumé is silently clipped, so late sections (often skills) can fall out of scoring
   with no user-visible warning. Consider surfacing a "résumé truncated for analysis" notice like the
   `ungradedCount` one.

### Consistency

5. **Two `resumeToText` implementations exist** — one in
   [`llmMatchService.ts:105`](server/src/modules/resumes/llmMatchService.ts#L105) (section-blocked, for
   the judge) and one in [`tailorChatService.ts:144`](server/src/modules/resumes/tailorChatService.ts#L144)
   (flat, for the tailor). They serialize the résumé slightly differently. That's intentional (the
   judge needs per-section keys) but worth a comment cross-linking them so a future edit keeps the
   "what the AI sees" consistent between scoring and tailoring.

6. **`resumeTypes.ts` is a hand-maintained mirror** of the client types
   ([`resumeTypes.ts:12-13`](server/src/modules/resumes/resumeTypes.ts#L12) even says "duplicate the
   types"). Same for the scoring contract (`matchService.ts` ↔ `resumeBuilder/types.ts`). This is a
   real drift risk; a shared package or codegen would remove a whole class of "client and server
   disagree" bugs.

### Nits

7. `isScoredCategory` ([`matchService.ts:154`](server/src/modules/resumes/matchService.ts#L154))
   always returns `true` — kept as a deliberate single-point-of-change hook, which is fine, but a
   reviewer will flag it as dead logic without the comment.

8. The `resume_versions` table + `ResumeVersionDto` exist in
   [`resumeTypes.ts:113-159`](server/src/modules/resumes/resumeTypes.ts#L113) but have **no server
   code path** — dead scaffolding that could confuse a reviewer into thinking versioning is wired up.

---

### One-paragraph mental model

Your portion is **four AI features wearing a lot of armor**. Parsing (A) and JD extraction (B) are
"messy input → clean structured JSON", each guarded by defensive normalization and, for the JD, two
backfill/rebuild guards so the checklist is never quietly incomplete. Scoring (C) is the crown jewel:
compile the JD into weighted requirements, grade them in **one** cached Gemini call, then run a
lattice of guards (grounding, met/gap regression, duration cap, user ledger) so the number is
**stable, honest, and adds up to an explainable breakdown**. Tailoring (D) closes the loop with an
assistant engineered to be *truthful over helpful* — it asks rather than invents, and its applied
suggestions feed straight back into the same re-score. The whole thing runs on a free Gemini tier, so
one governed, serialized gateway and a per-requirement cache keep the request count survivably low.
