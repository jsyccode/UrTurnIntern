# InternshipTracker + AI Resume Builder — How It Actually Works (Phases 1–3)

> A friend-friendly walkthrough of everything built so far. Each section is written twice:
> first in **plain English** (read this part out loud), then the **technical** detail (drop into
> this when someone asks "but *how*?"). The example you specifically asked about —
> *frontend → backend → authenticate → query database* — is §3, and that same pattern repeats
> everywhere, so learn it once and the whole app makes sense.

---

## 0. The 30-second pitch

This is a web app where a student can:

1. Track internship applications on a **Kanban board** (wishlist → applied → interview → offer…).
2. Keep a **library of structured résumés**.
3. Paste a **job description** and have **AI read it** and pull out the skills/keywords that posting is really asking for.
4. Upload a **PDF résumé** and have **AI turn it into structured data** automatically.
5. See a **"fit score"** comparing a résumé against a specific job.

Everything is split into **three layers** that talk to each other over the internet. Let's meet them.

---

## 1. The three layers (the "restaurant" mental model)

Think of the app as a restaurant:

| Layer | Restaurant role | In your code | Lives in |
|---|---|---|---|
| **Frontend (client)** | The dining room + waiter taking your order | React app the user sees in the browser | `client/` |
| **Backend (server)** | The kitchen — does the real cooking, guards the pantry | Express API | `server/` |
| **Database (Supabase)** | The pantry/storeroom where all ingredients are locked up | PostgreSQL + Auth + File Storage | `supabase/` |

**The golden rule of the whole app:** the dining room (browser) is **never** allowed to walk into the pantry directly. Customers order from the waiter, the waiter passes the order to the kitchen, and **only the kitchen** has the pantry key. This is the single most important idea — and it's why the app is secure. We'll see exactly how that's enforced in §3.

> **Technical:** This is a **monorepo** — `client/` and `server/` are two independent npm projects. The frontend is **React 19 + Vite + TypeScript**. The backend is **Express 4 + TypeScript (ESM modules)**. The database is **Supabase**, which is hosted PostgreSQL bundled with an Auth service and File Storage. `npm run dev` boots both at once: client on port 3000, server on port 8000.

---

## 2. The two keys (why nobody can steal your data)

This trips everyone up, so let's nail it early. Supabase gives you **two different keys**:

- **The anon (public) key** — safe to ship to the browser. It can do *almost nothing* on its own; every request it makes is checked against security rules.
- **The secret (service-role) key** — all-powerful, can read/write anything. It **never** leaves the server.

**Simple version:** The browser gets a "visitor badge" that barely opens any doors. The kitchen has the "master key." The visitor badge is used only to *prove who you are* (logging in). The master key is used to *actually fetch your stuff* — but only after the kitchen has confirmed your identity.

> **Technical:**
> - Browser client: `client/src/lib/supabase.ts` builds a Supabase client with `VITE_SUPABASE_ANON_KEY`. It's used **only for auth flows** (`signInWithPassword`, `signUp`, `getSession`).
> - Server clients: `server/src/lib/supabase.ts` builds **two** clients:
>   - `supabaseAuth` (publishable key) — used *only* to validate a user's token.
>   - `supabaseAdmin` (secret key) — used for *every actual database read/write*.
> - Both server keys are loaded and **validated at boot** by `server/src/config/env.ts` using Zod. If `SUPABASE_SECRET_KEY` is missing, the server refuses to start — fail fast instead of breaking mid-request. (Note: `CLAUDE.md` mentions `SUPABASE_SERVICE_ROLE_KEY`, but the real code uses `SUPABASE_SECRET_KEY` — follow the code.)

---

## 3. The journey of *every* request (your "frontend → backend → auth → database" example)

This pattern repeats for **everything** — applications, résumés, job contexts, documents. Learn it once and you understand the whole app. Let's trace "show me my applications."

### Plain English

