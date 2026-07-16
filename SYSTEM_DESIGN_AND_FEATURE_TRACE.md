# Complete Repository System Design & Feature Trace — InternshipTracker

> Full technical handoff. Every file reference is a clickable relative link (works in the VS Code
> markdown preview and on GitHub). Every code path is rendered as a **flat, arrow-linked chain**: one
> step per line, a `↓` between each step, top to bottom — no indentation, no diagram boxes, nothing
> that can get clipped. Renders identically in any Markdown viewer, no extension required.

### Legend — layer badges used in every code-path tree

| Badge | Layer | Badge | Layer |
|------|-------|------|-------|
| 🖥️ | UI component | 🎛️ | Express controller |
| 🪝 | React hook / local state | ⚙️ | Backend service (business logic) |
| 🌐 | API client (`lib/api`) | 🤖 | AI service (Gemini) |
| 🛣️ | Express route + `requireAuth` | 🗄️ | Supabase DB / Storage |
| 🧩 | Pure helper / util | ☁️ | External API (Google / Gemini) |
| ↩️ | Response back to caller | 🔁 | Trigger / background effect |

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Repo Inventory](#2-repo-inventory)
3. [Entry Points](#3-entry-points)
4. [Complete Feature Inventory](#4-complete-feature-inventory)
5. [Deep Feature Traces](#5-deep-feature-traces)
6. [Overall System Design](#6-overall-system-design)
7. [System Architecture Diagram](#7-system-architecture-diagram)
8. [Data Flow Diagram](#8-data-flow-diagram)
9. [Database / Schema Design](#9-database--schema-design)
10. [Dependency Map](#10-dependency-map)
11. [Feature-to-File Coverage Matrix](#11-feature-to-file-coverage-matrix)
12. [File-to-Feature Coverage Matrix](#12-file-to-feature-coverage-matrix)
13. [Gaps, Risks, Unknowns](#13-gaps-risks-unknowns)
14. [Final Mental Model](#14-final-mental-model)

---

## 1. Executive Summary

**What it is.** InternshipTracker is a full-stack web app for students (Singapore-focused) to track
internship applications on a Kanban board and — more ambitiously — to **score and tailor a résumé
against a specific job description using an LLM (Google Gemini)**. Four surfaces: a **Kanban tracker**,
an **AI résumé-fit analyzer + tailoring workbench**, an **in-app calendar with optional Google Calendar
sync**, and an **analytics dashboard** — plus a **Chrome extension** that clips a job posting and
deep-links into the "Add application" form.

**Shape of the system.**

- **Client** — React 19 + Vite + TypeScript + Tailwind. A single-page app with **no router library**:
  [`client/src/App.tsx`](client/src/App.tsx) switches top-level views with `useState`
  (`board | analytics | resumes | resumeDetail | aiResumeBuilder`) behind a Supabase session.
  Feature-sliced under [`client/src/features/`](client/src/features/).
- **Server** — Node + Express 4 (TypeScript, ESM). A thin controller / service / schema module per
  domain under [`server/src/modules/`](server/src/modules/). It validates the Supabase JWT on every
  protected route and performs privileged DB work with the Supabase **service-role** client. **All
  Gemini calls route through the server** (a hard rule in [`CLAUDE.md`](CLAUDE.md)), funneled through a
  governed gateway.
- **Database / Auth** — Supabase (Postgres + Auth + Storage). Auth is **client-side** (anon key); the
  server re-validates tokens. Every user table has **Row-Level Security** scoped to `auth.uid()`. Two
  tables are RLS-enabled with **no policies** (backend-only): `google_calendar_connections`,
  `google_calendar_event_links`.
- **AI** — Gemini via `@google/genai`, three logical model buckets (JD parse, general/résumé-parse +
  tailor, judge), a **serialized + spaced gateway**, a **retry/quota-classification** layer, and a
  **per-requirement verdict cache** table.

**Crown jewel.** The résumé↔JD scoring engine — [`llmMatchService.ts`](server/src/modules/resumes/llmMatchService.ts)
+ [`matchService.ts`](server/src/modules/resumes/matchService.ts) — grades each JD requirement
met/partial/missing in a single LLM "judge" call wrapped in a lattice of determinism guards (evidence
grounding, met/gap regression guards, duration caps, an exam-style 100-mark scheme, eligibility-knockout
routing, and a memoization cache) so the score is **stable and explainable**.

---

## 2. Repo Inventory

| Path | Type | Purpose | Related Features | Notes |
|------|------|---------|------------------|-------|
| [`package.json`](package.json) | Config/tooling | Monorepo orchestration (`concurrently`), Supabase CLI, Husky | All | `type: commonjs` |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | CI | Lint client, typecheck server, build client, boot Supabase to apply migrations | Build integrity | Path-filtered; dummy Vite envs |
| [`.github/workflows/deploy-supabase-migrations.yml`](.github/workflows/deploy-supabase-migrations.yml) | CD | `supabase db push` on `main` when migrations change | DB deploy | 3 secrets |
| [`.husky/post-merge`](.husky/post-merge) | Tooling | After `git pull`: reinstall deps + apply new migrations | Dev workflow | |
| [`client/src/App.tsx`](client/src/App.tsx) | Frontend entry | Session gate + top-level view switch | Auth, navigation | No router |
| [`client/src/main.tsx`](client/src/main.tsx) | Frontend entry | React root + `ToastProvider` | All | |
| [`client/src/lib/api.ts`](client/src/lib/api.ts) | Frontend infra | `api()`/`apiUpload()` fetch wrappers; `ApiError` with `code` | All backend calls | |
| [`client/src/lib/supabase.ts`](client/src/lib/supabase.ts) | Frontend infra | Browser Supabase client (anon key) | Auth | |
| [`client/src/features/auth/`](client/src/features/auth/) | Frontend feature | Login/SignUp/AuthShell | Authentication | |
| [`client/src/features/kanban/`](client/src/features/kanban/) | Frontend feature | Board, columns, drag-drop, move prompts | Application tracking | `KanbanBoard.tsx` = 1890 lines |
| [`client/src/features/applications/`](client/src/features/applications/) | Frontend feature | App CRUD hook, forms, cards, JD tab, docs section, deadline utils | Applications, JD, Documents | |
| [`client/src/features/resumes/`](client/src/features/resumes/) | Frontend feature | Résumé library/detail/editor/preview + hooks | Résumé CRUD, parse | |
| [`client/src/features/resumeBuilder/`](client/src/features/resumeBuilder/) | Frontend feature | AI fit-scoring page, score report, tailor sidebars, scoring view-model | AI scoring + tailoring | Flagship UI |
| [`client/src/features/calendar/`](client/src/features/calendar/) | Frontend feature | Calendar panel, month grid, event modal, Google connect + hooks | Calendar, Google sync | |
| [`client/src/features/analytics/`](client/src/features/analytics/) | Frontend feature | Dashboard (funnel/treemap) | Analytics | Client-side aggregation |
| [`client/src/features/documents/`](client/src/features/documents/) | **Dead code** | Standalone "Document Library" (sample data) | — | **Not imported anywhere** |
| [`client/extension/`](client/extension/) | Browser extension | MV3 job clipper (background/content/popup) | Job clip deep-link | Separate build |
| [`server/src/app.ts`](server/src/app.ts) | Backend entry | Express app, route mount, central error handler | All API | |
| [`server/src/server.ts`](server/src/server.ts) | Backend entry | `app.listen(PORT)` | All API | |
| [`server/src/config/env.ts`](server/src/config/env.ts) | Backend config | Zod-validated env (models, thinking levels, timeouts) | AI, Google, DB | Fails fast |
| [`server/src/lib/`](server/src/lib/) | Backend infra | Two Supabase clients, AES-GCM token crypto, eligibility regex, skill normalize | Scoring, Google, DB | |
| [`server/src/modules/ai/`](server/src/modules/ai/) | Backend AI | Gateway, retry/quota, JSON parse, JD-parse, résumé-parse, thinking-level | JD analysis, résumé parse | Shared engine |
| [`server/src/modules/resumes/`](server/src/modules/resumes/) | Backend AI+CRUD | Résumé CRUD, LLM match/scoring, tailor chat, compile reqs, ledger | Scoring, tailoring | |
| [`server/src/modules/applications/`](server/src/modules/applications/) | Backend module | Applications CRUD | Applications | |
| [`server/src/modules/jobContexts/`](server/src/modules/jobContexts/) | Backend module | JD analysis + persistence | JD analysis | |
| [`server/src/modules/documents/`](server/src/modules/documents/) | Backend module | File upload/list/delete via Storage | Documents | |
| [`server/src/modules/calendarEvents/`](server/src/modules/calendarEvents/) | Backend module | Calendar CRUD | Calendar | |
| [`server/src/modules/googleCalendar/`](server/src/modules/googleCalendar/) | Backend module | OAuth, sync, conflicts | Google Calendar | |
| [`server/src/modules/auth/`](server/src/modules/auth/) | Backend module | Token validation middleware | All protected routes | |
| [`server/src/modules/health/`](server/src/modules/health/) | Backend module | Liveness probe | Health | |
| [`supabase/migrations/`](supabase/migrations/) | Database | 15 migrations (core → résumés → JD → docs → calendar → Google → verdict cache → ledger add/drop) | All persistence | |
| [`docs/`](docs/) | Documentation | Setup, data-flow, JD-scoring architecture guides | — | Human-authored |
| [`CLAUDE.md`](CLAUDE.md) | Docs | Project guidance | — | Partially out-of-sync with `env.ts` (see §13) |

---

## 3. Entry Points

### Frontend

- 🖥️ **App bootstrap** — [`main.tsx`](client/src/main.tsx) → `createRoot` → `<StrictMode><ToastProvider><App/></ToastProvider>`. If this fails, nothing renders.
- 🪝 **Session / router** — [`App.tsx`](client/src/App.tsx): `supabase.auth.getSession()` + `onAuthStateChange`. Unauthenticated → `LoginPage`/`SignUpPage`; authenticated → one of five views (default `KanbanBoard`). *This is the de-facto router.*
- 🌐 **API layer** — [`lib/api.ts`](client/src/lib/api.ts): every request passes through `api()`/`apiUpload()`; throws at import if `VITE_API_URL` is unset.
- 🗄️ **Supabase client** — [`lib/supabase.ts`](client/src/lib/supabase.ts): throws at import if `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` unset.

### Backend

- 🛣️ **Server** — [`server.ts`](server/src/server.ts) → [`app.ts`](server/src/app.ts). Mounts routers at `/api/health`, `/api/applications`, `/api/resumes`, `/api/job-contexts`, `/api/documents`, `/api/calendar-events`, `/api/google-calendar`, plus a 404 handler and a **central error handler** (`ZodError`→400, `AiFormatError`→502, `AiServiceError`→mapped status).
- ⚙️ **Env** — [`config/env.ts`](server/src/config/env.ts): `envSchema.parse(process.env)` at import; missing `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY`/`SUPABASE_SECRET_KEY` **crashes boot**.
- 🛣️ **Auth middleware** — [`authMiddleware.ts`](server/src/modules/auth/authMiddleware.ts): `requireAuth` guards every router except health and the Google OAuth **callback**.
- 🤖 **AI choke point** — [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) `generateContentGoverned`: the single entry to Gemini.

### Database / CI / Extension

- 🗄️ **Supabase** — `supabase start` applies [`supabase/migrations/`](supabase/migrations/) in filename order; `handle_new_user` trigger auto-creates `profiles`; `sync_application_deadline_event` materializes deadline calendar rows.
- 🔁 **CI/CD** — [`ci.yml`](.github/workflows/ci.yml), [`deploy-supabase-migrations.yml`](.github/workflows/deploy-supabase-migrations.yml), [`.husky/post-merge`](.husky/post-merge).
- 🧩 **Extension** — [`popup.ts`](client/extension/src/popup.ts) injects [`contentScript.ts`](client/extension/src/contentScript.ts); [`background.ts`](client/extension/src/background.ts) opens `localhost:3000/?company=…` consumed by `getInitialAddPrefill()` in [`KanbanBoard.tsx`](client/src/features/kanban/components/KanbanBoard.tsx).

---

## 4. Complete Feature Inventory

| Feature | User-Facing? | Frontend Entry | Backend/API Entry | DB Tables | External | Key Files |
|---|--:|---|---|---|---|---|
| Authentication | Yes | [`LoginPage`](client/src/features/auth/components/LoginPage.tsx), [`App.tsx`](client/src/App.tsx) | client→Supabase; server `requireAuth` | `auth.users`, `profiles` | Supabase Auth | [supabase.ts](client/src/lib/supabase.ts), [authMiddleware.ts](server/src/modules/auth/authMiddleware.ts) |
| Applications CRUD | Yes | [`KanbanBoard`](client/src/features/kanban/components/KanbanBoard.tsx), [`useApplications`](client/src/features/applications/hooks/useApplications.ts) | `/api/applications` | `applications`, `activity_events` | — | [applicationService.ts](server/src/modules/applications/applicationService.ts) |
| Kanban drag-drop + status flows | Yes | [`KanbanBoard`](client/src/features/kanban/components/KanbanBoard.tsx) | `/api/applications`, `/api/calendar-events` | `applications`, `calendar_events` | — | KanbanBoard.tsx |
| Automatic deadlines | Yes | [`deadlineUtils.ts`](client/src/features/applications/deadlineUtils.ts) | via PATCH | `applications` | — | deadlineUtils.ts |
| Overdue→Ghosted bulk move | Yes | `OverdueMovePrompt` in [KanbanBoard.tsx](client/src/features/kanban/components/KanbanBoard.tsx) | PATCH loop | `applications` | — | KanbanBoard.tsx |
| JD analysis (AI) | Yes | [`ApplicationJobContextTab`](client/src/features/applications/components/ApplicationJobContextTab.tsx), [`useJobContext`](client/src/features/applications/hooks/useJobContext.ts) | `/api/job-contexts/:appId` | `job_contexts`, `applications` | Gemini | [jobContextAiService.ts](server/src/modules/ai/jobContextAiService.ts) |
| Documents | Yes | [`ApplicationDocumentsSection`](client/src/features/applications/components/ApplicationDocumentsSection.tsx), [`useDocuments`](client/src/features/applications/hooks/useDocuments.ts) | `/api/documents/:appId` | `documents` + Storage | Supabase Storage | [documentService.ts](server/src/modules/documents/documentService.ts) |
| Résumé library CRUD | Yes | [`ResumeLibraryPage`](client/src/features/resumes/components/ResumeLibraryPage.tsx), [`useResumes`](client/src/features/resumes/hooks/useResumes.ts) | `/api/resumes` | `resumes` | — | [resumeService.ts](server/src/modules/resumes/resumeService.ts) |
| Résumé parse (PDF/text→JSON) | Yes | [`parseResume`](client/src/features/resumes/hooks/useResume.ts) | `/api/resumes/parse` | none (stateless) | Gemini | [resumeParseAiService.ts](server/src/modules/ai/resumeParseAiService.ts) |
| **AI résumé↔JD fit scoring** | Yes | [`AIResumeBuilderPage`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | `/api/resumes/:id/match-analysis` | `job_contexts`, `resumes`, `ai_match_verdicts` | Gemini | [llmMatchService.ts](server/src/modules/resumes/llmMatchService.ts), [matchService.ts](server/src/modules/resumes/matchService.ts) |
| User truth ledger | Yes | [`AIResumeBuilderPage`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | match-analysis (`userLedger`) | session-only | — | [matchLedgerService.ts](server/src/modules/resumes/matchLedgerService.ts) |
| **AI tailoring chat** | Yes | [`TailorSidebars`](client/src/features/resumeBuilder/components/TailorSidebars.tsx) | `/api/resumes/:id/tailor-chat` | `resumes`, `job_contexts` | Gemini | [tailorChatService.ts](server/src/modules/resumes/tailorChatService.ts) |
| In-app calendar | Yes | [`CalendarPanel`](client/src/features/calendar/components/CalendarPanel.tsx), [`useCalendarEvents`](client/src/features/calendar/hooks/useCalendarEvents.ts) | `/api/calendar-events` | `calendar_events` | — | [calendarEventService.ts](server/src/modules/calendarEvents/calendarEventService.ts) |
| Interview conflict detection | Yes | `InterviewMovePrompt`, [`conflicts.ts`](client/src/features/calendar/conflicts.ts) | `/api/google-calendar/check-conflicts` | `calendar_events` | Google FreeBusy | [conflictService.ts](server/src/modules/googleCalendar/conflictService.ts) |
| Google Calendar sync | Yes | [`GoogleConnect`](client/src/features/calendar/components/GoogleConnect.tsx), [`useGoogleCalendar`](client/src/features/calendar/hooks/useGoogleCalendar.ts) | `/api/google-calendar/*` | `google_calendar_connections`, `google_calendar_event_links`, `calendar_events`, `applications` | Google OAuth + Calendar API | [googleSyncService.ts](server/src/modules/googleCalendar/googleSyncService.ts), [googleOAuthService.ts](server/src/modules/googleCalendar/googleOAuthService.ts) |
| Analytics dashboard | Yes | [`AnalyticsDashboard`](client/src/features/analytics/components/AnalyticsDashboard.tsx) | reuses `/api/applications` | `applications` | — | AnalyticsDashboard.tsx |
| Browser extension clipper | Yes | [`popup.ts`](client/extension/src/popup.ts), [`contentScript.ts`](client/extension/src/contentScript.ts) | deep-link only | — | — | extension/src/* |
| Health check | No | — | `/api/health` | — | — | [healthRoutes.ts](server/src/modules/health/healthRoutes.ts) |
| AI governance (system) | No | — | wraps all AI | `ai_match_verdicts` | Gemini | [aiGateway.ts](server/src/modules/ai/aiGateway.ts), [aiRetryService.ts](server/src/modules/ai/aiRetryService.ts) |
| CI/CD + git hooks | No | — | GitHub Actions | — | Supabase CLI | [ci.yml](.github/workflows/ci.yml) |

---

## 5. Deep Feature Traces

Flagship features are traced in full; secondary features are traced compactly. Every trace has:
Simple → Technical → **Code-path hierarchy** (nested list, hyperlinked) → Edge cases → Coverage
confidence.

> **How to read a trace:** the "Code path" is a flat chain — one step per line, linked by a `↓` arrow —
> read straight down from the user's action to the returned result. A file link sits inline on the step
> that lives in that file. Where the path **branches** (a condition, a cache hit/miss, an error type),
> the options appear as a short two-line list right at that point, then a single `↓` continues once the
> branches rejoin.

---

### 5.1 Authentication & Session

**Simple.** You sign up (confirm via email), sign in, and the app remembers you until you sign out.
Everything else is hidden until you're in.

**Technical.** Auth is entirely **client-side Supabase**. The server never issues tokens — it validates
them: `requireAuth` → `getUserFromAccessToken` → `supabaseAuth.auth.getUser(token)`, attaching
`{id,email}`. DB writes use `supabaseAdmin` scoped by `user_id`. Signup fires the `handle_new_user`
trigger to create a `profiles` row.

**Code path — sign in, then an authenticated request (top → bottom)**

🖥️ **UI:** user submits email/password — [`LoginPage.tsx`](client/src/features/auth/components/LoginPage.tsx) `handleSubmit`

↓

☁️ **Supabase Auth:** `signInWithPassword()` — via [`lib/supabase.ts`](client/src/lib/supabase.ts) (browser, anon key)

↓

🪝 **Session gate:** `onAuthStateChange` fires, `setSession()` — [`App.tsx`](client/src/App.tsx)

↓

🌐 **Next API call:** Bearer token attached — [`lib/api.ts`](client/src/lib/api.ts)

↓

🛣️ **Route guard:** parses the `Authorization` header — [`authMiddleware.ts`](server/src/modules/auth/authMiddleware.ts) `requireAuth`

↓

⚙️ **Validate token → user** — [`authService.ts`](server/src/modules/auth/authService.ts) `getUserFromAccessToken`

↓

☁️ **Supabase Auth (server):** `supabaseAuth.auth.getUser(token)` — via [`lib/supabase.ts`](server/src/lib/supabase.ts)

↓

↩️ **Result:** `req.user = {id, email}` is set → the requested controller runs

---

🔁 *One-time, on signup only:* trigger `handle_new_user` inserts a `profiles` row — [`initial_core_schema.sql`](supabase/migrations/20260522093912_initial_core_schema.sql)

Also involved: [`SignUpPage.tsx`](client/src/features/auth/components/SignUpPage.tsx), [`AuthShell.tsx`](client/src/features/auth/components/AuthShell.tsx).

**Edge cases.** Wrong credentials → error in form. Unconfirmed email → `data.session===null` → "check
your email". Expired token mid-session → 401 `ApiError`; **no auto redirect to login**. Rejected token
logged truncated.

**Coverage confidence: High.**

---

### 5.2 Applications CRUD + Kanban Board

**Simple.** Cards in columns by stage; add/edit/delete/drag, filter/sort, automatic deadlines,
slide-out Ghosted panel.

**Technical.** [`useApplications`](client/src/features/applications/hooks/useApplications.ts) owns CRUD;
server [`applicationService.listApplications`](server/src/modules/applications/applicationService.ts)
**joins** `job_contexts` + `documents` to derive `documentCount`, `jobDescription`, analytics. **Quirk:**
DB `job_description` → DTO `notes`; DTO `jobDescription` comes from the JD join. Drag-drop = `@dnd-kit`
with optimistic `statusOverrides` + rollback. Interview/OA drops open a modal first.

**Code path — create an application + side-effects (top → bottom)**

🖥️ **UI:** form submit — [`AddApplicationForm.tsx`](client/src/features/applications/components/AddApplicationForm.tsx)

↓

🪝 **Orchestrator:** interview conflict check first, if status = interview — [`KanbanBoard.tsx`](client/src/features/kanban/components/KanbanBoard.tsx) `handleAdd`

↓

🌐 **API client:** `POST /api/applications` — [`useApplications.ts`](client/src/features/applications/hooks/useApplications.ts) `create`

↓

🛣️ **Route + auth guard** — [`applicationRoutes.ts`](server/src/modules/applications/applicationRoutes.ts)

↓

🎛️ **Controller:** validates the body — [`applicationController.ts`](server/src/modules/applications/applicationController.ts) `createHandler` + [`applicationSchema.ts`](server/src/modules/applications/applicationSchema.ts)

↓

⚙️ **Service:** insert — [`applicationService.ts`](server/src/modules/applications/applicationService.ts) `createApplication`

↓

🗄️ **DB:** `supabaseAdmin.insert(applications)` — [`initial_core_schema.sql`](supabase/migrations/20260522093912_initial_core_schema.sql)

↓

🔁 **Trigger:** materializes a deadline calendar row — [`sync_application_deadline_events.sql`](supabase/migrations/20260613000003_sync_application_deadline_events.sql)

↓

↩️ **Response:** `201 {application}` → hook prepends it to local state

↓

**Two background branches fire from here (neither blocks the other, or the UI):**
- **If the JD is ≥ 50 characters** → 🌐 `analyzeJobContext()` — see [§5.3](#53-jd-analysis-ai-job-description-extraction)
- **If files were dropped on the form** → 🌐 `uploadDocuments()` — see [§5.5](#55-documents-upload--signed-url-download)

Also involved: [`KanbanColumn.tsx`](client/src/features/kanban/components/KanbanColumn.tsx), [`ApplicationCard.tsx`](client/src/features/applications/components/ApplicationCard.tsx), [`deadlineUtils.ts`](client/src/features/applications/deadlineUtils.ts), [`add_ghosted_status.sql`](supabase/migrations/20260612000001_add_ghosted_status.sql).

**Edge cases.** Optimistic override + rollback. Partial post-create failures surface as `submitError`
(app still saved). Local-date overdue comparison. `notes/url/deadline` normalized to `null`.

**Coverage confidence: High.**

---

### 5.3 JD Analysis (AI job-description extraction)

**Simple.** Paste a JD; the AI extracts required/preferred skills, degree, eligibility rules, a
role/industry label, and a summary.

**Technical.** `extractJobContextWithAi` runs a 6-step Gemini prompt (parse model, thinking level),
validated by `jobContextSchema`, with a **model fallback** and a **coverage guard**
(`backfillMissingMustHaves`). Result upserts to `job_contexts` (`status='ready'`). Called in background
after create and on-demand from the JD tab.

**Code path — analyse a job description (top → bottom)**

🖥️ **UI:** "Analyse" click (or auto-fired right after create) — [`ApplicationJobContextTab.tsx`](client/src/features/applications/components/ApplicationJobContextTab.tsx)

↓

🪝 [`useJobContext.ts`](client/src/features/applications/hooks/useJobContext.ts) `analyzeJob`

↓

🌐 `POST /api/job-contexts/:appId` — `analyzeJobContext()`

↓

🛣️ **Route + auth guard** — [`jobContextRoutes.ts`](server/src/modules/jobContexts/jobContextRoutes.ts)

↓

🎛️ **Controller:** validates body — [`jobContextController.ts`](server/src/modules/jobContexts/jobContextController.ts) `analyzeJobContextHandler` + [`jobContextSchema.ts`](server/src/modules/jobContexts/jobContextSchema.ts)

↓

⚙️ **Service:** ownership check, then extract — [`jobContextService.ts`](server/src/modules/jobContexts/jobContextService.ts) `analyzeJobDescription`

↓

🤖 6-step reasoning prompt — [`jobContextAiService.ts`](server/src/modules/ai/jobContextAiService.ts) `extractJobContextWithAi`

↓

☁️ Governed call to the **parse model** — [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) `generateContentGoverned` (retries handled by [`aiRetryService.ts`](server/src/modules/ai/aiRetryService.ts))

↓

**Does the parse-model call ultimately succeed?**
- **Yes (immediately, or after retry)** → continue below
- **No — a transient (non-quota) failure survives every retry** → fall back once to `GEMINI_MODEL`, then continue below with that result

↓

🧩 Parse + validate JSON — [`aiJsonService.ts`](server/src/modules/ai/aiJsonService.ts) `parseAiJson` → `parseAiResponse(jobContextSchema)`

↓

🧩 Coverage guard — `backfillMissingMustHaves()` rebuilds any must-have category the extractor silently dropped

↓

🗄️ `supabaseAdmin.upsert(job_contexts, status='ready')` — [`create_job_contexts.sql`](supabase/migrations/20260601000003_create_job_contexts.sql)

↓

↩️ `{jobContext}` returned → tab renders skills / eligibility / summary

**Edge cases.** LLM `null` optionals coerced (else whole parse 500s). Shape mismatch → `AiFormatError`
→ 502. Quota surfaced honestly (fallback only for transient). JD must be ≥ 50 chars.

**Coverage confidence: High.**

---

### 5.4 AI Résumé↔JD Fit Scoring (flagship)

**Simple.** Pick a résumé + a target job. The app grades each requirement met/partial/missing, shows an
overall % with an explainable breakdown, lists missing must-haves and weak spots, and separates
self-confirm eligibility. Editing re-scores; the score only moves when relevant text changes.

**Technical.** `matchAnalysisHandler` → `llmJudgeMatch`: compile requirements (weights, eligibility
drop, hallucination guard, degree coalesce) → per-requirement **cache** (`ai_match_verdicts`) → one
**Gemini judge** call for misses → guards (`preserveMetVerdicts`, `preserveGapVerdicts`, `groundVerdicts`,
`capDurationBoundedVerdicts`) → `scoreFromVerdicts` (apportion 100 marks). The client builds the UI
view-model and debounces re-scores.

**Code path — score a résumé against a job (top → bottom)**

🖥️ **UI:** pick résumé + target job — [`AIResumeBuilderPage.tsx`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) `runAnalysis`

↓

🌐 `POST /api/resumes/:id/match-analysis`

↓

🛣️ **Route + auth guard** — [`resumeRoutes.ts`](server/src/modules/resumes/resumeRoutes.ts)

↓

🎛️ **Controller:** validates body — [`resumeController.ts`](server/src/modules/resumes/resumeController.ts) `matchAnalysisHandler`

↓

🗄️ Load + verify ownership — `getResume` ([`resumeService.ts`](server/src/modules/resumes/resumeService.ts)) + `getJobContextForApplication` ([`jobContextService.ts`](server/src/modules/jobContexts/jobContextService.ts)); the job context must be `ready`

↓

⚙️ [`llmMatchService.ts`](server/src/modules/resumes/llmMatchService.ts) `llmJudgeMatch`

↓

🧩 Compile requirements — weights, eligibility drop, hallucination guard, degree coalesce — [`matchService.ts`](server/src/modules/resumes/matchService.ts) `compileRequirements` (uses [`eligibility.ts`](server/src/lib/eligibility.ts), [`skillNormalize.ts`](server/src/lib/skillNormalize.ts))

↓

🗄️ Per-requirement cache lookup — `requirementCacheKeys()` → `loadVerdict()` from `ai_match_verdicts` ([`add_verdict_cache.sql`](supabase/migrations/20260617000002_add_verdict_cache.sql))

↓

**Is this requirement's verdict cached?**
- **Cache MISS (one or more requirements)** → one batched call, `callJudge()` → [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) → **Gemini judge** (temp 0)
- **Cache HIT** → reuse the stored verdict, no AI call

↓

🧩 Regression guards, in order — `preserveMetVerdicts` → `preserveGapVerdicts`

↓

🗄️ Persist post-guard verdicts + mirror-write to `ai_match_verdicts`

↓

🧩 Deterministic backstops — `groundVerdicts` (evidence must be real) → `capDurationBoundedVerdicts` (a duration-bundled met is capped to partial)

↓

⚙️ `scoreFromVerdicts()` — collapse alternative groups, apply the **user ledger**, apportion 100 marks by weight, assign a band

↓

↩️ `{analysis}` returned to the client

↓

🧩 [`scoringViewModel.ts`](client/src/features/resumeBuilder/scoringViewModel.ts) `buildScoringViewModel` — client-side transform

↓

🖥️ [`ScoreReport.tsx`](client/src/features/resumeBuilder/components/ScoreReport.tsx) renders the breakdown, gaps, and eligibility panel

Shared contract (hand-synced, not generated): [`types.ts`](client/src/features/resumeBuilder/types.ts) (client) ↔ [`matchService.ts`](server/src/modules/resumes/matchService.ts) (server).

**Edge cases.** No scorable requirements → 0 + note. Ungraded stragglers → `ungradedCount`. Judge JSON
drift repaired; truncation retried. Daily quota → 429 `ai_daily_quota` (UI hides "Try again"). Stability
via cache projection + regression guards; `forceRescore` is the escape hatch.

**Coverage confidence: High.** Model-dependent verdict quality by design.

---

### 5.5 Documents (upload + signed-URL download)

**Simple.** Attach files to an application; stored privately; viewed via short-lived links.

**Technical.** Multer buffers → private `application-documents` **Storage** bucket at
`{userId}/{appId}/{uuid}-{name}`; metadata in `documents`; a **1-hour signed URL** returned (browser
never sees the path). Ownership-gated; delete removes object then row.

**Code path — upload documents (top → bottom)**

🖥️ [`ApplicationDocumentsSection.tsx`](client/src/features/applications/components/ApplicationDocumentsSection.tsx) / [`DocumentUploadSection.tsx`](client/src/features/applications/components/DocumentUploadSection.tsx)

↓

🪝 [`useDocuments.ts`](client/src/features/applications/hooks/useDocuments.ts) `upload`

↓

🌐 `POST /api/documents/:appId` (multipart) — [`lib/api.ts`](client/src/lib/api.ts) `apiUpload`

↓

🛣️ **Route + auth guard** + `multer.array("files")` — [`documentRoutes.ts`](server/src/modules/documents/documentRoutes.ts)

↓

🎛️ [`documentController.ts`](server/src/modules/documents/documentController.ts) `uploadDocumentsHandler`

↓

⚙️ [`documentService.ts`](server/src/modules/documents/documentService.ts) `uploadDocument`

↓

🗄️ `assertApplicationOwned`

↓

🗄️ Storage: upload the buffer to the private `application-documents` bucket

↓

🗄️ Insert the `documents` metadata row — [`create_documents.sql`](supabase/migrations/20260601000005_create_documents.sql)

↓

🗄️ `createSignedUrl` (1 hour expiry)

↓

↩️ `201 {documents: [{url}]}` → hook appends to state

**Edge cases.** MIME allowlist; 10 MB/file, 10 files. Row-insert failure → orphan object cleanup.
Signed URLs expire in 1h. Delete ownership-scoped on object + row.

**Coverage confidence: High.**

---

### 5.6 Résumé Library CRUD + Résumé Parsing

**Simple.** A library of structured résumés. Create by **uploading a PDF** (AI parses it) or from
scratch, then edit and preview.

**Technical.** CRUD on `resumes` (jsonb `resume_json`), `user_id`-scoped, `resumeJsonSchema`-validated.
**Parsing** is stateless: `POST /api/resumes/parse` sends the PDF **natively** to Gemini, normalizes
(UUIDs, `isIncluded`), returns JSON for review; client then `createResume` to persist.

**Code path — create a résumé from a PDF (top → bottom)**

🖥️ [`CreateResumeModal.tsx`](client/src/features/resumes/components/CreateResumeModal.tsx) — upload PDF (opened from [`ResumeLibraryPage.tsx`](client/src/features/resumes/components/ResumeLibraryPage.tsx))

↓

🌐 `POST /api/resumes/parse` (multipart) — [`useResume.ts`](client/src/features/resumes/hooks/useResume.ts) `parseResume`

↓

🛣️ **Route + auth guard** + multer — [`resumeRoutes.ts`](server/src/modules/resumes/resumeRoutes.ts) `/parse`

↓

🎛️ [`resumeController.ts`](server/src/modules/resumes/resumeController.ts) `parseResumeHandler`

↓

🤖 [`resumeParseAiService.ts`](server/src/modules/ai/resumeParseAiService.ts) `parseResumeWithAi`

↓

☁️ Governed call, PDF sent **natively** — [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) `generateContentGoverned` → Gemini

↓

🧩 Normalize + validate — `normalizeResumeJson` → `parseAiResponse(resumeJsonSchema)` ([`resumeSchema.ts`](server/src/modules/resumes/resumeSchema.ts), [`resumeTypes.ts`](server/src/modules/resumes/resumeTypes.ts))

↓

↩️ `{resumeJson}` returned — **not yet persisted** — user reviews it

↓

🪝 On confirm: `POST /api/resumes` — [`useResumes.ts`](client/src/features/resumes/hooks/useResumes.ts) `createResume`

↓

🎛️ [`resumeController.ts`](server/src/modules/resumes/resumeController.ts) `createResumeHandler`

↓

⚙️ [`resumeService.ts`](server/src/modules/resumes/resumeService.ts) `createResume`

↓

🗄️ Insert the `resumes` row — [`create_resumes.sql`](supabase/migrations/20260601000001_create_resumes.sql)

↓

🖥️ Opens [`ResumeEditor.tsx`](client/src/features/resumes/components/ResumeEditor.tsx) / [`ResumePreview.tsx`](client/src/features/resumes/components/ResumePreview.tsx) via [`ResumeDetailPage.tsx`](client/src/features/resumes/components/ResumeDetailPage.tsx)

**Edge cases.** Parse accepts PDF/text only, 10 MB, 1 file; empty → 400. **`resume_versions` table
exists but has no server code** (unused). `jspdf`/`html2canvas` declared but **unused**.

**Coverage confidence: High.**

---

### 5.7 AI Tailoring Chat + Apply / Draft / Re-score

**Simple.** For a weak section, a chat assistant suggests truthful rewrites that raise your score — and
refuses to invent tools (it asks instead). Apply a suggestion; it edits a live draft and the score
updates.

**Technical.** `tailorChat` (general model, temp 0.3) groups weak spots by résumé line, formats per
section, and enforces ASK-OR-SUGGEST, placeholder-drop, and dropped-weak-spot re-questioning. Client
applies to a draft and debounces a re-score (5.4). Nothing persists until "Save to résumé".

**Code path — one tailoring turn, then apply (top → bottom)**

🖥️ [`TailorSidebars.tsx`](client/src/features/resumeBuilder/components/TailorSidebars.tsx) `TailorPanel` — user sends a chat message

↓

🪝 [`AIResumeBuilderPage.tsx`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) `onChatSend` — `POST /api/resumes/:id/tailor-chat`

↓

🛣️ **Route + auth guard** — [`resumeRoutes.ts`](server/src/modules/resumes/resumeRoutes.ts)

↓

🎛️ Loads résumé + job context — [`resumeController.ts`](server/src/modules/resumes/resumeController.ts) `tailorChatHandler`

↓

⚙️ [`tailorChatService.ts`](server/src/modules/resumes/tailorChatService.ts) `tailorChat`

↓

🧩 Group weak spots by résumé line — `groupTargetsByEvidence` → `buildWeakSpotBlock`

↓

☁️ [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) → Gemini (temp 0.3)

↓

🧩 Validate — `parseAiResponse(chatSchema)`

↓

🧩 Determinism guards — enforce ASK-OR-SUGGEST, drop placeholder text, `appendDroppedWeakSpotQuestions`

↓

↩️ `{reply, suggestions}` returned to the chat panel

↓

🖥️ User clicks **Apply** on a suggestion

↓

🪝 `onApplySuggestion` → `applySuggestionToResume(draft)` — mutates the live draft

↓

🪝 `scheduleRescore()` → debounced `runAnalysis` — see [§5.4](#54-ai-résumé↔jd-fit-scoring-flagship)

↓

🖥️ User clicks **Save to résumé** → `persistDraft` → `PATCH /api/resumes/:id` — [`useResume.ts`](client/src/features/resumes/hooks/useResume.ts) `save`

Also involved: [`ResumeSectionsPanel.tsx`](client/src/features/resumeBuilder/components/ResumeSectionsPanel.tsx), [`ResumePreviewPane.tsx`](client/src/features/resumeBuilder/components/ResumePreviewPane.tsx).

**Edge cases.** Ask + suggest in one turn is impossible (server-enforced). Placeholder templates
dropped. Co-located siblings re-questioned. Rejected reqs excluded from targets.

**Coverage confidence: High.**

---

### 5.8 User Truth Ledger ("I have this / I don't")

**Simple.** Override the AI's verdict for a requirement. Overrides win while you work but reset on
reload (your résumé still needs the real evidence).

**Technical.** **Session-only.** Client holds the ledger, sends `userLedger` each re-score; server
`ledgerToMap` + `scoreFromVerdicts` treat it as final authority. The persistence table was added then
**dropped** on purpose.

**Code path — toggle a verdict (top → bottom)**

🖥️ [`ScoreReport.tsx`](client/src/features/resumeBuilder/components/ScoreReport.tsx) — user clicks "I have this" / "Not mine" on a requirement

↓

🪝 [`AIResumeBuilderPage.tsx`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) `submitVerdict` — updates the in-memory `ledger`

↓

🪝 Calls `runAnalysis({ledger, priorVerdicts})` — `POST /api/resumes/:id/match-analysis`

↓

🎛️ [`resumeController.ts`](server/src/modules/resumes/resumeController.ts) `matchAnalysisHandler` → [`matchLedgerService.ts`](server/src/modules/resumes/matchLedgerService.ts) `ledgerToMap`

↓

⚙️ [`llmMatchService.ts`](server/src/modules/resumes/llmMatchService.ts) `buildGroups` / `scoreFromVerdicts` — the ledger overrides the judge: accept → met, reject → missing

↓

↩️ Re-scored `{analysis}` returned — the résumé text is unchanged, so this is all cache hits (no new AI call)

Ledger persistence history: added in [this migration](supabase/migrations/20260622000001_create_resume_match_ledgers.sql), then intentionally [dropped](supabase/migrations/20260710000001_drop_resume_match_ledgers.sql) once the design settled on session-only.

**Edge cases.** Lost on reload (intended). Accept-anywhere wins a group; reject forces missing.

**Coverage confidence: High.**

---

### 5.9 In-app Calendar (deadlines / interviews / manual)

**Simple.** A sidebar calendar shows deadlines (auto), interviews, and manual events, coloured by
status.

**Technical.** CRUD on `calendar_events`. **Deadlines are materialized by a DB trigger** (not the API).
Deleting an event with a `googleEventId` also removes the Google copy.

**Code path A — a deadline appears automatically (top → bottom)**

🗄️ `applications.deadline` / `company` / `role` changes on an existing row

↓

🔁 Trigger fires — [`sync_application_deadline_events.sql`](supabase/migrations/20260613000003_sync_application_deadline_events.sql) `sync_application_deadline_event`

↓

🗄️ Upserts a `calendar_events` row with `event_type='deadline'` — [`create_calendar_events.sql`](supabase/migrations/20260611000001_create_calendar_events.sql)

↓

🪝 Next poll/refresh picks it up — [`useCalendarEvents.ts`](client/src/features/calendar/hooks/useCalendarEvents.ts) `refresh`

↓

🖥️ [`CalendarPanel.tsx`](client/src/features/calendar/components/CalendarPanel.tsx) renders it, coloured by application status

---

**Code path B — user creates a manual event (top → bottom)**

🖥️ [`CalendarPanel.tsx`](client/src/features/calendar/components/CalendarPanel.tsx) — manual "add event"

↓

🪝 [`useCalendarEvents.ts`](client/src/features/calendar/hooks/useCalendarEvents.ts) `create` — `POST /api/calendar-events`

↓

🛣️ **Route + auth guard** — [`calendarEventRoutes.ts`](server/src/modules/calendarEvents/calendarEventRoutes.ts)

↓

🎛️ [`calendarEventController.ts`](server/src/modules/calendarEvents/calendarEventController.ts) `createHandler`

↓

⚙️ [`calendarEventService.ts`](server/src/modules/calendarEvents/calendarEventService.ts) `createCalendarEvent` (+ [`calendarEventSchema.ts`](server/src/modules/calendarEvents/calendarEventSchema.ts))

↓

🗄️ Insert the `calendar_events` row

↓

🖥️ [`CalendarPanel.tsx`](client/src/features/calendar/components/CalendarPanel.tsx) renders it (grid: [`CalendarMonthGrid.tsx`](client/src/features/calendar/components/CalendarMonthGrid.tsx); details: [`EventDetailsModal.tsx`](client/src/features/calendar/components/EventDetailsModal.tsx))

---

**Code path C — user deletes an event (top → bottom)**

🖥️ User deletes an event

↓

🎛️ [`calendarEventController.ts`](server/src/modules/calendarEvents/calendarEventController.ts) `deleteHandler` — reads the row first, then deletes it

↓

**Did the deleted row have a `googleEventId`?**
- **Yes** → ☁️ [`googleSyncService.ts`](server/src/modules/googleCalendar/googleSyncService.ts) `deleteGoogleEvent` removes the Google copy too
- **No** → nothing further to do

Also involved: [`eventColors.ts`](client/src/features/calendar/eventColors.ts), [`dateUtils.ts`](client/src/features/calendar/dateUtils.ts).

**Edge cases.** One deadline row per app (partial unique index). Interview writes ordered before
deadline clears to avoid refetch races.

**Coverage confidence: High.**

---

### 5.10 Interview Conflict Detection

**Simple.** Scheduling an interview warns of clashes with your in-app events and your personal Google
calendar — never blocks.

**Technical.** `checkConflicts` tests the window against timed `calendar_events` and Google **FreeBusy**
on `primary` (busy blocks only). Pure interval math in `conflictUtils`. `googleChecked=false` when not
connected.

**Code path — check a proposed interview time (top → bottom)**

🖥️ `InterviewMovePrompt` / the Add-Edit form proposes a time

↓

🌐 [`conflicts.ts`](client/src/features/calendar/conflicts.ts) `checkInterviewConflicts` — `POST /api/google-calendar/check-conflicts`

↓

🛣️ **Route + auth guard** — [`googleCalendarRoutes.ts`](server/src/modules/googleCalendar/googleCalendarRoutes.ts)

↓

🎛️ [`googleCalendarController.ts`](server/src/modules/googleCalendar/googleCalendarController.ts) `checkConflictsHandler`

↓

⚙️ [`conflictService.ts`](server/src/modules/googleCalendar/conflictService.ts) `checkConflicts` runs two checks (both feed the same result):
- 🗄️ **In-app:** load the user's timed `calendar_events` → [`conflictUtils.ts`](server/src/modules/googleCalendar/conflictUtils.ts) `findOverlaps` (+ [unit test](server/src/modules/googleCalendar/conflictUtils.test.ts))
- ☁️ **Google:** [`googleConnectionService.ts`](server/src/modules/googleCalendar/googleConnectionService.ts) `getAccessContext` → [`googleOAuthService.ts`](server/src/modules/googleCalendar/googleOAuthService.ts) `queryFreeBusy(primary)` → `findOverlaps` again

↓

↩️ `{conflicts, googleChecked}` returned

↓

🖥️ UI offers: "Schedule anyway" / "Keep in-app only" / "Change time"

**Edge cases.** Advisory only. Any Google failure → app-only. Touching edges are not clashes.
`excludeEventId` avoids self-clash on reschedule.

**Coverage confidence: High.**

---

### 5.11 Google Calendar Integration (OAuth + Sync)

**Simple.** Optionally connect Google. The app creates a dedicated "InternshipTracker" calendar and
pushes deadlines (all-day) + confirmed interviews (timed). Minimal scopes: it can only touch that
calendar and only read free/busy on your personal one.

**Technical.** Consent (`state` nonce → user, in-memory) → **callback** (unauthenticated) exchanges the
code, creates the calendar, stores an **AES-256-GCM-encrypted refresh token** in a backend-only table,
reconciles. **Sync** uses pure planners then pushes; stale events are re-created; a dead token surfaces
as `expired`.

**Code path — Phase 1: connect (top → bottom)**

🖥️ [`GoogleConnect.tsx`](client/src/features/calendar/components/GoogleConnect.tsx) — user clicks "Connect"

↓

🪝 [`useGoogleCalendar.ts`](client/src/features/calendar/hooks/useGoogleCalendar.ts) `connect` — `POST /api/google-calendar/connect`

↓

🎛️ [`googleCalendarController.ts`](server/src/modules/googleCalendar/googleCalendarController.ts) `connectHandler` — [`oauthState.ts`](server/src/modules/googleCalendar/oauthState.ts) `createState` + [`googleOAuthService.ts`](server/src/modules/googleCalendar/googleOAuthService.ts) `buildAuthUrl`

↓

☁️ Browser redirects to Google's consent screen

↓

🎛️ Google redirects back to `GET /api/google-calendar/callback` — **unauthenticated**, since this is a browser redirect from Google, not an app request

↓

🧩 [`oauthState.ts`](server/src/modules/googleCalendar/oauthState.ts) `consumeState` maps the state nonce back to the app's `userId`

↓

☁️ [`googleOAuthService.ts`](server/src/modules/googleCalendar/googleOAuthService.ts) `exchangeCodeForTokens` → `createAppCalendar` (the dedicated "InternshipTracker" calendar)

↓

🗄️ [`googleConnectionService.ts`](server/src/modules/googleCalendar/googleConnectionService.ts) `saveConnection` — refresh token encrypted via [`tokenCrypto.ts`](server/src/lib/tokenCrypto.ts) before it touches the DB ([`create_google_calendar_connections.sql`](supabase/migrations/20260613000001_create_google_calendar_connections.sql)); stale event links cleared

↓

⚙️ [`conflictService.ts`](server/src/modules/googleCalendar/conflictService.ts) `reconcileOnConnect` — flags any pre-existing interview that clashes with the user's personal Google calendar

↓

↩️ Browser redirected back to the app: `…/?google=connected`

---

**Code path — Phase 2: sync (top → bottom)**

🪝 [`useGoogleCalendar.ts`](client/src/features/calendar/hooks/useGoogleCalendar.ts) `sync` (called after connecting, or periodically) — `POST /api/google-calendar/sync`

↓

⚙️ [`googleSyncService.ts`](server/src/modules/googleCalendar/googleSyncService.ts) `syncGoogleCalendar`

↓

🗄️ [`googleConnectionService.ts`](server/src/modules/googleCalendar/googleConnectionService.ts) `getAccessContext` — refreshes the access token from the encrypted refresh token

↓

🧩 Pure planners decide what needs to change — `planDeadlineSync` (reads `applications` + [`create_google_calendar_event_links.sql`](supabase/migrations/20260613000002_create_google_calendar_event_links.sql)) and `planInterviewSync` (reads `calendar_events`) — both unit-[tested](server/src/modules/googleCalendar/googleSyncService.test.ts)

↓

☁️ [`googleOAuthService.ts`](server/src/modules/googleCalendar/googleOAuthService.ts) — insert/patch/delete the actual Google events per the plan

↓

🗄️ Update `google_calendar_event_links` and `calendar_events.google_event_id` to match

↓

↩️ `{pushed, updated, removed, expired}` returned to the UI

**Edge cases.** Callback intentionally unauthenticated. No refresh token → `?google=norefresh`. Dead
token → `expired`. Stale Google event → re-create. `oauthState` is **in-memory (single-instance only)**.
Needs `GOOGLE_*` + `TOKEN_ENCRYPTION_KEY` or returns 503.

**Coverage confidence: High.**

---

### 5.12 Kanban Status Flows (Interview / OA / Ghosted / Overdue) + Auto-deadlines

**Simple.** Dragging a card to **Interview** asks you to schedule (with conflict check); to **OA** asks
for a deadline; wishlist/applied get **automatic deadlines** (+7 / +21 days). Overdue cards can be
bulk-moved to **Ghosted**.

**Technical.** All in [`KanbanBoard.tsx`](client/src/features/kanban/components/KanbanBoard.tsx).
`handleDragEnd` intercepts `interview`/`oa` drops into `pendingInterviewApp`/`pendingOaApp` modals;
others apply optimistically with rollback. `getAutomaticDeadline`
([`deadlineUtils.ts`](client/src/features/applications/deadlineUtils.ts)) sets wishlist +7 / applied +21
(local calendar days, unit-tested). Overdue detection uses local-date compare; `OverdueMovePrompt`
batch-PATCHes to `ghosted`.

**Code path — drag a card to a new status (top → bottom)**

🖥️ User drags a card (`@dnd-kit`) and drops it on a column — [`KanbanBoard.tsx`](client/src/features/kanban/components/KanbanBoard.tsx) `handleDragEnd`

↓

**Which column did they drop it on?**
- **"Interview"** → `InterviewMovePrompt` (pick a time) → conflict check ([§5.10](#510-interview-conflict-detection)) → `confirmInterviewMove` creates/patches the `calendar_events` interview row → `update(status='interview', deadline=null)`
- **"OA"** → `OaMovePrompt` (pick an OA deadline) → `confirmOaMove` → `update(status='oa', deadline)`
- **Any other column** → optimistic `statusOverride` set immediately + [`deadlineUtils.ts`](client/src/features/applications/deadlineUtils.ts) `getAutomaticDeadline` (+7 / +21 days, unit-[tested](client/tests/deadlineUtils.test.ts)) → `update(status, deadline)`

↓ *(all three branches rejoin here)*

🌐 [`useApplications.ts`](client/src/features/applications/hooks/useApplications.ts) `update` — `PATCH /api/applications/:id`

↓

⚙️ [`applicationService.ts`](server/src/modules/applications/applicationService.ts) `updateApplication` → DB update (+ the deadline trigger from [§5.9](#59-in-app-calendar-deadlines--interviews--manual))

↓

↩️ **On error:** rolls back to the prior status/deadline; the optimistic override is cleared either way

**Edge cases.** "Change date & time" returns to the form with nothing half-created. Calendar writes
ordered before deadline changes (avoid refetch resurrecting deleted events). Batch overdue move reports
per-app failures.

**Coverage confidence: High.**

---

### 5.13 Analytics Dashboard

**Simple.** A dashboard of your pipeline: status funnel, interview/offer rates, and a treemap by
role/industry/platform.

**Technical.** **Pure client-side aggregation** — no dedicated API. `KanbanBoard` passes the current
`applications` (which already carry `roleCategory`/`industry` derived server-side from the JD analytics
classification) into `AnalyticsDashboard`, which computes counts/percentages/treemap locally.

**Code path — open analytics (top → bottom)**

🖥️ [`KanbanBoard.tsx`](client/src/features/kanban/components/KanbanBoard.tsx) — user clicks "Analytics"

↓

🪝 `refresh()` fetches the latest applications

↓

🪝 `onOpenAnalytics(applications)` → [`App.tsx`](client/src/App.tsx) `setMainView('analytics')`

↓

🖥️ [`AnalyticsDashboard.tsx`](client/src/features/analytics/components/AnalyticsDashboard.tsx) receives the applications as a prop

↓

🧩 Client-only aggregation — `countByStatus`, `percent`, treemap grouping by role/industry/platform

↓

🖥️ Renders the status funnel, interview/offer rates, and treemap

Data source: `roleCategory`/`industry` on each application are derived server-side from the JD analytics classification — see [`applicationService.ts`](server/src/modules/applications/applicationService.ts).

**Edge cases.** Reflects only the loaded applications (a `refresh()` runs on open). No persistence of
analytics; recomputed each render.

**Coverage confidence: High.**

---

### 5.14 Browser Extension (Job Clipper → deep-link prefill)

**Simple.** On a job posting, click the extension; it reads the page and opens InternshipTracker with
the "Add application" form pre-filled.

**Technical.** MV3. The popup injects the content script, which extracts fields (JSON-LD `JobPosting`,
per-platform selectors for LinkedIn/JobStreet/MyCareersFuture/Indeed/Greenhouse/Lever/Ashby/Workday/
Google Careers/InternSG, then `<meta>` fallback). The background opens/reuses a `localhost:3000` tab
with query params. `getInitialAddPrefill()` in `KanbanBoard` reads those params and opens the form.

**Code path — clip a job (top → bottom)**

🖥️ User opens the extension popup on a job posting — [`popup.ts`](client/extension/src/popup.ts) / [`popup.html`](client/extension/popup.html)

↓

🧩 `scripting.executeScript` injects the content script

↓

🧩 [`contentScript.ts`](client/extension/src/contentScript.ts) `extractJobData` — tries JSON-LD `JobPosting`, then per-platform CSS selectors, then `<meta>` tags

↓

↩️ Extracted fields returned to the popup, which renders them for review

↓

🖥️ User clicks "Track Job"

↓

🧩 [`background.ts`](client/extension/src/background.ts) handles `OPEN_TRACKER` → `buildTrackerUrl`

↓

☁️ Opens (or reuses) a `localhost:3000` tab with the fields as query params

↓

🧩 [`KanbanBoard.tsx`](client/src/features/kanban/components/KanbanBoard.tsx) `getInitialAddPrefill` reads those query params on load

↓

🖥️ `AddApplicationForm` opens pre-filled

Permissions declared in [`manifest.json`](client/extension/manifest.json) (MV3).

**Edge cases.** Retries extraction up to 5× (SPA pages mutate late). Tracker base URL hardcoded to
`http://localhost:3000/` (not production-ready). Only-URL result is flagged in the popup.

**Coverage confidence: High.**

---

### 5.15 AI Governance Layer (serialize · space · retry · quota classification)

**Simple.** A shared traffic-controller wraps every AI call so the free Gemini tier isn't overrun, and
turns raw failures into clear, actionable messages.

**Technical.** [`aiGateway.generateContentGoverned`](server/src/modules/ai/aiGateway.ts) **serializes**
all calls on one promise queue and **spaces** consecutive same-model calls by `GEMINI_MIN_SPACING_MS`;
the SDK client caps each call with an explicit timeout and disables its hidden internal retry.
[`withAiRetry`](server/src/modules/ai/aiRetryService.ts) classifies failures into a closed set of codes
(`ai_daily_quota`, `ai_minute_quota`, `ai_overloaded`, `ai_timeout`, `ai_upstream`, `ai_bad_response`,
`ai_unknown`) → each maps to an HTTP status + user message. Per-minute limits wait & retry once;
per-day fails fast; transient 5xx use a short backoff ladder.

**Code path — any governed AI call (top → bottom)**

🤖 A caller — one of [`jobContextAiService.ts`](server/src/modules/ai/jobContextAiService.ts), [`resumeParseAiService.ts`](server/src/modules/ai/resumeParseAiService.ts), [`llmMatchService.ts`](server/src/modules/resumes/llmMatchService.ts), [`tailorChatService.ts`](server/src/modules/resumes/tailorChatService.ts) — calls the gateway

↓

🧩 [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) `generateContentGoverned` — enqueues on **one global promise queue** (serializes every AI call in the process)

↓

🧩 Waits out `GEMINI_MIN_SPACING_MS` since the last call to this same model ([`config/env.ts`](server/src/config/env.ts), [`thinkingLevel.ts`](server/src/modules/ai/thinkingLevel.ts))

↓

☁️ Calls Gemini `generateContent` (explicit timeout, the SDK's own internal retry disabled)

↓

**What happens?**
- **Succeeds** → response text returned straight to the caller (skip the rest of this chain)
- **Timeout / network stall** → [`aiRetryService.ts`](server/src/modules/ai/aiRetryService.ts) `withAiRetry` retries once quickly, then throws `AiServiceError("ai_timeout")`
- **HTTP 429, per-minute limit** → waits the API's suggested delay, retries once, then throws `AiServiceError("ai_minute_quota")`
- **HTTP 429, per-day exhausted (or `limit:0`)** → fails fast, no retry — `AiServiceError("ai_daily_quota")` (won't recover until reset)
- **5xx / "overloaded"** → short backoff ladder, then `AiServiceError("ai_overloaded")` or `"ai_upstream"`

↓ *(every failure branch above converges here)*

🎛️ [`app.ts`](server/src/app.ts) central error handler maps the code to an HTTP status

↓

🌐 [`lib/api.ts`](client/src/lib/api.ts) surfaces `ApiError.code` → the UI picks the right message and call-to-action

JSON validation on the response side goes through [`aiJsonService.ts`](server/src/modules/ai/aiJsonService.ts) (`parseAiJson`, `parseAiResponse`, `AiFormatError`) — a shape mismatch is classified as an AI failure, not a client error.

**Edge cases.** SDK strips status on some 429/504 → matched by message text. Queue never poisoned by a
failed task. Daily quota is terminal (won't recover until reset).

**Coverage confidence: High.**

---

### 5.16 Health Check

**Simple.** A liveness endpoint for uptime checks.

**Technical.** Unauthenticated `GET /api/health` → `{ok, service, timestamp}`.

**Code path (top → bottom)**

☁️ `GET /api/health`

↓

🛣️ [`healthRoutes.ts`](server/src/modules/health/healthRoutes.ts), mounted in [`app.ts`](server/src/app.ts)

↓

↩️ `{ok: true, service, timestamp}`

**Coverage confidence: High.**

---

### 5.17 CI/CD + Git Hooks

**Simple.** On every PR, CI lints/typechecks/builds and boots Supabase to verify migrations. Merges to
`main` push migrations to the hosted DB. Pulling locally auto-installs deps + applies migrations.

**Technical.** Two independent workflows plus a Husky hook — three separate trigger paths that don't
call each other, shown one after another below.

**Code path 1 — pull request / push to main (top → bottom)**

PR opened, or push to `main`

↓

[`ci.yml`](.github/workflows/ci.yml) runs `npm run install:all` ([`package.json`](package.json))

↓

**Runs two things off this same install:** lint the client + typecheck the server + build the client (with dummy `VITE_*` envs); **and** `supabase start` boots the local stack and applies every migration, to verify they apply cleanly

---

**Code path 2 — push to main, migrations changed (top → bottom)**

Push to `main` where `supabase/migrations/**` changed

↓

[`deploy-supabase-migrations.yml`](.github/workflows/deploy-supabase-migrations.yml) runs `supabase link`

↓

`supabase db push` — applies pending migrations to the **hosted** database

---

**Code path 3 — local `git pull` / merge (top → bottom)**

Developer runs `git pull` (or any merge)

↓

[`.husky/post-merge`](.husky/post-merge) fires

↓

**If a lockfile changed:** runs `npm run install:all` — **and separately, if `supabase/migrations/**` changed:** runs `supabase migration up` against the local DB

**Edge cases.** Deploy needs 3 secrets. CI path-filtered (doc-only PRs skip the Supabase boot).

**Coverage confidence: High.**

---

## 6. Overall System Design

### Simple explanation

- **Frontend** (React) draws the board, the résumé workbench, the calendar, and analytics; holds the
  logged-in session; and talks to the backend for anything involving the database or AI.
- **Backend** (Express) is the trusted middle: it checks who you are on every request, does all
  database work with a privileged key, and is the **only** place that talks to Gemini.
- **Supabase** stores everything (users, applications, résumés, job analyses, documents, calendar,
  Google connections, the AI verdict cache) and enforces per-user isolation with Row-Level Security.
- **Gemini** does the language work: reading job descriptions, parsing résumés, judging fit, and
  writing tailoring suggestions.
- A **Chrome extension** is an optional on-ramp that pre-fills the add form from a job page.

Your actions flow **UI → hook → backend API → service → (DB and/or Gemini) → back to the UI**.

### Technical architecture

- **Frameworks:** React 19 + Vite 8 + TypeScript (strict), Tailwind v4, `@dnd-kit`; Express 4 + Zod +
  multer + `@google/genai`; Supabase (Postgres/Auth/Storage).
- **Frontend architecture:** feature-sliced (`features/<domain>/{components,hooks,types}`); view routing
  by `useState` in [`App.tsx`](client/src/App.tsx) (no router lib); one CRUD hook per domain over a
  single [`lib/api.ts`](client/src/lib/api.ts) fetch wrapper that injects the Bearer token and normalizes
  errors into `ApiError.code`.
- **Backend architecture:** per-domain module = `routes` (+ `requireAuth`) → `controller` (Zod parse) →
  `service` (DB via `supabaseAdmin`) → `types/schema`; a **central error handler** maps `ZodError`/
  `AiFormatError`/`AiServiceError` to honest HTTP statuses.
- **Auth/session:** Supabase client-side; server validates the JWT per request and re-scopes every query
  by `user_id`; RLS is the second line of defense (service-role bypasses it, so app-level scoping is
  primary for backend queries).
- **AI architecture:** three model buckets ([`config/env.ts`](server/src/config/env.ts)) behind one
  serialized/spaced [gateway](server/src/modules/ai/aiGateway.ts) + [retry/quota layer](server/src/modules/ai/aiRetryService.ts);
  the scorer memoizes per-requirement verdicts in `ai_match_verdicts`.
- **Deployment/build:** client `tsc -b && vite build`; server `tsc` → `node dist`; migrations pushed by
  GitHub Actions. Dev = `concurrently` client(3000)+server(8000).
- **Config:** client `VITE_*`; server Zod-validated env (Supabase keys, Gemini models/thinking/timeout,
  Google OAuth, `TOKEN_ENCRYPTION_KEY`).

---

## 7. System Architecture Diagram (top → bottom)

**Layer 1 — 🖥️ React + Vite client (port 3000)**

[`App.tsx`](client/src/App.tsx) (session gate + view switch)

↓

Four feature areas, all siblings under `App.tsx`: **Kanban/Applications**, **AI Résumé Builder**, **Calendar + Google connect**, **Analytics**

↓

feature hooks (one CRUD hook per domain)

↓

[`lib/api.ts`](client/src/lib/api.ts) (Bearer token + `ApiError`)

*Also feeding into `App.tsx` directly:* 🧩 the Chrome extension (deep-link prefill) and ☁️ Supabase Auth (client-side session).

↓ *every request crosses here as* **HTTPS + Bearer token** ↓

**Layer 2 — 🛣️ Express server (port 8000)**

`requireAuth` (validates the JWT against ☁️ Supabase Auth)

↓

routers: `applications`, `resumes`, `job-contexts`, `documents`, `calendar-events`, `google-calendar`, `health`

↓

services (business logic, one module per domain)

↓

AI gateway + retry/quota layer

*From the services layer, three external connections fan out:*
- 🗄️ **Supabase Postgres** (RLS-protected, accessed via the service-role key)
- 🗄️ **Supabase Storage** — the `application-documents` bucket
- ☁️ **Google Calendar** — OAuth + Calendar API + FreeBusy

*From the AI gateway specifically:*
- ☁️ **Google Gemini** — every call is governed (serialized, spaced, retried)

**Layer 3 — 🔁 GitHub Actions (independent of the request path above)**

`ci.yml` (lint / typecheck / build / migrations check) and the deploy workflow (`supabase db push`) both run outside the live request path; the deploy workflow writes directly to 🗄️ Supabase Postgres.

---

## 8. Data Flow Diagram — résumé fit score (top → bottom)

🖥️ User input: résumé draft + target job

↓

🪝 Client state: `draft`, `ledger`, `priorVerdicts`

↓

🌐 `POST /api/resumes/:id/match-analysis` (Bearer token)

↓

🛣️ `requireAuth` validates the JWT

↓

⚙️ Load résumé + `job_context` (service-role client, user-scoped)

↓

🧩 Compile requirements + eligibility (fully deterministic — no AI here)

↓

🗄️ Read the `ai_match_verdicts` cache

↓

**Any cache misses?**
- **Yes** → ☁️ one governed Gemini judge call covers every miss
- **No** → reuse the cached verdicts as-is

↓

🧩 Guards + grounding + duration cap (applied either way)

↓

🗄️ Persist verdicts (cache stays warm for next time)

↓

⚙️ Score: apportion 100 marks by weight, assign a band

↓

↩️ `MatchAnalysis` JSON returned

↓

🧩 `buildScoringViewModel` (client-side transform)

↓

🖥️ `ScoreReport` renders the breakdown + gaps

---

## 9. Database / Schema Design

**Tables & ownership.** Every user table has `user_id → auth.users` and RLS `auth.uid() = user_id`
(select/insert/update/delete) — **except** `ai_match_verdicts` (shared, authenticated read/write; no
PII) and the two Google tables (**RLS enabled, no policies → backend-only**). `updated_at` is bumped by
the shared `set_updated_at` trigger.

| Table | Key columns | Used by feature | CRUD by |
|---|---|---|---|
| `profiles` | `id→auth.users`, `full_name` | Auth (auto-created) | trigger `handle_new_user` |
| `applications` | `company, role, platform, url, status, job_description, deadline` | Applications, Kanban, Analytics | applicationService (C/R/U/D) |
| `activity_events` | `application_id, kind, payload` | Status audit log | trigger `log_application_status_change` (insert) |
| `job_contexts` | `application_id (unique), source_text, context_json, status, confidence` | JD analysis, scoring | jobContextService (upsert/read) |
| `resumes` | `title, resume_json, source_document_id` | Résumé CRUD, scoring, tailoring | resumeService (C/R/U/D) |
| `resume_versions` | `base_resume_id, application_id, match_score, resume_json` | **Unused** (no server code) | — |
| `documents` | `application_id, file_name, storage_path, mime_type` | Documents | documentService (C/R/D) + Storage |
| `calendar_events` | `application_id, event_type, starts_at, status, google_event_id, needs_review` | Calendar, interviews, sync | calendarEventService + trigger + sync |
| `google_calendar_connections` | `user_id (pk), refresh_token_encrypted, calendar_id` | Google sync | googleConnectionService (backend-only) |
| `google_calendar_event_links` | `application_id, google_event_id, synced_deadline` | Google deadline sync | googleSyncService (backend-only) |
| `ai_match_verdicts` | `hash (pk), verdict jsonb` | Fit-score cache | llmMatchService (upsert/read) |

**Deadline unification.** `applications.deadline` is canonical; trigger
[`sync_application_deadline_event`](supabase/migrations/20260613000003_sync_application_deadline_events.sql)
materializes a `calendar_events` deadline row (partial unique index: one per app). The Google path still
reads `applications.deadline` + `google_calendar_event_links` (no FK there, so it can clean up orphaned
Google events after an app is deleted).

**Entity relationships** (each line is "parent → child", one relationship per line, grouped by parent):

`auth.users` (the Supabase-managed user table) is the root owner of:
- `profiles` — exactly one per user
- `applications` — many per user
- `resumes` — many per user
- `calendar_events` — many per user
- `google_calendar_connections` — at most one per user

`applications` is in turn the parent of:
- `job_contexts` — at most one per application (the JD analysis)
- `documents` — many per application (attachments)
- `activity_events` — many per application (status-change audit log)
- `calendar_events` — at most one **deadline** row per application
- `google_calendar_event_links` — many per application (synced-deadline tracking; no FK, deliberately, so a deleted application can still be cleaned up on the Google side)

`resumes` is the parent of:
- `resume_versions` — many per résumé (**unused** — no server code reads or writes this table)

`ai_match_verdicts` is a standalone cache table, keyed by a content hash rather than a foreign key — it references résumé/JD *content*, not a `resumes` row, so it has no formal relationship to any other table.

Migrations in order: [core](supabase/migrations/20260522093912_initial_core_schema.sql) ·
[resumes](supabase/migrations/20260601000001_create_resumes.sql) ·
[resume_versions](supabase/migrations/20260601000002_create_resume_versions.sql) ·
[job_contexts](supabase/migrations/20260601000003_create_job_contexts.sql) ·
[ai_tailoring_runs](supabase/migrations/20260601000004_create_ai_tailoring_runs.sql) ·
[documents](supabase/migrations/20260601000005_create_documents.sql) ·
[calendar_events](supabase/migrations/20260611000001_create_calendar_events.sql) ·
[ghosted](supabase/migrations/20260612000001_add_ghosted_status.sql) ·
[google connections](supabase/migrations/20260613000001_create_google_calendar_connections.sql) ·
[google links](supabase/migrations/20260613000002_create_google_calendar_event_links.sql) ·
[deadline sync](supabase/migrations/20260613000003_sync_application_deadline_events.sql) ·
[verdict cache](supabase/migrations/20260617000002_add_verdict_cache.sql) ·
[match ledgers (added)](supabase/migrations/20260622000001_create_resume_match_ledgers.sql) ·
[drop embeddings](supabase/migrations/20260624000001_drop_match_embeddings.sql) ·
[drop ledgers](supabase/migrations/20260710000001_drop_resume_match_ledgers.sql).

> Note: `ai_tailoring_runs` (an accept/reject audit table) exists but has **no server code** — unused.

---

## 10. Dependency Map

| Source File | Depends On | Used By | Feature(s) |
|---|---|---|---|
| [`App.tsx`](client/src/App.tsx) | `supabase`, feature pages | `main.tsx` | Session, routing |
| [`lib/api.ts`](client/src/lib/api.ts) | `VITE_API_URL` | every hook | All backend calls |
| [`useApplications.ts`](client/src/features/applications/hooks/useApplications.ts) | `lib/api` | `KanbanBoard`, `AIResumeBuilderPage` | Applications |
| [`KanbanBoard.tsx`](client/src/features/kanban/components/KanbanBoard.tsx) | `useApplications`, `useCalendarEvents`, `conflicts`, `deadlineUtils` | `App.tsx` | Board, drag, calendar, interviews |
| [`AIResumeBuilderPage.tsx`](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | `useResume(s)`, `useApplications`, `useJobContext`, `scoringViewModel`, `lib/api` | `App.tsx` | Scoring + tailoring |
| [`scoringViewModel.ts`](client/src/features/resumeBuilder/scoringViewModel.ts) | `types.ts` | `AIResumeBuilderPage`, `ScoreReport` | Scoring UI |
| [`app.ts`](server/src/app.ts) | all routers, error classes | `server.ts` | HTTP surface |
| [`requireAuth`](server/src/modules/auth/authMiddleware.ts) | `authService`, `supabaseAuth` | every protected router | Auth |
| [`llmMatchService.ts`](server/src/modules/resumes/llmMatchService.ts) | `matchService`, `aiGateway`, `aiRetryService`, `supabaseAdmin` | `resumeController` | Fit scoring |
| [`matchService.ts`](server/src/modules/resumes/matchService.ts) | `eligibility`, `skillNormalize`, `jobContextTypes` | `llmMatchService` | Requirement compile |
| [`aiGateway.ts`](server/src/modules/ai/aiGateway.ts) | `@google/genai`, `env` | all AI services | AI governance |
| [`aiRetryService.ts`](server/src/modules/ai/aiRetryService.ts) | — | all AI services, `app.ts` | Retry/quota |
| [`googleSyncService.ts`](server/src/modules/googleCalendar/googleSyncService.ts) | `googleOAuthService`, `googleConnectionService`, `conflictUtils`, `supabaseAdmin` | `googleCalendarController`, `calendarEventController` | Google sync |
| [`lib/supabase.ts` (server)](server/src/lib/supabase.ts) | `env` | every service + `authService` | DB access |

**Frontend → backend endpoint map** (each hook talks to exactly one endpoint family):

- `useApplications` → `/api/applications`
- `useCalendarEvents` → `/api/calendar-events`
- `useJobContext` → `/api/job-contexts/:appId`
- `useDocuments` → `/api/documents/:appId`
- `useResume` / `useResumes` → `/api/resumes` (plus `/parse`, `/:id/match-analysis`, `/:id/tailor-chat`)
- `useGoogleCalendar` + `conflicts.ts` → `/api/google-calendar/*`

---

## 11. Feature-to-File Coverage Matrix

| Feature | Page/Component | Hook | API Client | Backend Route | Backend Service | DB Tables | External |
|---|---|---|---|---|---|---|---|
| Auth | [LoginPage](client/src/features/auth/components/LoginPage.tsx)/[App](client/src/App.tsx) | — | [lib/api](client/src/lib/api.ts) | [authMiddleware](server/src/modules/auth/authMiddleware.ts) | [authService](server/src/modules/auth/authService.ts) | `profiles` | Supabase Auth |
| Applications | [KanbanBoard](client/src/features/kanban/components/KanbanBoard.tsx) | [useApplications](client/src/features/applications/hooks/useApplications.ts) | [lib/api](client/src/lib/api.ts) | [applicationRoutes](server/src/modules/applications/applicationRoutes.ts) | [applicationService](server/src/modules/applications/applicationService.ts) | `applications`,`activity_events` | — |
| JD analysis | [ApplicationJobContextTab](client/src/features/applications/components/ApplicationJobContextTab.tsx) | [useJobContext](client/src/features/applications/hooks/useJobContext.ts) | [lib/api](client/src/lib/api.ts) | [jobContextRoutes](server/src/modules/jobContexts/jobContextRoutes.ts) | [jobContextService](server/src/modules/jobContexts/jobContextService.ts)+[jobContextAiService](server/src/modules/ai/jobContextAiService.ts) | `job_contexts` | Gemini |
| Documents | [ApplicationDocumentsSection](client/src/features/applications/components/ApplicationDocumentsSection.tsx) | [useDocuments](client/src/features/applications/hooks/useDocuments.ts) | [apiUpload](client/src/lib/api.ts) | [documentRoutes](server/src/modules/documents/documentRoutes.ts) | [documentService](server/src/modules/documents/documentService.ts) | `documents`+Storage | Storage |
| Résumé CRUD/parse | [ResumeLibraryPage](client/src/features/resumes/components/ResumeLibraryPage.tsx)/[ResumeEditor](client/src/features/resumes/components/ResumeEditor.tsx) | [useResumes](client/src/features/resumes/hooks/useResumes.ts)/[useResume](client/src/features/resumes/hooks/useResume.ts) | [lib/api](client/src/lib/api.ts) | [resumeRoutes](server/src/modules/resumes/resumeRoutes.ts) | [resumeService](server/src/modules/resumes/resumeService.ts)+[resumeParseAiService](server/src/modules/ai/resumeParseAiService.ts) | `resumes` | Gemini |
| Fit scoring | [AIResumeBuilderPage](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx)/[ScoreReport](client/src/features/resumeBuilder/components/ScoreReport.tsx) | — (page state) | [lib/api](client/src/lib/api.ts) | [resumeRoutes](server/src/modules/resumes/resumeRoutes.ts) | [llmMatchService](server/src/modules/resumes/llmMatchService.ts)+[matchService](server/src/modules/resumes/matchService.ts) | `ai_match_verdicts`,`resumes`,`job_contexts` | Gemini |
| Tailoring chat | [TailorSidebars](client/src/features/resumeBuilder/components/TailorSidebars.tsx) | — | [lib/api](client/src/lib/api.ts) | [resumeRoutes](server/src/modules/resumes/resumeRoutes.ts) | [tailorChatService](server/src/modules/resumes/tailorChatService.ts) | `resumes`,`job_contexts` | Gemini |
| Calendar | [CalendarPanel](client/src/features/calendar/components/CalendarPanel.tsx) | [useCalendarEvents](client/src/features/calendar/hooks/useCalendarEvents.ts) | [lib/api](client/src/lib/api.ts) | [calendarEventRoutes](server/src/modules/calendarEvents/calendarEventRoutes.ts) | [calendarEventService](server/src/modules/calendarEvents/calendarEventService.ts) | `calendar_events` | — |
| Conflicts | [KanbanBoard](client/src/features/kanban/components/KanbanBoard.tsx) | [conflicts](client/src/features/calendar/conflicts.ts) | [lib/api](client/src/lib/api.ts) | [googleCalendarRoutes](server/src/modules/googleCalendar/googleCalendarRoutes.ts) | [conflictService](server/src/modules/googleCalendar/conflictService.ts) | `calendar_events` | Google FreeBusy |
| Google sync | [GoogleConnect](client/src/features/calendar/components/GoogleConnect.tsx) | [useGoogleCalendar](client/src/features/calendar/hooks/useGoogleCalendar.ts) | [lib/api](client/src/lib/api.ts) | [googleCalendarRoutes](server/src/modules/googleCalendar/googleCalendarRoutes.ts) | [googleSyncService](server/src/modules/googleCalendar/googleSyncService.ts)+[googleOAuthService](server/src/modules/googleCalendar/googleOAuthService.ts) | `google_calendar_connections`,`_event_links` | Google Calendar |
| Analytics | [AnalyticsDashboard](client/src/features/analytics/components/AnalyticsDashboard.tsx) | (reuses useApplications) | — | — | — | `applications` | — |
| Extension | [popup](client/extension/src/popup.ts)/[content](client/extension/src/contentScript.ts) | — | deep-link | — | — | — | — |

---

## 12. File-to-Feature Coverage Matrix (key files)

| File | Feature(s) Supported | Main Responsibility | Critical? |
|---|---|---|---|
| [App.tsx](client/src/App.tsx) | All | Session gate + view routing | Yes |
| [lib/api.ts](client/src/lib/api.ts) | All backend | Fetch wrapper + error codes | Yes |
| [KanbanBoard.tsx](client/src/features/kanban/components/KanbanBoard.tsx) | Applications, drag flows, calendar, interviews, extension prefill | Board orchestration | Yes |
| [AIResumeBuilderPage.tsx](client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx) | Scoring, tailoring, ledger, draft | Workbench orchestration | Yes |
| [scoringViewModel.ts](client/src/features/resumeBuilder/scoringViewModel.ts) | Fit scoring UI | Analysis → UI model | Yes |
| [app.ts](server/src/app.ts) | All API | Routing + error handler | Yes |
| [config/env.ts](server/src/config/env.ts) | All | Validated config | Yes |
| [authMiddleware.ts](server/src/modules/auth/authMiddleware.ts) | All protected | Token gate | Yes |
| [lib/supabase.ts (server)](server/src/lib/supabase.ts) | All DB | Two clients | Yes |
| [llmMatchService.ts](server/src/modules/resumes/llmMatchService.ts) | Fit scoring | Judge + cache + guards + score | Yes |
| [matchService.ts](server/src/modules/resumes/matchService.ts) | Fit scoring | Requirement compile + weights | Yes |
| [jobContextAiService.ts](server/src/modules/ai/jobContextAiService.ts) | JD analysis | Extraction prompt + backfill | Yes |
| [tailorChatService.ts](server/src/modules/resumes/tailorChatService.ts) | Tailoring | Chat + honesty guards | Yes |
| [aiGateway.ts](server/src/modules/ai/aiGateway.ts)/[aiRetryService.ts](server/src/modules/ai/aiRetryService.ts) | All AI | Governance + quota classification | Yes |
| [googleSyncService.ts](server/src/modules/googleCalendar/googleSyncService.ts) | Google sync | Reconcile deadlines/interviews | Med |
| [tokenCrypto.ts](server/src/lib/tokenCrypto.ts) | Google sync | Encrypt refresh token | Yes (security) |
| [eligibility.ts](server/src/lib/eligibility.ts)/[skillNormalize.ts](server/src/lib/skillNormalize.ts) | Fit scoring | Knockouts + canonical keys | Med |
| [features/documents/*](client/src/features/documents/) | — | **Dead code** (standalone library) | No |

---

## 13. Gaps, Risks, Unknowns

1. **Server `.env.example` is wrong/misleading.** [`server/.env.example`](server/.env.example) lists
   client-style `VITE_*` vars and `GEMINI_*`, but [`config/env.ts`](server/src/config/env.ts) actually
   **requires** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (boot crashes without
   them) and optionally `GOOGLE_*` / `TOKEN_ENCRYPTION_KEY`. [`CLAUDE.md`](CLAUDE.md) documents yet a
   third naming (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`). **These three sources disagree.**
2. **Dead code:** [`client/src/features/documents/`](client/src/features/documents/) (DocumentLibrary,
   DocumentCard, sampleDocuments, etc.) is **imported nowhere** — a parallel, sample-driven "Document
   Library" that never shipped. The live doc feature is `ApplicationDocumentsSection`.
3. **Unused schema:** `resume_versions` and `ai_tailoring_runs` tables exist but have **no server
   routes/services**. Résumé versioning and AI-suggestion audit are not implemented.
4. **Unused dependencies:** `jspdf` + `html2canvas` are declared in [`client/package.json`](client/package.json)
   but not referenced — résumé PDF export is **not implemented**.
5. **In-memory OAuth state** ([`oauthState.ts`](server/src/modules/googleCalendar/oauthState.ts)) — fine
   for single-instance dev; a multi-instance deploy would drop `state` and break the connect flow.
6. **Hardcoded extension target** — [`background.ts`](client/extension/src/background.ts) points at
   `http://localhost:3000/`; not production-ready.
7. **No auto-logout on 401** — an expired token errors individual calls until `onAuthStateChange` fires.
8. **Client/server `MatchAnalysis` contract is hand-synced** ([client types](client/src/features/resumeBuilder/types.ts)
   ↔ [matchService](server/src/modules/resumes/matchService.ts)); drift is silent.
9. **AI cost/latency is model- and quota-dependent** — a single "analyse" chains several serialized
   Gemini calls; free-tier per-day limits are a real failure mode (handled, but user-visible).
10. **Weak spots handled but fragile:** JD/résumé parsing depends on strict-but-repaired LLM JSON; the
    coverage/hallucination guards mitigate but cannot fully eliminate extraction misses.
11. **RLS vs service-role:** backend uses the service-role key (bypasses RLS), so **app-level `user_id`
    scoping is the real access control** for backend queries — every service does this, but it's a
    manual invariant, not enforced by the DB for those paths.
12. **Testing is thin:** only [deadlineUtils](client/tests/deadlineUtils.test.ts),
    [conflictUtils](server/src/modules/googleCalendar/conflictUtils.test.ts),
    [googleSyncService](server/src/modules/googleCalendar/googleSyncService.test.ts). The scoring engine
    (the highest-risk code) has **no automated tests** despite being pure and testable.

---

## 14. Final Mental Model

**From the user's seat.** Sign in → land on a Kanban board of internships. Drag a card to Interview and
schedule it (the app warns of calendar clashes). Paste a job description on a card and the AI distills it
into requirements. Upload a résumé PDF and the AI structures it. Open the **Resume fit Analysis**, pick
the résumé + job, and get a stable, explainable score with met/partial/missing requirements, missing
must-haves, and self-confirm eligibility checks. Chat your way through weak sections — the assistant
suggests truthful rewrites (or asks when it can't), you apply them, and the score updates live. Connect
Google Calendar to mirror deadlines and interviews. Watch your pipeline in Analytics. Clip jobs from the
browser with the extension.

**From the developer's seat.** The client is a thin, feature-sliced React app with one CRUD hook per
domain and no router — [`App.tsx`](client/src/App.tsx) swaps views by state, and every request rides
[`lib/api.ts`](client/src/lib/api.ts) with a Bearer token. The server is a disciplined
routes→controller→service stack where [`requireAuth`](server/src/modules/auth/authMiddleware.ts) proves
identity and `supabaseAdmin` does user-scoped DB work. **All intelligence lives server-side**: JD
extraction, résumé parsing, the fit judge, and tailoring, all funneled through one
[governed Gemini gateway](server/src/modules/ai/aiGateway.ts) with quota-aware retries. The scoring
engine ([`llmMatchService`](server/src/modules/resumes/llmMatchService.ts) +
[`matchService`](server/src/modules/resumes/matchService.ts)) is the intellectual core — a single LLM
judge wrapped in determinism guards, a marks-out-of-100 scheme, and a verdict cache so the score is
**stable, explainable, and free-tier-survivable**. Supabase holds everything under RLS; two Google
tables are backend-only with an encrypted refresh token; a DB trigger keeps deadlines mirrored into the
calendar. The riskiest edges are config drift (three disagreeing env docs), a few unused
tables/deps/components, and thin tests around the very engine that matters most.

---

*End of document. Generated from a full read of all 188 tracked files.*