1. You log in. Supabase hands your browser a **signed wristband** (a token) that says "this is user #123, valid until 3pm."
2. The browser wants your applications, so it asks the kitchen: *"Give me my applications,"* and **clips the wristband to the request**.
3. The kitchen's **bouncer** checks the wristband at the door. Fake or expired? → **rejected (401)**, turned away.
4. Valid? The bouncer stamps the order with *"confirmed: user #123"* and lets it through.
5. The kitchen fetches from the pantry — but it **only ever grabs shelves labeled "user #123."** Even with the master key, it deliberately refuses to touch anyone else's shelf.
6. It tidies the raw ingredients into a clean plate and sends it back to the waiter, who shows it to you.

### Technical — step by step

**Step 1 — Get the wristband (token).** `client/src/App.tsx` calls `supabase.auth.getSession()` on load and subscribes to `onAuthStateChange`. The session contains `access_token` (a JWT). That token is passed *as a prop* down into every feature: `<KanbanBoard accessToken={session.access_token} … />`.

**Step 2 — Attach the wristband.** Every network call goes through one tiny wrapper, `client/src/lib/api.ts`:

```
Authorization: Bearer <accessToken>
```

It also prefixes `VITE_API_URL`, JSON-stringifies the body for you, returns `undefined` for `204 No Content`, and throws a readable `Error(data.error)` if the response isn't OK. Hooks like `useApplications.ts` call `api('/api/applications', { accessToken })`.

**Step 3 — The bouncer.** On the server, the request hits Express in `server/src/app.ts`, which routes `/api/applications` to its router. The router's **first line** is `applicationsRouter.use(requireAuth)` — so `authMiddleware.ts` runs before any handler. It:

- reads the `Authorization` header, rejects anything missing/malformed with **401**;
- calls `authService.ts` → `supabaseAuth.auth.getUser(token)`, which asks Supabase "is this token real, and who is it?";
- on success attaches `req.user = { id, email }` and `req.accessToken`, then calls `next()`.

**Step 4 — The handler.** `applicationController.ts` `listHandler` now trusts `req.user.id` and calls the service.

**Step 5 — The pantry, scoped to you.** `applicationService.ts` uses `supabaseAdmin` (master key) but **always** adds `.eq("user_id", userId)`:

```ts
supabaseAdmin.from("applications").select("*").eq("user_id", userId)
```

> **The subtle, important bit to tell your friends:** the database tables also have **Row Level Security (RLS)** policies (e.g. `applications_select_own` in the migration) — but those RLS rules only bite the *anon* key. The server's **master key bypasses RLS entirely.** So on the API path, the thing *actually* keeping users from seeing each other's data is that hand-written `.eq("user_id", userId)` on every single query. RLS is the safety net for the browser; the `.eq` filter is the safety net for the server. Both exist on purpose.

**Step 6 — Clean the plate (DTO mapping).** The DB stores `snake_case` columns (`job_description`, `created_at`). The API speaks `camelCase` (`notes`, `createdAt`). A `toDto()` function translates, and the result is wrapped in an **envelope**: `res.json({ applications: [...] })`. The client hook unwraps `data.applications`.

That round trip — **token → bouncer → user id → user-scoped query → DTO → envelope** — is the spine of the entire app.

---

## 4. The repeating recipe (every backend feature is built the same way)

Once you see it, the server stops looking complicated. Every feature module is **a handful of files doing one job each**:

| File | Job (plain English) | Job (technical) |
|---|---|---|
| `*Routes.ts` | The front desk: which URLs exist | Defines `GET/POST/PATCH/DELETE`, applies `requireAuth` |
| `*Controller.ts` | The order-checker | Validates the request body, calls the service, sends the response |
| `*Service.ts` | The cook | Talks to the database (always user-scoped) |
| `*Schema.ts` | The rulebook | Zod rules for what a valid request looks like |
| `*Types.ts` | The shape definitions | TypeScript types + row→DTO converters |

There's also a small `wrap()` helper in each router — it's just a TypeScript trick so handlers can safely assume the user is already authenticated. And a **single error handler** at the bottom of `app.ts` catches everything: a Zod validation failure becomes a clean **400**, anything else a **500**. Controllers never format errors themselves — they just `next(err)` and the central handler decides.

This is why adding a new feature (résumés, job-contexts, documents) was fast: you copy the recipe.

On the frontend there's an equivalent recipe — the **custom hook** (`use…`):

- It takes `accessToken`, holds `data / loading / error` state.
- It calls `api(...)` to talk to the server.
- It exposes functions like `create`, `update`, `remove` and updates local state instantly so the UI feels snappy.

`useApplications.ts`, `useResumes.ts`, `useResume.ts`, `useJobContext.ts`, `useDocuments.ts` are all the same shape.

---

## 5. PHASE 1 — Laying the foundation (navigation, types, database)

### What you actually did (plain English)

Phase 1 was the "set the table" phase. Nothing flashy happened on screen, but you:

1. **Reworked navigation** — removed the old mock "Documents" page and added two new screens: a **Résumé Library** and an **AI Résumé Builder**.
2. **Defined the vocabulary** — wrote down the exact shape of a "résumé" and a "job context" so the frontend and backend agree on what data looks like.
3. **Fixed and built the database tables** — the project had four *broken* résumé-related migrations that couldn't even run (invalid PostgreSQL). You rewrote them into valid tables.
4. **Plugged in the AI key** — added the Google Gemini settings so later phases could call AI.

### How navigation works (this is the app's "router")

Here's a fun detail your friends will like: **this app has no traditional router library.** No React Router, no URLs changing. Instead, `client/src/App.tsx` is one big switch statement holding a `mainView` state variable:

```
mainView = 'board' | 'resumes' | 'resumeDetail' | 'aiResumeBuilder'
```

- If you're **not logged in**, it shows `<LoginPage>` or `<SignUpPage>`.
- If you **are**, it renders exactly **one** full-screen component based on `mainView`. Clicking "Resumes" just calls `setMainView('resumes')`. That's the whole navigation system — swapping which component is on screen, and threading `accessToken` into each one.

> **Technical:** Auth state (`session`) is the master gate. A `useEffect` subscribes to Supabase auth changes so login/logout instantly re-renders. `selectedResumeId` is lifted up to `App.tsx` so the library, the detail page, and the AI builder can all share "which résumé are we looking at."

### The shared vocabulary (types)

Because the frontend and backend are separate projects, they each keep their **own copy** of the same type definitions, kept manually in sync:

- A résumé's structure (`ResumeJson`) is declared in both `client/src/features/resumes/types.ts` and `server/src/modules/resumes/resumeTypes.ts`. It has: `contact`, `summary`, `education[]`, `personalProjects[]`, `professionalExperience[]`, `skillsInterests`. Each experience/project is broken into **bullets**, and each bullet carries metadata: `text`, `technologies[]`, `metrics[]`, `tags[]`.
- A job posting's extracted structure (`JobContext`) is declared in both `client/src/features/applications/jobContextTypes.ts` and `server/src/modules/jobContexts/jobContextTypes.ts`.

> **Technical:** There's no shared package, so the duplication is intentional and commented as such. The server additionally has **Zod schemas** (`resumeSchema.ts`, `jobContextSchema.ts`) — these aren't just types, they're *runtime validators* that throw if incoming data is the wrong shape. The client has **no Zod** (it's not even installed there); client validation is plain TypeScript. This matters later for AI output.

### The database tables you created

The migrations in `supabase/migrations/` are the blueprints for the pantry. They run in timestamp order:

- **`…initial_core_schema.sql`** (pre-existing) — `profiles`, `applications`, `activity_events`, plus two clever **triggers**:
  - `handle_new_user()` auto-creates a profile row whenever someone signs up.
  - `log_application_status_change()` writes an `activity_events` row whenever an application's status changes (e.g. applied → interview).
  - A reusable `set_updated_at()` function that auto-stamps `updated_at` on every edit. **Every new table you added reuses this same function** instead of redefining it.

- **`20260601000001_create_resumes.sql`** — the `resumes` table: `id, user_id, title, resume_json (jsonb), source_document_id, created_at, updated_at`. The whole résumé lives inside one `jsonb` column (`resume_json`) — flexible, no rigid columns per bullet.

- **`20260601000002_create_resume_versions.sql`** — `resume_versions`: tailored *snapshots* of a base résumé, optionally linked to one application. (Used heavily in later phases; the table exists now.)

- **`20260601000003_create_job_contexts.sql`** — `job_contexts`: the AI-extracted job posting, **one per application** (enforced by a `unique(application_id)` constraint). Holds `source_text` (what you pasted), `context_json` (what AI extracted), `status`, `confidence`.

- **`20260601000004_create_ai_tailoring_runs.sql`** — an audit log for future AI suggestions (Phase 4 territory; table exists, not used yet).

- **`20260601000005_create_documents.sql`** — added later (Phase 3.1): the `documents` table + a private **Storage bucket** for real file uploads (see §8).

> **Technical:** Every table follows the same security template:
> - `user_id uuid not null references auth.users(id) on delete cascade` — your rows die with your account.
> - `alter table … enable row level security;` + four policies (`select/insert/update/delete own`) all checking `auth.uid() = user_id`.
> - `create trigger set_…_updated_at … execute function public.set_updated_at();`
>
> The four AI-builder migrations were rewritten because the originals used invalid PG17 syntax (`create policy if not exists`, inline partial `unique … where`) and disagreed with the committed TypeScript types. They now produce exactly the columns the TS types expect, so the Phase 2+ services compile and run.

### The AI key

`server/src/config/env.ts` gained two settings: `GEMINI_API_KEY` (optional — server still boots without it) and `GEMINI_MODEL` (defaults to `gemini-2.5-flash`, Google's free tier).

> **Technical:** `GEMINI_API_KEY` is `.optional()` on purpose so non-AI development still boots; the AI services throw a clear runtime error *only* when an AI route is actually hit without a key. The empty-string is pre-processed to `undefined` so a blank `.env` line doesn't count as "set."

### End of Phase 1: what works vs. what doesn't

✅ App builds and runs, two new (empty placeholder) screens are reachable, `npm run supabase:reset` applies cleanly.
❌ The new screens are stubs — no `/api/resumes` route exists yet, the job-context types/schemas exist on disk but nothing imports them. That's Phase 2 and 3.

---

## 6. PHASE 2 — Résumés you can actually create, list, edit, delete (CRUD)

### What you actually did (plain English)

Phase 2 made the **Résumé Library** real. You can now:

- Create a résumé (blank, or by uploading a PDF — more on that in Phase 3.2).
- See all your résumés as cards.
- Open one and edit it.
- Delete one.

This is the first feature with a **full round trip**: a button click in the browser ends up as a row in the database, and a refresh shows it's really saved.

### Following one click all the way down: "Create résumé"

**Plain English:** You click "New résumé," type a title, hit Create. The waiter sends the order to the kitchen, the kitchen checks the title is valid, writes a new shelf labeled with your user id, and hands back the finished résumé. The card appears instantly.

**Technical — the full chain:**

1. **UI:** `ResumeLibraryPage.tsx` renders a grid of `ResumeCard`s and a "New resume" button that opens `CreateResumeModal.tsx`.
2. **Hook:** The page uses `useResumes(accessToken)`. On mount it calls `GET /api/resumes` and stores the list. Its `createResume(input)` calls `POST /api/resumes` with a raw object body.
3. **api.ts:** attaches the bearer token, stringifies the body, prefixes `VITE_API_URL`.
4. **Server route:** `server/src/app.ts` → `app.use("/api/resumes", resumesRouter)` → `resumeRoutes.ts`. `requireAuth` runs first (the bouncer from §3).
5. **Controller:** `resumeController.ts` `createResumeHandler` runs `createResumeSchema.parse(req.body)` — Zod checks `title` is 1–200 chars and `resumeJson` matches the full résumé shape. Invalid → throws → central handler → **400**.
6. **Service:** `resumeService.ts` `createResume(userId, input)` inserts into `resumes` with `user_id: userId` and returns the new row via `rowToDto`.
7. **Response:** `res.status(201).json({ resume })`. The hook unwraps `data.resume` and **prepends it to local state** so the card shows up without a refetch.

Listing, updating, and deleting follow the identical recipe with different verbs (`GET /`, `PATCH /:id`, `DELETE /:id`), and **every** service query is scoped with `.eq("id", resumeId).eq("user_id", userId)` so you can never touch someone else's résumé.

### Why the résumé lives in one JSON blob

**Plain English:** Instead of 50 database columns (one per résumé field), the entire résumé is stored as a single structured chunk of JSON. This makes it easy to add new fields later without changing the database, and it's exactly the shape the editor and the AI both want.

> **Technical:** `resume_json` is a Postgres `jsonb` column. The server validates that blob with `resumeJsonSchema` (Zod) before it's ever written, so even though the column is schemaless at the DB level, the application guarantees its shape. `rowToDto()` simply renames `resume_json → resumeJson`, `source_document_id → sourceDocumentId`, etc.

### End of Phase 2

✅ Real résumé CRUD, real library UI, résumés persist in the database.
❌ No AI yet, no job analysis, no fit score. That's Phase 3.

---

## 7. PHASE 3 — The AI brains (job context + résumé parsing + fit score)

This is the headline phase. Three distinct pieces of intelligence got added. Crucially, **two of them are real AI (Gemini), and one is plain math** — your friends should know the difference, because it's a smart design choice.

| Feature | Powered by | Where |
|---|---|---|
| **Job Context extraction** (read a job posting) | 🤖 Gemini AI | `ai/jobContextAiService.ts` |
| **Résumé parsing** (read a PDF résumé) | 🤖 Gemini AI | `ai/resumeParseAiService.ts` |
| **Match / fit score** (compare résumé vs job) | 🧮 Plain keyword math (no AI) | `resumes/matchService.ts` |

**The non-negotiable rule (from CLAUDE.md):** *AI calls only ever happen on the server.* The browser never talks to Gemini directly. It calls *your* Express endpoints, and the server holds the Gemini key. This keeps the key secret and lets you validate/normalize AI output before it's trusted.

### 7a. Job Context extraction — "AI, read this job posting for me"

**Plain English:** The main way this happens now is **automatic, and it doesn't make you wait.** When you add an application there's an optional **"Job description"** box right in the add form. You paste the posting and hit **"Save application."** The app saves the application *immediately* and closes the form — then, **in the background**, it quietly sends that job description to Gemini to curate the job context. A small "Analyzing job description in the background…" spinner shows while it works; you can keep doing anything else. When Gemini finishes, the application's **Job Context tab** fills in on its own with tidy colored chips of required/preferred skills. The instructions to Gemini are the same as before: *"Pull out the role summary, required skills, preferred skills, technical keywords — quote the evidence for each, leave blanks and warn me when unsure, reply as pure JSON only."*

There's still a **manual path** too: open any application's **Job Context tab** and paste/analyze there. That's the fallback for applications you saved *without* a JD, and it's also where you go to **edit or re-analyze** a saved one.

> **Why "async" here means client-side.** There's no server job queue or background worker. The endpoint still does the Gemini call inline within one request. What changed is the *browser*: the Add flow **fires the request and does not `await` it** ("fire-and-forget"), so the user never sits on a spinner waiting for a slow AI call. The application is created first and is never blocked on the analysis.

**Technical — the flow:**

1. **UI (primary, auto-on-save):** `AddApplicationForm.tsx` — rendered by `KanbanBoard` with `enableJobAndDocuments` — shows an optional JD textarea (`JobDescriptionFields`, `showUrl={false}`). On submit it returns `{ ...appFields, documents, jobDescription }` to the board's `handleAdd`.
2. **Ordering + background fire:** `KanbanBoard.tsx` `handleAdd` runs in a deliberate order so nothing is lost:
   - `const newApp = await create(appFields)` — **create the application first** (the only awaited, blocking step).
   - upload any dropped `documents` (best-effort; a failure just sets a notice, the app still exists).
   - **close the form right away** (`setShowForm(false)`).
   - if `jobDescription.trim().length >= 50`, **fire the analysis without awaiting it**:
     ```ts
     setAnalyzingAppIds((prev) => [...prev, newApp.id])
     void analyzeJobContext(newApp.id, { sourceUrl: newApp.url || null, pastedJobDescription: jd }, accessToken)
       .catch(/* show a non-fatal "Job analysis failed for <company>" notice */)
       .finally(() => { /* drop the id from analyzingAppIds; bump jobContextReloadKey */ })
     ```
   `analyzingAppIds` drives both the board's "Analyzing job description in the background…" banner and the tab's spinner (passed in as `pendingAnalysis`); bumping `jobContextReloadKey` (passed in as `reloadKey`) makes an already-open Job Context tab refetch the moment the analysis lands.
3. **Shared request helper:** `analyzeJobContext()` is a **plain exported function** in `useJobContext.ts`, *not* just the hook method — so the Add flow can call it without a mounted hook. The `useJobContext` hook's `analyzeJob()` (used by the manual tab) calls the same function. Both `POST /api/job-contexts/:applicationId`.
4. **Manual / re-analyze path:** `ApplicationJobContextTab.tsx` shows the in-tab spinner while `pendingAnalysis` is true and nothing is saved yet; once a context exists it shows the **results** view (role summary, category, seniority, chips, warnings) with an **"Edit / Re-analyze"** button; for an app with no JD it shows the paste form + **"Analyze job"** (disabled until ≥ 50 chars).
5. **Route/controller (unchanged):** `jobContextRoutes.ts` → `jobContextController.ts` `analyzeJobContextHandler`, which validates the body with `analyzeJobSchema` (`pastedJobDescription` min 50 chars).
6. **Service — ownership first:** `jobContextService.ts` `analyzeJobDescription()` **first confirms the application belongs to you** (`.eq("id", applicationId).eq("user_id", userId)`). No ownership → "Application not found." This blocks one user from analyzing another user's application (an IDOR attack).
7. **AI call:** It calls `extractJobContextWithAi({ company, role, sourceText })` in `ai/jobContextAiService.ts`:
   - Lazily builds the Gemini client (throws a clear error if `GEMINI_API_KEY` is missing).
   - Sends a `systemInstruction` (the rules) + a `userPrompt` (the job text + the exact JSON keys wanted), with `temperature: 0` (deterministic) and `responseMimeType: "application/json"` (Gemini returns JSON, not prose).
   - Parses `response.text` with `JSON.parse`, then **`jobContextSchema.parse(parsed)`** — if Gemini hallucinated the wrong shape, Zod throws and the central handler returns 400. *AI output is never trusted blindly.*
8. **Save (upsert):** The validated `context_json` is **upserted** into `job_contexts` keyed on `application_id`. Because of the `unique(application_id)` constraint, re-analyzing the same application **overwrites** the previous result instead of duplicating it — that's how both background re-runs and the manual "Re-analyze" work for free.

> **Tell your friends two nuances:** (1) the prompt forces Gemini to include *evidence* for every skill it claims and to *warn* when unsure — combined with the Zod gate, that's how you keep an AI from confidently making things up; (2) creating the application and analyzing its JD are **decoupled on purpose** — the save can never be held hostage by a slow or failing AI call.

### 7b. Résumé parsing — "AI, read this PDF résumé and structure it"

**Plain English:** When creating a résumé, you can drag in a **PDF**. The server hands the PDF straight to Gemini and says *"turn this into my exact résumé structure — split descriptions into separate bullet points, copy any tools into a technologies list, copy any numbers into a metrics list, and don't invent anything."* Gemini returns structured JSON, the server cleans it up (assigns fresh IDs, fills defaults), validates it, and pre-fills your new résumé. You review and save.

**Technical — the flow:**

1. **UI:** `CreateResumeModal.tsx` accepts a PDF (or `.txt`) drop. It calls `parseResume(files, accessToken)` (a plain helper in `useResume.ts`).
2. **Upload transport:** This uses `apiUpload()` in `api.ts` — a **multipart/FormData** POST (not JSON) to `POST /api/resumes/parse`. The file goes under the `files` field. The browser sets the multipart boundary itself.
3. **Route:** `resumeRoutes.ts` uses **multer** (`memoryStorage`, 10 MB limit, PDF/txt only) to receive the file into memory. Note the ordering comment: `/parse` is declared *before* `/:id` so it isn't mistaken for a résumé id.
4. **Controller → AI:** `parseResumeHandler` passes the file buffer to `parseResumeWithAi()` in `ai/resumeParseAiService.ts`. For a PDF it sends the bytes to Gemini natively as `inlineData` (base64); for text it sends the text. Same `temperature: 0` + JSON-mode setup.
5. **Defensive normalization:** Because the model output is untrusted, `normalizeResumeJson()` rebuilds the object field-by-field: coerces every value to the right type, **assigns fresh `randomUUID()` ids** to every bullet/section, defaults `isIncluded: true`, drops anything unexpected — *then* runs `resumeJsonSchema.parse()` as a final guard.
6. **Stateless return:** It responds `{ resumeJson }` and **writes nothing to the database.** The parse endpoint is a pure transformer. The client holds the parsed JSON, lets you review, and only saves when you hit Create (which is the normal Phase 2 `POST /api/resumes`).

> **Two-step safety:** *normalize* (make it valid by construction) **then** *validate* (Zod guard). That belt-and-suspenders approach is the same philosophy as 7a.

### 7c. Match analysis — "How well does this résumé fit this job?" (no AI!)

**Plain English:** In the **AI Résumé Builder** screen you pick a résumé and a target application. If that application already has a job context, the app instantly shows a **fit score (0–100%)**, a list of **strong matches** (skills you have that they want), **missing signals** (skills they want that you don't show), and **recommended actions**. This part is **not** AI — it's fast, free, deterministic keyword math. That's deliberate: it's instant, costs nothing, and never hallucinates.

**Technical — the flow:**

1. **UI:** `AIResumeBuilderPage.tsx` has three panels: sections list + **Application Fit** (left), section content (center), live **ResumePreview** (right). A `useEffect` auto-runs the analysis whenever you have a résumé **and** a target with a `ready` job context.
2. **Request:** It calls `POST /api/resumes/:id/match-analysis` with `{ applicationId }`.
3. **Controller:** `matchAnalysisHandler` loads *your* résumé (`getResume`, user-scoped) and *your* job context (`getJobContextForApplication`, user-scoped). If the job context isn't `ready`, it returns 400 ("Analyze the job description first").
4. **The math:** `matchService.ts` `matchResumeToJobContext(resumeJson, jobContext)`:
   - Flattens the résumé into a bag of lowercased terms (bullet words > 3 chars, technologies, tags, skills) — only from sections marked `isIncluded`.
   - Scores required skills (weight 3), preferred skills (weight 2), technical keywords (weight 2); normalizes to 0–100.
   - Scores each experience/project section individually and sorts them best-first.
   - Builds `strongMatches`, `missingSignals`, and `recommendedActions` (e.g. "Tailor low-scoring sections…").
5. **Response/UI:** `{ analysis }` → `JobMatchAnalysis.tsx` draws the score bar, the green ✓ matches, the red ✗ gaps, and the → actions.

> **Why split AI from math:** reading unstructured text (a job post, a PDF) genuinely needs a language model. But once both sides are structured data, comparing them is just set overlap — so you keep that part cheap, instant, and 100% predictable. Good engineering judgment, worth calling out.

### 7d. The AI Builder workspace itself

`AIResumeBuilderPage.tsx` is the "cockpit." It can be opened two ways: from a résumé card ("Open in builder") or from the Kanban topbar (then it shows a résumé picker first). It composes **four hooks at once** — `useResumes`, `useApplications`, `useResume`, `useJobContext` — to assemble everything on one screen. The per-section "Tailor with AI" buttons are intentionally **disabled stubs** ("coming in a later phase") — that's Phase 4 (`ai_tailoring_runs`), which is why that table already exists but isn't used yet.

---

## 8. Phase 3.x revisions (the polish that shipped on top of Phase 3)

The handoff records two rounds of real, verified follow-up work folded into the Phase 3 era:

### Phase 3.1 — Real document uploads, JD-on-add, editable JD (2026-06-03)

- **Real per-application documents.** A `documents` table + a **private Supabase Storage bucket** (`application-documents`) were added. `documentService.ts` uploads files with the master key to a path like `userId/applicationId/uuid-filename`, stores metadata in the table, and serves files back to the browser via **short-lived signed URLs** (1-hour expiry) — the browser never gets direct bucket access.

  > **Technical:** Upload is ownership-checked (`assertApplicationOwned`), and if the metadata insert fails, the just-uploaded file is **cleaned up** from storage so you don't leak orphaned objects. Delete removes both the storage object and the row. (This is distinct from the old mock `features/documents/` library, which is just unused scaffolding.)

- **Editable job description / re-analyze.** The Job Context tab gained an `editing` state so a saved JD can be re-opened, edited, and re-analyzed (the upsert-on-`application_id` makes overwrite trivial).

### Phase 3.2 — Résumé editor, upload-parse, builder workspace, async analysis (2026-06-04)

- The **résumé detail/editor** pages (`ResumeDetailPage`, `ResumeEditor`, `ResumePreview`) and the **upload-parse** path (§7b) were finished, and the AI Builder workspace (§7d) was wired up with the live preview and Application Fit panel.

- **Async job-context analysis on save (§7a).** Job-context extraction moved from a manual, blocking "paste in the tab and wait" action to an **automatic, non-blocking** one: the Add-application form now carries the optional JD, the application is created first, and the Gemini analysis is **fired in the background** (`void analyzeJobContext(...)` in `KanbanBoard.handleAdd`) so the UI never waits on it. A spinner banner reports progress and the Job Context tab auto-refreshes when it lands. The manual tab remains for JD-less apps and for edit/re-analyze.

> Per your project memory: *Phases 1–2 + Phase 3 backend are verified done; the remaining Phase 3 client UI is the active edge.*

---

## 9. The whole thing on one page (cheat sheet)

```
BROWSER (React, anon key — only proves identity)
  App.tsx ──(mainView switch)──> KanbanBoard / ResumeLibrary / AIResumeBuilder
       │  every call carries:  Authorization: Bearer <JWT>
       ▼
  lib/api.ts  ──HTTP──>  EXPRESS SERVER
                              │
                          requireAuth (bouncer): supabaseAuth.getUser(token) → req.user.id
                              │
                    ┌─────────┼───────────────┬───────────────┬──────────────┐
                    ▼         ▼               ▼               ▼              ▼
              applications  resumes        job-contexts    documents       ai/*
              (CRUD)        (CRUD + parse  (AI extract +   (Storage +    (Gemini calls:
                            + match-analysis) ownership)    signed URLs)   job context,
                    │         │               │               │            resume parse)
                    └─────────┴───────────────┴───────────────┴──────────────┘
                              │  supabaseAdmin (master key) — ALWAYS .eq("user_id", id)
                              ▼
                         SUPABASE POSTGRES  (+ RLS as the browser-side safety net)
                         profiles · applications · resumes · resume_versions
                         job_contexts · ai_tailoring_runs · documents (+ Storage bucket)
```

**Five ideas that explain everything:**

1. **Three layers, one rule:** the browser never touches the database; the server mediates.
2. **Two keys:** anon key proves *who you are*; secret key (server-only) does the *real work*.
3. **One auth flow, everywhere:** token → `requireAuth` → `req.user.id` → user-scoped query.
4. **One backend recipe:** Routes → Controller (validate) → Service (DB) → DTO → `{ envelope }`.
5. **AI is server-side and never trusted raw:** Gemini for reading text/PDFs, plain math for matching, and **Zod validates every AI response** before it counts.

---

## 10. What's done vs. what's next

- ✅ **Phase 1:** navigation rework, shared types, valid DB schema, Gemini env wired.
- ✅ **Phase 2:** résumé CRUD API + library UI.
- ✅ **Phase 3:** AI job-context extraction, AI PDF/text résumé parsing, deterministic match score, builder workspace, real document uploads, editable JDs.
- 🔜 **Phase 4:** AI *tailoring* — rewriting individual bullets to fit a job (the disabled "Tailor with AI" buttons; the `ai_tailoring_runs` table is already waiting for it).
- 🔜 **Phase 5–6:** résumé versioning/application linking, PDF export, final polish & security.
