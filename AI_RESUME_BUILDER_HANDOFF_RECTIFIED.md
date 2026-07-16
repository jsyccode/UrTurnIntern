# AI Resume Builder Rectified Implementation Handoff

> ⚠️ **HISTORICAL — SUPERSEDED. Do not treat the code snippets below as the current design.**
> This was a point-in-time *implementation plan* captured before the JD pipeline gained its
> atomic-`requirements` extractor and `analyticsClassification`, so its `JobContext` shape is
> outdated. In particular, the `resumeSignalsWanted`, `tailoringStrategy`, `responsibilities`, and
> `softSkillKeywords` fields shown here were later **removed** as unused (nothing reads them);
> `technicalKeywords` was kept (tailoring + scoring fallback still use it). For the live design see
> [docs/jd-scoring-tailoring-architecture.md](InternshipTracker/docs/jd-scoring-tailoring-architecture.md)
> and [docs/jd-scoring-tailoring-code-interaction.md](InternshipTracker/docs/jd-scoring-tailoring-code-interaction.md);
> for the current field set, the source of truth is
> [server/src/modules/jobContexts/jobContextSchema.ts](InternshipTracker/server/src/modules/jobContexts/jobContextSchema.ts).

## 0. Purpose of This Rectified Handoff

This document is a **repo-aware** rewrite of `AI_RESUME_BUILDER_HANDOFF.md`. The original handoff's code was written against an imagined version of the project; large parts would not compile or would corrupt the database if applied verbatim.

This file is **documentation to be manually audited and implemented by a human**. It was produced by read-only inspection of the actual repository. **No application source, server source, Supabase migration, or config file was modified while producing this document.** Every fenced code block below is a *proposed* file to add or update — copy it in yourself, phase by phase, and run the checks after each phase.

Two strategic decisions were taken with the repo owner before writing:

1. **Database:** the four pre-existing AI-builder migrations (`20260601000001`–`000004`) are *rewritten in place* to be valid PostgreSQL **and** to match the committed TypeScript types. The original handoff's duplicate `120001`–`4` migrations are **dropped** (they would collide). See [2] and [5.8].
2. **Navigation:** the Documents tab is **replaced** by Resumes, and an AI Resume Builder view is added. The existing auth / login-signup / Kanban behaviour is preserved. See [5].

> Scope note: the original handoff's first section, **"IMPLEMENTATION CODE BY PHASE"** (its PHASE 1–6), is treated as the implementation target. The later duplicated "original" sections were used only for product intent and acceptance criteria.

---

## 1. Repo Inspection Summary

Repository root used for all paths: `InternshipTracker/` (the project lives in a nested `InternshipTracker/InternshipTracker/` folder on disk).

### 1.1 Frontend Architecture Found

- React 19 + Vite + TypeScript. Entry [client/src/main.tsx](InternshipTracker/client/src/main.tsx) → [client/src/App.tsx](InternshipTracker/client/src/App.tsx).
- **Path alias `@/* → ./src/*`** is configured in both [client/tsconfig.app.json](InternshipTracker/client/tsconfig.app.json) and [client/vite.config.ts](InternshipTracker/client/vite.config.ts). All existing imports use `@/...`, not relative `../../..` paths.
- TS compiler is **bundler** mode with **`verbatimModuleSyntax: true`** and **`noUnusedLocals` / `noUnusedParameters: true`**. Consequences: type-only imports **must** use `import type { … }`, and every declared local/param must be used.
- Feature-folder layout: `features/<feature>/components`, `features/<feature>/hooks`, `features/<feature>/types.ts`. Components are PascalCase; hooks are `use*`.
- `App.tsx` renders **one full-screen view at a time** (no shared top tab bar). The "navigation" is the topbar *inside* [KanbanBoard.tsx](InternshipTracker/client/src/features/kanban/components/KanbanBoard.tsx). Auth state drives Login/SignUp vs. the authenticated view.
- Tailwind CSS v4 (`@tailwindcss/vite`). UI primitive `Button` exists (see [1.6]).

### 1.2 Backend Architecture Found

- Express 4 + TypeScript, **ESM** (`"type": "module"`), tsconfig **`module/moduleResolution: NodeNext`**, `strict: true`. Consequence: **every relative import must end in `.js`** (e.g. `import { supabaseAdmin } from "../../lib/supabase.js"`).
- Module layout: `server/src/modules/<module>/<module>{Routes,Controller,Service,Types,Schema}.ts`. See [applications module](InternshipTracker/server/src/modules/applications/).
- Routers are **named exports** (`export const applicationsRouter = Router()`), apply auth once via `router.use(requireAuth)`, and use a local **`wrap()`** helper to cast `Request` → `AuthenticatedRequest` (handlers are typed `AuthenticatedRequest`). See [applicationRoutes.ts](InternshipTracker/server/src/modules/applications/applicationRoutes.ts).
- [app.ts](InternshipTracker/server/src/app.ts) registers routers with `app.use("/api/...", xRouter)` and ends with a **single centralized error handler that already maps `ZodError` → HTTP 400** and otherwise returns `{ error: message }`.
- API responses are **wrapped envelopes**: `{ applications }` (list), `{ application }` (single).
- Validation lives in a separate `*Schema.ts` (Zod), distinct from `*Types.ts` (plain TS). Controllers call `schema.parse(req.body)` and forward errors with `next(err)`.

### 1.3 Supabase/Migration Architecture Found

- [supabase/migrations/20260522093912_initial_core_schema.sql](InternshipTracker/supabase/migrations/20260522093912_initial_core_schema.sql) creates `profiles`, `applications`, `activity_events`, the trigger function **`public.set_updated_at()`**, `handle_new_user()`, and status-change logging. **`set_updated_at()` already exists — reuse it; do not recreate it.**
- `applications` columns: `id, user_id, company, role, platform, url, status (check), job_description, deadline, created_at, updated_at`. (The API exposes `job_description` as the DTO field `notes`.)
- **There is no `documents` or `application_documents` table** anywhere in migrations. [config.toml](InternshipTracker/supabase/config.toml) defines a private *storage bucket* named `documents`, and its comment references a future `documents` table, but that table does not exist. Postgres `major_version = 17`. **(Superseded 2026-06-03:** a `public.documents` table + a private `application-documents` Storage bucket were later added in migration `20260601000005_create_documents.sql` to give per-application document uploads real persistence. See §3.1.**)**
- Four AI-builder migrations already exist (`20260601000001_create_resumes` … `000004_create_ai_tailoring_runs`) plus an **empty** placeholder `20260601120000_add_ai_builder_schema.sql`. The four are **broken and contradictory** — see [1.4] and [2].

### 1.4 Existing Resume/Documents Code Found

- **`client/src/features/resumes/types.ts` already exists** ([link](InternshipTracker/client/src/features/resumes/types.ts)): `ResumeBullet, ResumeContact, ResumeSummary, EducationEntry, ProjectEntry, ExperienceEntry, SkillsInterests, ResumeJson, ResumeDto, ResumeVersionDto`, plus factories `createEmptyResume(contactName)`, `createEmptyResumeBullet`, `createEmptyEducationEntry`, `createEmptyProjectEntry`, `createEmptyExperienceEntry`. **No Zod. No `CreateResumeInput`. No `generateId`.** `createEmptyResume` **requires a name argument**.
- **`server/src/modules/resumes/resumeTypes.ts` already exists** ([link](InternshipTracker/server/src/modules/resumes/resumeTypes.ts)): `ResumeRow, ResumeVersionRow, ResumeDto (no userId), ResumeVersionDto, CreateResumeRequest, UpdateResumeRequest, CreateResumeVersionRequest`, plus `rowToDto`, `versionRowToDto`, factories. **No Zod.**
- These types expect DB columns `resume_json`, `source_document_id` (resumes) and `base_resume_id`, `resume_json`, `target_company`, `target_role`, `match_score` (versions). The pre-existing migrations instead created `content`, `is_default`, `parse_status` (resumes) and `resume_id`, `content`, `version_number` (versions) — i.e. **the committed migrations and the committed types disagree**, and additionally the migrations use **invalid SQL** (`create policy if not exists`, `create trigger if not exists`, and an inline partial `unique (...) where (...)` constraint — none valid in PG17). They cannot have applied cleanly.
- The **Documents** feature is frontend scaffolding only: [features/documents/](InternshipTracker/client/src/features/documents/) (`DocumentLibrary`, `DocumentCard`, `DocumentDetailsModal`, `UploadDropzone`, `sampleDocuments.ts`, `types.ts`). No documents API or table. `App.tsx` currently routes to it. **(Update 2026-06-03:** this standalone mock library is still unlinked from navigation. Separately, a *real* per-application document feature now exists under `features/applications/` + a `documents` server module with Supabase Storage persistence — see §3.1. The mock `features/documents/` files are unrelated to it.**)**
- There is **no** `resumeService/Controller/Routes`, no `jobContexts`/`resumeVersions`/`ai` server module, and no `client/src/features/resumeBuilder/` yet.

### 1.5 Existing Auth/API Patterns Found

- Client API wrapper [client/src/lib/api.ts](InternshipTracker/client/src/lib/api.ts): `api<T>(path, { method?, body?, accessToken })`. **`accessToken` is required**; the wrapper **JSON-stringifies `body` itself** (pass a raw object, never a pre-stringified string); it prefixes `VITE_API_URL`, returns `undefined` for 204, and throws `Error(data.error ?? "…")` on non-2xx.
- Hooks receive `accessToken: string | null`, guard on it, and **unwrap the envelope** (`data.applications`, `data.application`). Pattern: [useApplications.ts](InternshipTracker/client/src/features/applications/hooks/useApplications.ts). The token originates from the Supabase session in `App.tsx` and is threaded down as a prop.
- Browser Supabase client [client/src/lib/supabase.ts](InternshipTracker/client/src/lib/supabase.ts) uses the anon key for auth flows only.
- Server auth: [authMiddleware.ts](InternshipTracker/server/src/modules/auth/authMiddleware.ts) `requireAuth` validates the bearer token via `supabaseAuth.auth.getUser` and attaches `req.user` (`AuthUserDto = { id, email }`) and `req.accessToken`. `AuthenticatedRequest` is in [authRequest.ts](InternshipTracker/server/src/modules/auth/authRequest.ts). Server DB access uses **`supabaseAdmin`** (secret key) from [lib/supabase.ts](InternshipTracker/server/src/lib/supabase.ts), always scoped with `.eq("user_id", userId)`.
- Server env is centralized + Zod-validated in [config/env.ts](InternshipTracker/server/src/config/env.ts): `PORT, CORS_ORIGIN, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY` (+ `GEMINI_API_KEY`, `GEMINI_MODEL` once Phase 1 lands). (CLAUDE.md mentions `SUPABASE_SERVICE_ROLE_KEY` — stale; follow the real code.)

### 1.6 Existing UI Component Patterns Found

- `Button` exists at [components/ui/button.tsx](InternshipTracker/client/src/components/ui/button.tsx), built on `@base-ui/react` + `class-variance-authority`, variants in [button-variants.ts](InternshipTracker/client/src/components/ui/button-variants.ts): variants `default | outline | secondary | ghost | destructive | link`; sizes `default | xs | sm | lg | icon | icon-xs | icon-sm | icon-lg`. The handoff's `variant="default|outline|destructive"` and `size="sm"` are all valid — **only the import path needs fixing to `@/components/ui/button`**. Do **not** re-create a Button.
- `cn` helper at `@/lib/utils`. Modals in the repo are plain `fixed inset-0 …` overlays (see KanbanBoard). Tailwind utility classes throughout.

### 1.7 Dependency Findings

| Dependency | Client | Server | Notes |
|---|---|---|---|
| `@supabase/supabase-js` | ✅ | ✅ | present both sides |
| `zod` | ❌ **not installed** | ✅ `^3.24.2` | **Client code must not import zod.** Existing client resume types are zod-free — keep them so. |
| `@google/genai` | n/a | ✅ `^2.7.0` | Google Gemini SDK. Required for Phases 3–4. See [1.8]. |
| `class-variance-authority`, `clsx`, `tailwind-merge` | ✅ | – | shadcn/Base-UI styling stack present |
| `lucide-react` | ✅ `^1.16.0` | – | icons available if wanted (not required by this plan) |
| shadcn/ui generator (`shadcn`) | ✅ | – | Button already generated under `components/ui` |
| Error middleware | – | ✅ | centralized handler in `app.ts` already maps `ZodError`→400 |

### 1.8 Required Dependency Changes

Do **not** run installs as part of producing this doc. When you implement, you must:

- **Server:** add the Google Gemini SDK. From `server/`:
  ```bash
  npm install @google/genai
  ```
  The AI code in this handoff targets the **`@google/genai`** SDK API (`ai.models.generateContent`, `config.responseMimeType: "application/json"`, `response.text`). Get a free API key from https://aistudio.google.com (no billing required). The original handoff used `openai.messages.create` (the *Anthropic* SDK shape) and the Anthropic response shape `content[0].text` — both wrong; corrected here to the native Gemini pattern.
- **Client:** **no new dependencies.** Specifically, do **not** add `zod` to the client; all client validation here is plain TypeScript.

---

## 2. Handoff Issues Found and Corrections Made

| Original handoff issue | Why it is risky | Rectified approach |
|---|---|---|
| Backend relative imports omit `.js` | Server is `NodeNext` ESM; extension-less relative imports **fail to compile/run** | Every relative import ends in `.js` |
| Routers use `export default` + per-route `requireAuth`, handlers typed `AuthenticatedRequest` passed directly to `router.get` | Type error under `strict`; inconsistent with repo | Named `xRouter`, `router.use(requireAuth)`, `wrap()` cast helper; import with `.js` |
| Controllers each catch `z.ZodError` and return 400 | Duplicates the **existing centralized** handler; inconsistent envelopes | Controllers just `next(err)`; central handler formats Zod + errors |
| Single-item responses returned bare (`res.json(resume)`) | Inconsistent with `{ application }` envelope; breaks client expectations | `{ resume }`, `{ resumes }`, `{ version }`, `{ versions }`, `{ jobContext }`, `{ analysis }`, `{ result }` |
| New type files duplicate existing ones, add Zod + `userId`, rename to `CreateResumeInput` | `resumeTypes.ts` / `resumes/types.ts` **already exist**; client has no zod; DTOs omit `userId` | Reuse existing types; add only `CreateResumeRequest`/`UpdateResumeRequest` to the client types file; import `rowToDto` |
| `createEmptyResume()` called with no arg; `generateId()` referenced | Existing `createEmptyResume(contactName)` requires an arg; `generateId` doesn't exist | Call `createEmptyResume(title)`; use `crypto.randomUUID()` where an id is needed |
| `useResumes` omits `accessToken`, does `body: JSON.stringify(input)` | `api()` requires `accessToken` and stringifies internally → **double-encoded body + 401** | Hook takes `accessToken`; pass raw object `body`; unwrap envelope |
| Frontend imports use relative paths, value-imports for types | Breaks `@/` convention and `verbatimModuleSyntax` | `@/...` alias + `import type` for type-only imports |
| `import { Button } from '../../../components/ui/button'` "may not exist" | It exists; only the path is wrong | `@/components/ui/button` |
| `App.tsx` fully rewritten with `<KanbanBoard session=…/>`, `<LoginPage/>` (no props), top tab bar | Breaks `KanbanBoard`/`LoginPage`/`SignUpPage` prop contracts and the documents/login flow | Targeted edit: extend `MainView`, replace Documents→Resumes, add AI Builder, keep auth + pass `accessToken` |
| Phase 3 edits `ApplicationDetailsModal.tsx`, `ApplicationOverviewTab`, `ApplicationNotesTab` | **None exist** — details are an inline modal in `KanbanBoard` | Integrate a Job Context tab into KanbanBoard's existing `selectedApp` modal |
| `import { OpenAI } from 'openai'` + `openai.messages.create` + `content[0].text` | Anthropic SDK shapes; wrong for the chosen provider | `import { GoogleGenAI } from "@google/genai"`, `ai.models.generateContent`, `response.text`, `responseMimeType: "application/json"` |
| `export type Tailoredu ResponseType` | Literal syntax error (space in identifier) | `TailoringResponseType` |
| Reads `process.env.OPENAI_*` directly | Repo centralizes env; vars not in schema | Add `GEMINI_API_KEY` (optional) + `GEMINI_MODEL` (default) to `env.ts`; AI services use `env` and throw a clear error if the key is missing |
| New migrations `120001`–`4` re-`create table` resumes/etc. | Collide with existing tables of the same name | **Rewrite the existing `000001`–`000004`** in place; add no duplicate migrations |
| Existing migrations use `create policy/trigger if not exists` + inline partial `unique` constraint | Invalid in PG17 → migrations never apply | Rewrite to valid SQL: plain `create policy`, `create trigger`, partial unique via `create unique index … where` only if needed |
| `source_document_id` implied FK to `documents(id)` | No `documents` table exists | Nullable `uuid` column, **no FK**; documented |
| Version DTO adds `userId`; `resumeVersionTypes.ts` duplicated; `z.object({})` for `resumeJson` | `z.object({})` **strips the whole resume**; duplicate type module | Reuse `ResumeVersionDto`; validate `resumeJson` with the shared `resumeJsonSchema` |
| `createVersion` fetches application without `user_id` scope before linking | Cross-user linking / IDOR | Ownership-check **both** base resume and application before insert |
| Two stubs for `ResumeLibraryPage` at different paths | Import ambiguity / duplication | One location: `features/resumes/components/ResumeLibraryPage.tsx`; AI page under `features/resumeBuilder/components/` |
| Several routers mounted on overlapping `/api` + `/api/applications` bases | `requireAuth` double-runs; brittle | Distinct bases: `/api/resumes`, `/api/job-contexts`, `/api/resume-versions` (see [12]) |

### Requires Human Decision

These are surfaced rather than guessed. Recommended option is listed first.

1. **Migration rewrite vs. any already-applied schema.**
   - *Issue:* the four AI-builder migrations are being rewritten in place. This is safe **only if** they were never successfully applied to a database you care about (they can't apply as written, so this is almost certainly true).
   - *Why it matters:* if someone hand-applied a different `resumes`/etc. schema to a shared/remote DB, editing the files won't reconcile that DB.
   - *Options:* (a) **Recommended** — rewrite files, then `npm run supabase:reset` on local (and a fresh reset/redeploy on any remote) so the DB matches the files; (b) write additive `alter table` migrations instead, only if a populated DB must be preserved.
   - *Recommended:* (a). The repo is local-dev stage; reset is cheap and authoritative.
2. **Gemini model + structured outputs.**
   - *Issue:* the exact Gemini model is your choice; the free tier has rate limits but no per-request cost.
   - *Recommendation:* `@google/genai` is installed (`^2.7.0`); set `GEMINI_MODEL` to a JSON-capable model (e.g. `gemini-2.5-flash` for the free tier, `gemini-2.5-pro` for quality). This handoff uses `responseMimeType: "application/json"` + Zod validation, which guarantees valid JSON without a hand-written schema. If you later want a guaranteed *shape*, you can add `responseSchema` to the `config` object (Gemini-native structured output) in addition to the Zod check.
3. **`GEMINI_API_KEY` required vs optional in `env.ts`.**
   - *Recommendation:* keep it **optional** so the server still boots for non-AI work; AI services throw a clear runtime error if it's missing when an AI route is hit. Make it required only once AI is core to your deploy.

---

## 3. Final Target Architecture

```text
Frontend (client/src)
  features/applications/        # existing; + jobContextTypes.ts, hooks/useJobContext.ts,
                                #   components/ApplicationJobContextTab.tsx
  features/resumes/             # existing types.ts (+CreateResumeRequest); hooks/useResumes.ts,
                                #   hooks/useResumeVersions.ts, components/{ResumeLibraryPage,ResumeCard,CreateResumeModal}
  features/resumeBuilder/       # NEW: types.ts, components/{AIResumeBuilderPage,JobMatchAnalysis,
                                #   TailorSectionDrawer,SaveVersionModal,ExportPdfButton,LoadingStates}
  features/kanban/              # existing; topbar nav + selectedApp modal get targeted edits
  App.tsx                       # targeted edit (Documents→Resumes, +AI Builder)

Backend (server/src)
  modules/applications/         # existing, unchanged
  modules/resumes/              # existing resumeTypes.ts; + resumeSchema, resumeService,
                                #   resumeController, resumeRoutes, matchService,
                                #   tailoringSchema, tailoringController, tailoringService
  modules/jobContexts/          # NEW: jobContextTypes, jobContextSchema, jobContextService,
                                #   jobContextController, jobContextRoutes
  modules/resumeVersions/       # NEW: resumeVersionSchema, resumeVersionService,
                                #   resumeVersionController, resumeVersionRoutes
  modules/ai/                   # NEW: jobContextAiService, resumeTailoringAiService
  config/env.ts                 # + GEMINI_API_KEY (optional), GEMINI_MODEL (default)
  app.ts                        # + register resumesRouter, jobContextsRouter, resumeVersionsRouter

Database (supabase/migrations) — rewrite existing files to match the committed TS types
  resumes            (rewrite 20260601000001)
  resume_versions    (rewrite 20260601000002)
  job_contexts       (rewrite 20260601000003)
  ai_tailoring_runs  (rewrite 20260601000004)
```

---

## 4. Manual Implementation Rules

- **Implement one phase at a time** and run the [15] checks before moving on.
- **Copy code manually**; review each file against the existing neighbours before saving.
- **Do not overwrite existing files without reviewing the diff.** Where this doc says "Update", it gives either a full replacement (small files) or a clearly-scoped targeted patch.
- **Preserve existing behaviour** for Applications, Kanban, Auth (and Documents source files, which simply stop being linked).
- **Keep all AI calls server-side.** The frontend never calls Gemini; it calls our Express endpoints.
- **Scope every query by the authenticated `userId`** and ownership-check any linked record before writing it.
- **Reuse the existing API wrapper, Supabase clients, auth middleware, Button, and types.** Do not create parallel copies.
- **Backend imports end in `.js`**; **frontend imports use `@/` + `import type`** for types.
- **All AI output is Zod-validated before use**, and **no AI edit is auto-applied** — the user must accept it.

---

## 5. Phase 1 - Navigation, Types, and Database

### 5.1 Goal

Replace the Documents view with a Resumes view, add an AI Resume Builder view, add the (client-side) Job Context types and (server-side) Job Context types + Zod schema, add Gemini env vars, and **rewrite the four broken AI-builder migrations** so the database matches the committed TypeScript types. End state: the app still builds and runs, with two new (stub) authenticated views reachable from the Kanban topbar, and `npm run supabase:reset` applies cleanly.

### 5.2 Files to Add

- `client/src/features/applications/jobContextTypes.ts`
- `client/src/features/resumes/components/ResumeLibraryPage.tsx` (stub now; full in Phase 2)
- `client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx` (stub now; expanded in Phase 3)
- `server/src/modules/jobContexts/jobContextTypes.ts`
- `server/src/modules/jobContexts/jobContextSchema.ts`

### 5.3 Files to Update

- `client/src/App.tsx` (full replacement below)
- `client/src/features/kanban/components/KanbanBoard.tsx` (targeted nav patch)
- `client/src/features/resumes/types.ts` (add `CreateResumeRequest` / `UpdateResumeRequest`)
- `server/src/config/env.ts` (add Gemini vars)
- `server/.env` and `server/.env.example` (add Gemini vars)
- `supabase/migrations/20260601000001_create_resumes.sql` (rewrite)
- `supabase/migrations/20260601000002_create_resume_versions.sql` (rewrite)
- `supabase/migrations/20260601000003_create_job_contexts.sql` (rewrite)
- `supabase/migrations/20260601000004_create_ai_tailoring_runs.sql` (rewrite)

### 5.4 Existing Files to Reuse

- `client/src/features/resumes/types.ts` and `server/src/modules/resumes/resumeTypes.ts` — already define the full resume model; **do not recreate**.
- `public.set_updated_at()` from the initial migration — reuse in every trigger.
- `client/src/lib/api.ts`, `client/src/lib/supabase.ts`, `server/src/lib/supabase.ts`, `server/src/modules/auth/*`, `client/src/components/ui/button.tsx`.

### 5.5 Step-by-Step Manual Instructions

1. Rewrite the four migration files (5.8), then run `npm run supabase:reset` from the repo root. Confirm a clean apply.
2. Add Gemini vars to `server/src/config/env.ts`, `server/.env`, `server/.env.example`.
3. Add the client + server Job Context type files (5.6) and extend `client/src/features/resumes/types.ts` (5.7).
4. Add the two view stubs (5.6).
5. Replace `App.tsx` (5.7) and apply the `KanbanBoard` nav patch (5.7).
6. `cd client && npm run build` and `cd server && npm run typecheck` — both must pass.

### 5.6 Full Code for Files to Add

```text
File: server/src/modules/jobContexts/jobContextTypes.ts
Action: Add
Phase: 1
Purpose: Plain-TS Job Context model, DB row, API DTO, and row→DTO mapper (mirrors resumeTypes.ts conventions; no Zod here).
Code logic: Defines the shape of every piece of data the job context feature uses. `JobSignal` is one extracted skill or requirement, tagged with a category and importance level. `JobContext` is the full structured output from the AI — an aggregation of signals, a tailoring strategy, and metadata. `JobContextRow` mirrors the Postgres row in snake_case, while `JobContextDto` is the camelCase version the server returns in API responses. `jobContextRowToDto` converts between the two shapes. `createEmptyJobContext` returns a blank structure used before any AI analysis has run.
```

```typescript
// Job Context model: AI-extracted, structured representation of a job posting.
// Plain TS only (Zod lives in jobContextSchema.ts), matching the applications module split.

export type JobSignal = {
  label: string
  category: 'technical' | 'domain' | 'soft_skill' | 'responsibility' | 'qualification' | 'other'
  importance: 'high' | 'medium' | 'low'
  evidence: string
}

export type ResumeSignal = {
  signal: string
  reason: string
  priority: 'high' | 'medium' | 'low'
  evidence: string
}

export type TailoringStrategy = {
  summaryFocus: string[]
  projectFocus: string[]
  experienceFocus: string[]
  skillsToEmphasise: string[]
  skillsToAvoidOveremphasising: string[]
}

export type JobContext = {
  roleSummary: string
  roleCategory:
    | 'frontend' | 'backend' | 'fullstack' | 'data'
    | 'ai_ml' | 'product' | 'operations' | 'other' | 'unknown'
  seniority: 'internship' | 'graduate' | 'junior' | 'unknown'
  responsibilities: JobSignal[]
  requiredSkills: JobSignal[]
  preferredSkills: JobSignal[]
  technicalKeywords: JobSignal[]
  softSkillKeywords: JobSignal[]
  resumeSignalsWanted: ResumeSignal[]
  tailoringStrategy: TailoringStrategy
  confidence: number
  warnings: string[]
}

export type JobContextStatus = 'pending' | 'ready' | 'failed'

// snake_case row as stored in Postgres.
export type JobContextRow = {
  id: string
  user_id: string
  application_id: string
  source_url: string | null
  source_text: string
  context_json: JobContext
  status: JobContextStatus
  confidence: number | null
  error_message: string | null
  created_at: string
  updated_at: string
}

// camelCase DTO for API responses (omits user_id, like ApplicationDto/ResumeDto).
export type JobContextDto = {
  id: string
  applicationId: string
  sourceUrl: string | null
  sourceText: string
  contextJson: JobContext
  status: JobContextStatus
  confidence: number | null
  errorMessage: string | null
  createdAt: string
  updatedAt: string
}

export function jobContextRowToDto(row: JobContextRow): JobContextDto {
  return {
    id: row.id,
    applicationId: row.application_id,
    sourceUrl: row.source_url,
    sourceText: row.source_text,
    contextJson: row.context_json,
    status: row.status,
    confidence: row.confidence,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function createEmptyJobContext(): JobContext {
  return {
    roleSummary: '',
    roleCategory: 'unknown',
    seniority: 'unknown',
    responsibilities: [],
    requiredSkills: [],
    preferredSkills: [],
    technicalKeywords: [],
    softSkillKeywords: [],
    resumeSignalsWanted: [],
    tailoringStrategy: {
      summaryFocus: [],
      projectFocus: [],
      experienceFocus: [],
      skillsToEmphasise: [],
      skillsToAvoidOveremphasising: [],
    },
    confidence: 0,
    warnings: [],
  }
}
```

```text
File: server/src/modules/jobContexts/jobContextSchema.ts
Action: Add
Phase: 1
Purpose: Zod schemas for AI-output validation and the analyze-request body (Zod is a server dependency only).
Code logic: Mirrors every field in `JobContext` from `jobContextTypes.ts` as a Zod schema. When the AI returns a JSON string, `jobContextSchema.parse(parsed)` either succeeds (returning a fully typed `JobContext` object) or throws a `ZodError` — which the central handler in `app.ts` converts to a 400 response. `analyzeJobSchema` validates the HTTP request body sent from the browser: a URL (optional, must be a valid URL format if provided) and the pasted job description (minimum 50 characters to prevent trivially short inputs).
```

```typescript
import { z } from "zod"

export const jobSignalSchema = z.object({
  label: z.string(),
  category: z.enum([
    "technical", "domain", "soft_skill", "responsibility", "qualification", "other",
  ]),
  importance: z.enum(["high", "medium", "low"]),
  evidence: z.string(),
})

export const resumeSignalSchema = z.object({
  signal: z.string(),
  reason: z.string(),
  priority: z.enum(["high", "medium", "low"]),
  evidence: z.string(),
})

export const tailoringStrategySchema = z.object({
  summaryFocus: z.array(z.string()),
  projectFocus: z.array(z.string()),
  experienceFocus: z.array(z.string()),
  skillsToEmphasise: z.array(z.string()),
  skillsToAvoidOveremphasising: z.array(z.string()),
})

// Validates the JSON returned by the AI. Keep in sync with JobContext in jobContextTypes.ts.
export const jobContextSchema = z.object({
  roleSummary: z.string(),
  roleCategory: z.enum([
    "frontend", "backend", "fullstack", "data",
    "ai_ml", "product", "operations", "other", "unknown",
  ]),
  seniority: z.enum(["internship", "graduate", "junior", "unknown"]),
  responsibilities: z.array(jobSignalSchema),
  requiredSkills: z.array(jobSignalSchema),
  preferredSkills: z.array(jobSignalSchema),
  technicalKeywords: z.array(jobSignalSchema),
  softSkillKeywords: z.array(jobSignalSchema),
  resumeSignalsWanted: z.array(resumeSignalSchema),
  tailoringStrategy: tailoringStrategySchema,
  confidence: z.number().min(0).max(1),
  warnings: z.array(z.string()),
})

// Request body for POST /api/job-contexts/:applicationId
export const analyzeJobSchema = z.object({
  sourceUrl: z.string().url().nullish(),
  pastedJobDescription: z.string().min(50, "Job description too short"),
})
```

```text
File: client/src/features/applications/jobContextTypes.ts
Action: Add
Phase: 1
Purpose: Client-side mirror of the Job Context DTO (plain TS, no Zod). Duplicated from the server intentionally because the repo has no shared package.
Code logic: An exact copy of the relevant type definitions from the server's `jobContextTypes.ts`. The browser never needs Zod schemas or database row types — only the `JobContextDto` shape (the API response) and its nested types. This lets the `useJobContext` hook and `ApplicationJobContextTab` component be fully type-checked without importing anything from the server. The file is kept in sync with the server file manually since there is no shared package in this repo.
```

```typescript
// Client mirror of server/src/modules/jobContexts/jobContextTypes.ts.
// Intentional duplication: there is no shared client/server package in this repo
// (the resume types are duplicated the same way). Keep both files in sync.

export type JobSignal = {
  label: string
  category: 'technical' | 'domain' | 'soft_skill' | 'responsibility' | 'qualification' | 'other'
  importance: 'high' | 'medium' | 'low'
  evidence: string
}

export type ResumeSignal = {
  signal: string
  reason: string
  priority: 'high' | 'medium' | 'low'
  evidence: string
}

export type TailoringStrategy = {
  summaryFocus: string[]
  projectFocus: string[]
  experienceFocus: string[]
  skillsToEmphasise: string[]
  skillsToAvoidOveremphasising: string[]
}

export type JobContext = {
  roleSummary: string
  roleCategory:
    | 'frontend' | 'backend' | 'fullstack' | 'data'
    | 'ai_ml' | 'product' | 'operations' | 'other' | 'unknown'
  seniority: 'internship' | 'graduate' | 'junior' | 'unknown'
  responsibilities: JobSignal[]
  requiredSkills: JobSignal[]
  preferredSkills: JobSignal[]
  technicalKeywords: JobSignal[]
  softSkillKeywords: JobSignal[]
  resumeSignalsWanted: ResumeSignal[]
  tailoringStrategy: TailoringStrategy
  confidence: number
  warnings: string[]
}

export type JobContextStatus = 'pending' | 'ready' | 'failed'

export type JobContextDto = {
  id: string
  applicationId: string
  sourceUrl: string | null
  sourceText: string
  contextJson: JobContext
  status: JobContextStatus
  confidence: number | null
  errorMessage: string | null
  createdAt: string
  updatedAt: string
}
```

```text
File: client/src/features/resumes/components/ResumeLibraryPage.tsx
Action: Add (stub; replaced in Phase 2)
Phase: 1
Purpose: Routable Resumes view so App.tsx compiles. Full-screen, with a back affordance matching DocumentLibrary's pattern.
Code logic: A placeholder React component that accepts the same three props (`accessToken`, `onBack`, `onOpenAIBuilder`) the real page will need, so `App.tsx` compiles without errors in Phase 1. The only visible content is a topbar with navigation buttons and a note saying "implemented in Phase 2." It makes no API calls and holds no state. The entire component is replaced in Phase 2.
```

```tsx
interface ResumeLibraryPageProps {
  accessToken: string
  onBack: () => void
  onOpenAIBuilder: () => void
}

export function ResumeLibraryPage({ onBack, onOpenAIBuilder }: ResumeLibraryPageProps) {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <span className="text-sm font-semibold">Resumes</span>
        <div className="flex items-center gap-3">
          <button onClick={onOpenAIBuilder} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
            AI Resume Builder
          </button>
          <button onClick={onBack} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
            Back to Applications
          </button>
        </div>
      </div>
      <div className="p-8">
        <p className="text-sm text-gray-600">Resume library — implemented in Phase 2.</p>
      </div>
    </div>
  )
}
```

```text
File: client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx
Action: Add (stub; expanded in Phase 3)
Phase: 1
Purpose: Routable AI Resume Builder view so App.tsx compiles.
Code logic: Same stub pattern as `ResumeLibraryPage` — a minimal component that accepts its final prop interface (`accessToken`, `onBack`, `onOpenResumes`) so `App.tsx` compiles, renders a topbar with navigation, and shows a placeholder message. It is replaced entirely with the real workspace in Phase 3.
```

```tsx
interface AIResumeBuilderPageProps {
  accessToken: string
  onBack: () => void
  onOpenResumes: () => void
}

export function AIResumeBuilderPage({ onBack, onOpenResumes }: AIResumeBuilderPageProps) {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <span className="text-sm font-semibold">AI Resume Builder</span>
        <div className="flex items-center gap-3">
          <button onClick={onOpenResumes} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
            Resumes
          </button>
          <button onClick={onBack} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
            Back to Applications
          </button>
        </div>
      </div>
      <div className="p-8">
        <p className="text-sm text-gray-600">AI workspace — implemented in Phase 3+.</p>
      </div>
    </div>
  )
}
```

### 5.7 Full Code for Files to Update

```text
File: client/src/App.tsx
Action: Update
Phase: 1
Purpose: Replace the Documents view with Resumes, add the AI Builder view, keep the existing auth/session + login/signup flow, and thread the access token into the new pages.
Code logic: The root component manages two dimensions of state: auth state (`session`) and which main view to show (`mainView`). The `useEffect` on mount calls Supabase to restore any existing session (so you stay logged in after a page refresh) and subscribes to auth state changes (so logging in or out from any tab re-renders the component). If `session` is null, the login or signup form renders. If authenticated, the correct view renders based on `mainView` — `'resumes'`, `'aiResumeBuilder'`, or `'board'` (Kanban). `session.access_token` (a JWT) is passed as `accessToken` into every authenticated view so they can call the server API securely.
Update style: full file replacement
```

```tsx
import './index.css'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { LoginPage } from '@/features/auth/components/LoginPage'
import { SignUpPage } from '@/features/auth/components/SignUpPage'
import { KanbanBoard } from '@/features/kanban/components/KanbanBoard'
import { ResumeLibraryPage } from '@/features/resumes/components/ResumeLibraryPage'
import { AIResumeBuilderPage } from '@/features/resumeBuilder/components/AIResumeBuilderPage'

type AuthView = 'login' | 'signup'
// Documents view removed; Resumes + AI Resume Builder added.
type MainView = 'board' | 'resumes' | 'aiResumeBuilder'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [view, setView] = useState<AuthView>('login')
  const [mainView, setMainView] = useState<MainView>('board')

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoadingSession(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function handleLogout() {
    await supabase.auth.signOut()
  }

  if (loadingSession) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#64748b',
          fontSize: 14,
        }}
      >
        Loading…
      </div>
    )
  }

  if (!session) {
    return view === 'login' ? (
      <LoginPage onSwitchToSignUp={() => setView('signup')} />
    ) : (
      <SignUpPage onSwitchToLogin={() => setView('login')} />
    )
  }

  if (mainView === 'resumes') {
    return (
      <ResumeLibraryPage
        accessToken={session.access_token}
        onBack={() => setMainView('board')}
        onOpenAIBuilder={() => setMainView('aiResumeBuilder')}
      />
    )
  }

  if (mainView === 'aiResumeBuilder') {
    return (
      <AIResumeBuilderPage
        accessToken={session.access_token}
        onBack={() => setMainView('board')}
        onOpenResumes={() => setMainView('resumes')}
      />
    )
  }

  return (
    <KanbanBoard
      accessToken={session.access_token}
      userEmail={session.user.email ?? ''}
      onLogout={handleLogout}
      onOpenResumes={() => setMainView('resumes')}
      onOpenAIBuilder={() => setMainView('aiResumeBuilder')}
    />
  )
}
```

```text
File: client/src/features/kanban/components/KanbanBoard.tsx
Action: Update
Phase: 1
Purpose: Replace the "Documents" topbar button with "Resumes" + "AI Builder" entry points.
Code logic: **Props patch** — removes `onOpenDocuments` and replaces it with two separate optional callbacks: `onOpenResumes` and `onOpenAIBuilder`. Making them optional (`?`) means existing code that hasn't wired them up yet won't break at compile time. **Component signature patch** — updates the destructuring to match the new interface. **Topbar buttons patch** — replaces the single "Documents" button with two buttons side by side. The `?.()` optional-chaining call means clicking a button is a no-op if the parent didn't provide the callback.
Update style: targeted replacement — change the Props interface, the destructure, and the topbar buttons. Everything else in the file stays as-is.
```

Patch 1 — replace the `Props` interface (currently has `onOpenDocuments?`):

```tsx
interface Props {
  accessToken: string
  userEmail: string
  onLogout: () => void | Promise<void>
  onOpenResumes?: () => void
  onOpenAIBuilder?: () => void
}
```

Patch 2 — update the component signature line:

```tsx
export function KanbanBoard({ accessToken, userEmail, onLogout, onOpenResumes, onOpenAIBuilder }: Props) {
```

Patch 3 — in the topbar, replace the single `Documents` button with these two buttons (same class names as the existing button):

```tsx
          <button
            onClick={() => onOpenResumes?.()}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Resumes
          </button>
          <button
            onClick={() => onOpenAIBuilder?.()}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            AI Builder
          </button>
```

> Note: `accessToken` is already a prop of `KanbanBoard` and is used by `useApplications`. It is also what the Phase 3 Job Context tab needs — no new threading required.

```text
File: client/src/features/resumes/types.ts
Action: Update
Phase: 1
Purpose: Add request DTOs the resume hook/components need. The client types file currently has no create/update request types and no Zod.
Code logic: Adds two TypeScript types to the existing client types file. `CreateResumeRequest` is the shape of the JSON body sent with `POST /api/resumes` — it requires a title string and a full `ResumeJson` object, with an optional source document id. `UpdateResumeRequest` wraps `CreateResumeRequest` with `Partial<>` so any combination of fields can be sent in a `PATCH` request without providing all of them. No Zod is imported — these are plain TypeScript interfaces, keeping the client dependency-free.
Update style: targeted addition — append after the existing ResumeVersionDto definition (before the FACTORY FUNCTIONS section). Do NOT add a zod import.
```

```typescript
// ============================================================================
// REQUEST TYPES (added for the AI Resume Builder feature)
// ============================================================================

/** Request body for creating a resume (mirrors server CreateResumeRequest). */
export type CreateResumeRequest = {
  title: string
  resumeJson: ResumeJson
  sourceDocumentId?: string | null
}

/** Request body for updating a resume. */
export type UpdateResumeRequest = Partial<CreateResumeRequest>
```

```text
File: server/src/config/env.ts
Action: Update
Phase: 1
Purpose: Centralize Gemini configuration in the validated env object. Key is optional so the server still boots without AI configured.
Code logic: Extends the existing Zod environment schema with two new fields. `GEMINI_API_KEY` is wrapped in `z.preprocess((v) => (v === '' ? undefined : v), …optional())` so an empty value in `.env` is treated as absent — Zod accepts `undefined` without throwing at startup, the server still boots, and the AI services throw a clear error only when they are actually called. `GEMINI_MODEL` uses `.default("gemini-2.5-flash")` so the variable is optional in `.env` but always has a value at runtime. All vars are accessed via `env.GEMINI_API_KEY` etc. rather than `process.env` directly, keeping them centralized and validated.
Update style: full file replacement
```

```typescript
import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(8000),
  CORS_ORIGIN: z.string().url().default("http://localhost:3000"),
  SUPABASE_URL: z.string().url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  // AI Resume Builder. Optional so non-AI development still boots; AI services
  // throw a clear error at call time if GEMINI_API_KEY is missing.
  GEMINI_API_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional()),
  GEMINI_MODEL: z.string().min(1).default("gemini-2.5-flash"),
});

export const env = envSchema.parse(process.env);
```

```text
File: server/.env.example  (and your local server/.env)
Action: Update
Phase: 1
Purpose: Document the new server env vars.
Code logic: Two lines appended to the server's environment template file. `GEMINI_API_KEY=` is left blank intentionally — each developer fills it in with their own free key from https://aistudio.google.com; it must never be committed. `GEMINI_MODEL=gemini-2.5-flash` provides a sensible default that can be overridden. This file is committed to the repo so any new developer pulling the project knows exactly which variables to configure in their own `server/.env`.
Update style: targeted addition — append these lines.
```

```env
# AI Resume Builder (server-side only; never expose to the client)
# Free Gemini API key from https://aistudio.google.com (no billing required)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
```

### 5.8 Supabase Migration SQL

> **Action: rewrite the four existing files in place** (their current contents are invalid SQL and use columns that contradict the committed TypeScript types). Do **not** add new `120001`–`4` files. The empty `20260601120000_add_ai_builder_schema.sql` may be left as-is (no-op) or deleted. After editing, run `npm run supabase:reset`. `public.set_updated_at()` already exists from the initial migration — reuse it.

```text
File: supabase/migrations/20260601000001_create_resumes.sql
Action: Update (rewrite)
Phase: 1
Purpose: Match ResumeRow (resume_json, source_document_id). Valid PG17 syntax. No FK to documents (no such table).
Code logic: The `CREATE TABLE` statement creates exactly the columns the TypeScript `ResumeRow` type references — `id`, `user_id`, `title`, `resume_json`, `source_document_id`, `created_at`, `updated_at`. The `JSONB` column stores the entire structured resume as one JSON document. Row Level Security (RLS) is enabled and four policies restrict each SQL operation to rows where `auth.uid() = user_id` — Postgres enforces this independently of application code. The trigger `set_resumes_updated_at` calls `public.set_updated_at()` (defined in the initial migration) before every UPDATE, automatically keeping `updated_at` accurate.
Update style: full file replacement
```

```sql
-- RESUMES: canonical/master structured resumes. Matches server ResumeRow.
create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  resume_json jsonb not null default '{}'::jsonb,
  -- Optional link to an uploaded source file. No FK: there is no documents table yet.
  source_document_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_resumes_user_id on public.resumes(user_id);
create index idx_resumes_created_at on public.resumes(created_at desc);

alter table public.resumes enable row level security;

create policy "resumes_select_own" on public.resumes
  for select to authenticated using (auth.uid() = user_id);

create policy "resumes_insert_own" on public.resumes
  for insert to authenticated with check (auth.uid() = user_id);

create policy "resumes_update_own" on public.resumes
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "resumes_delete_own" on public.resumes
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_resumes_updated_at
  before update on public.resumes
  for each row execute function public.set_updated_at();
```

```text
File: supabase/migrations/20260601000002_create_resume_versions.sql
Action: Update (rewrite)
Phase: 1
Purpose: Match ResumeVersionRow (base_resume_id, resume_json, target_company/role, match_score).
Code logic: Creates a child table of `resumes` — each row is a frozen snapshot of a resume at a point in time. `REFERENCES public.resumes(id) ON DELETE CASCADE` means deleting a base resume also deletes all its versions. `REFERENCES public.applications(id) ON DELETE SET NULL` means deleting an application sets `application_id` to NULL rather than deleting the version — so tailoring history is preserved. `match_score` is nullable because a version can be saved before a match analysis is run. Same RLS pattern as `resumes`.
Update style: full file replacement
```

```sql
-- RESUME_VERSIONS: tailored snapshots of a base resume, optionally linked to an application.
create table public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Versions are independent snapshots: deleting the base resume keeps them
  -- (base_resume_id is cleared to null), it does NOT cascade-delete the versions.
  base_resume_id uuid references public.resumes(id) on delete set null,
  application_id uuid references public.applications(id) on delete set null,
  title text not null,
  resume_json jsonb not null default '{}'::jsonb,
  target_company text,
  target_role text,
  match_score numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_resume_versions_user_id on public.resume_versions(user_id);
create index idx_resume_versions_base_resume on public.resume_versions(base_resume_id);
create index idx_resume_versions_application on public.resume_versions(application_id);

alter table public.resume_versions enable row level security;

create policy "resume_versions_select_own" on public.resume_versions
  for select to authenticated using (auth.uid() = user_id);

create policy "resume_versions_insert_own" on public.resume_versions
  for insert to authenticated with check (auth.uid() = user_id);

create policy "resume_versions_update_own" on public.resume_versions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "resume_versions_delete_own" on public.resume_versions
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_resume_versions_updated_at
  before update on public.resume_versions
  for each row execute function public.set_updated_at();
```

```text
File: supabase/migrations/20260601000003_create_job_contexts.sql
Action: Update (rewrite)
Phase: 1
Purpose: Match JobContextRow (source_text, context_json, status, confidence). One row per application.
Code logic: The `CONSTRAINT job_contexts_application_unique UNIQUE (application_id)` line enforces "one job context per application" at the database level — the upsert in Phase 3's service relies on this constraint. The `CHECK (status IN ('pending', 'ready', 'failed'))` means Postgres rejects any INSERT or UPDATE with an invalid status value. `context_json` stores the full structured AI output as JSON. `REFERENCES public.applications(id) ON DELETE CASCADE` means deleting an application also removes its job context.
Update style: full file replacement
```

```sql
-- JOB_CONTEXTS: AI-extracted structured job posting, one per application.
create table public.job_contexts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  source_url text,
  source_text text not null,
  context_json jsonb not null default '{}'::jsonb,
  status text not null default 'ready' check (status in ('pending', 'ready', 'failed')),
  confidence numeric,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_contexts_application_unique unique (application_id)
);

create index idx_job_contexts_user_id on public.job_contexts(user_id);
create index idx_job_contexts_application on public.job_contexts(application_id);

alter table public.job_contexts enable row level security;

create policy "job_contexts_select_own" on public.job_contexts
  for select to authenticated using (auth.uid() = user_id);

create policy "job_contexts_insert_own" on public.job_contexts
  for insert to authenticated with check (auth.uid() = user_id);

create policy "job_contexts_update_own" on public.job_contexts
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "job_contexts_delete_own" on public.job_contexts
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_job_contexts_updated_at
  before update on public.job_contexts
  for each row execute function public.set_updated_at();
```

```text
File: supabase/migrations/20260601000004_create_ai_tailoring_runs.sql
Action: Update (rewrite)
Phase: 1
Purpose: Match the tailoring service insert (section/original/suggested/rationale/warnings/keywords/accepted). Nullable application_id/job_context_id.
Code logic: An append-only audit table — it has no `updated_at` column and no UPDATE policy. Every AI suggestion call creates a new row with `accepted = false`; if the user later accepts a suggestion, a separate PATCH can set it to `true`. Both `application_id` and `job_context_id` use `ON DELETE SET NULL` so the tailoring history is preserved even if the linked application or job context is deleted. `warnings` and `keywords_used` are stored as JSONB arrays.
Update style: full file replacement
```

```sql
-- AI_TAILORING_RUNS: audit log of each AI suggestion and whether the user accepted it.
create table public.ai_tailoring_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resume_id uuid not null references public.resumes(id) on delete cascade,
  application_id uuid references public.applications(id) on delete set null,
  job_context_id uuid references public.job_contexts(id) on delete set null,
  section_type text not null,
  section_item_id text,
  original_text text not null,
  suggested_text text not null,
  rationale text,
  warnings jsonb not null default '[]'::jsonb,
  keywords_used jsonb not null default '[]'::jsonb,
  accepted boolean not null default false,
  created_at timestamptz not null default now()
);

create index idx_ai_tailoring_runs_user_id on public.ai_tailoring_runs(user_id);
create index idx_ai_tailoring_runs_resume on public.ai_tailoring_runs(resume_id);
create index idx_ai_tailoring_runs_application on public.ai_tailoring_runs(application_id);

alter table public.ai_tailoring_runs enable row level security;

create policy "ai_tailoring_runs_select_own" on public.ai_tailoring_runs
  for select to authenticated using (auth.uid() = user_id);

create policy "ai_tailoring_runs_insert_own" on public.ai_tailoring_runs
  for insert to authenticated with check (auth.uid() = user_id);

create policy "ai_tailoring_runs_update_own" on public.ai_tailoring_runs
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

### 5.9 Why These Changes Work With This Repo

- `App.tsx` keeps the exact session/auth lifecycle and the `LoginPage`/`SignUpPage` prop contracts already in the repo; it only swaps which authenticated view renders and passes `session.access_token` down (the same token `KanbanBoard` already receives).
- The new view stubs take `accessToken` + `onBack` (+ a sibling-nav callback), mirroring how `DocumentLibrary` took `onBack`.
- The migrations now produce exactly the columns `resumeTypes.ts` / `resumes/types.ts` already reference, so the Phase 2+ services compile and run. They use valid PG17 syntax and reuse `set_updated_at()`.
- Job Context types are split into TS (`*Types.ts`) + Zod (`*Schema.ts`) exactly like the applications module.

### 5.10 Manual Test Checklist

- [ ] `npm run supabase:reset` applies all migrations with no error (previously impossible — the originals were invalid).
- [ ] In Supabase Studio, `resumes`, `resume_versions`, `job_contexts`, `ai_tailoring_runs` exist with the columns above and RLS enabled.
- [ ] `cd server && npm run typecheck` passes.
- [ ] `cd client && npm run build` passes.
- [ ] App runs (`npm run dev`); after sign-in, the Kanban topbar shows **Resumes** and **AI Builder**; each opens its stub full-screen and "Back to Applications" returns to the board.
- [ ] The old Documents button is gone; Kanban drag/add/edit/delete still work.

### 5.11 Common Failure Points

- **Server build errors about missing module specifiers** → you omitted `.js` on a relative import.
- **Client "X is a type and must be imported using import type"** → add `import type` (the project sets `verbatimModuleSyntax`).
- **`supabase db reset` fails on policy/trigger** → you reused the old `if not exists` syntax; use the plain `create policy`/`create trigger` above.
- **`crypto.randomUUID` is fine in the browser**; do not import a uuid package.
- **Don't add `zod` to the client** — the client type file must stay zod-free.

### 5.12 Phase 1 Code Flow

Here is how Phase 1's pieces interact end-to-end after implementation:

1. **Database layer**: Running `npm run supabase:reset` replays all migrations in order. The four new tables (`resumes`, `resume_versions`, `job_contexts`, `ai_tailoring_runs`) are created with the correct columns, indexes, RLS policies, and triggers. The tables are empty and ready for data.

2. **Server layer**: The `env.ts` change means `process.env.GEMINI_API_KEY` and `GEMINI_MODEL` are now validated at startup and available as `env.GEMINI_API_KEY` / `env.GEMINI_MODEL`. The `jobContextTypes.ts` and `jobContextSchema.ts` files are present on disk but not yet imported by any route — they are wired in Phase 3.

3. **Client layer**: `App.tsx` now manages a `mainView` state with three values: `'board'`, `'resumes'`, and `'aiResumeBuilder'`. On login, it defaults to `'board'`. The `KanbanBoard` topbar has two new buttons — "Resumes" and "AI Builder" — that call `onOpenResumes` and `onOpenAIBuilder` on `App.tsx`, updating `mainView`.

4. **Navigation flow (user perspective)**: User logs in → sees Kanban board → clicks "Resumes" → `App.tsx` renders `ResumeLibraryPage` stub (with `accessToken` passed in) → stub shows placeholder text → "Back to Applications" calls `onBack()`, setting `mainView = 'board'` → Kanban board re-renders. Same flow for "AI Builder".

5. **What does NOT work yet**: The stubs make no API calls. The server has no `/api/resumes` route yet. The job context types and schema are defined but unused. Phase 2 wires the resume CRUD API and replaces the library stub.

---

## 6. Phase 2 - Resume CRUD API and Resume Library UI

### 6.1 Goal

A working resumes module: `GET/POST /api/resumes`, `GET/PATCH/DELETE /api/resumes/:id`, scoped to the authenticated user, validated with Zod, returning `{ resume }` / `{ resumes }` envelopes; plus a Resume Library UI (list, create, delete) using the real `api()` wrapper and `Button`.

### 6.2 Files to Add

- `server/src/modules/resumes/resumeSchema.ts`
- `server/src/modules/resumes/resumeService.ts`
- `server/src/modules/resumes/resumeController.ts`
- `server/src/modules/resumes/resumeRoutes.ts`
- `client/src/features/resumes/hooks/useResumes.ts`
- `client/src/features/resumes/components/ResumeCard.tsx`
- `client/src/features/resumes/components/CreateResumeModal.tsx`

### 6.3 Files to Update

- `server/src/app.ts` (register `resumesRouter`)
- `client/src/features/resumes/components/ResumeLibraryPage.tsx` (replace the Phase 1 stub with the real page)

### 6.4 Existing Files to Reuse

- `server/src/modules/resumes/resumeTypes.ts` — `ResumeRow`, `ResumeDto`, `CreateResumeRequest`, `UpdateResumeRequest`, `rowToDto`.
- `client/src/features/resumes/types.ts` — `ResumeDto`, `CreateResumeRequest`, `createEmptyResume(contactName)`.
- `client/src/lib/api.ts`, `@/components/ui/button`, `requireAuth`, `supabaseAdmin`.

### 6.5 Step-by-Step Manual Instructions

1. Add `resumeSchema.ts`, `resumeService.ts`, `resumeController.ts`, `resumeRoutes.ts`.
2. Register the router in `app.ts`.
3. `cd server && npm run typecheck`.
4. Add `useResumes.ts`, then `ResumeCard.tsx`, `CreateResumeModal.tsx`, then replace `ResumeLibraryPage.tsx`.
5. `cd client && npm run build`; run the app and exercise create/list/delete.

### 6.6 Full Code for Files to Add

```text
File: server/src/modules/resumes/resumeSchema.ts
Action: Add
Phase: 2
Purpose: Zod validation for resume create/update, mirroring resumeTypes.ts. Bullet ids are plain strings (the factory uses `bullet-<ts>` ids, not UUIDs); contact fields are free strings to accept partial drafts.
Code logic: Defines nested Zod schemas that mirror the TypeScript types in `resumeTypes.ts` — bullet → entry (education/project/experience) → full `resumeJson`. `resumeJsonSchema` is exported separately so Phase 5's version schema can reuse it to validate the resume snapshot. `createResumeSchema` requires a `title` (1–200 characters) and a valid `resumeJson`. `updateResumeSchema = createResumeSchema.partial()` makes every field optional so a PATCH request can send only the fields that changed.
```

```typescript
import { z } from "zod"

const resumeBulletSchema = z.object({
  id: z.string(),
  text: z.string(),
  tags: z.array(z.string()),
  technologies: z.array(z.string()),
  metrics: z.array(z.string()),
  impact: z.string().optional(),
  evidenceNotes: z.string().optional(),
})

const educationEntrySchema = z.object({
  id: z.string(),
  institution: z.string(),
  qualification: z.string(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  grade: z.string().optional(),
  bullets: z.array(resumeBulletSchema),
})

const projectEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  technologies: z.array(z.string()),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  bullets: z.array(resumeBulletSchema),
  isIncluded: z.boolean(),
})

const experienceEntrySchema = z.object({
  id: z.string(),
  organisation: z.string(),
  role: z.string(),
  location: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  bullets: z.array(resumeBulletSchema),
  isIncluded: z.boolean(),
})

// Exported because resume_versions reuses it to validate snapshots.
export const resumeJsonSchema = z.object({
  contact: z.object({
    fullName: z.string(),
    phone: z.string().optional(),
    email: z.string().optional(),
    linkedin: z.string().optional(),
    github: z.string().optional(),
    portfolio: z.string().optional(),
  }),
  summary: z.object({ text: z.string() }),
  education: z.array(educationEntrySchema),
  personalProjects: z.array(projectEntrySchema),
  professionalExperience: z.array(experienceEntrySchema),
  skillsInterests: z.object({
    technicalSkills: z.array(z.string()),
    tools: z.array(z.string()),
    interests: z.array(z.string()),
  }),
})

export const createResumeSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  resumeJson: resumeJsonSchema,
  sourceDocumentId: z.string().uuid().nullish(),
})

export const updateResumeSchema = createResumeSchema.partial()
```

```text
File: server/src/modules/resumes/resumeService.ts
Action: Add
Phase: 2
Purpose: DB access for resumes via supabaseAdmin, scoped by user_id, reusing rowToDto from resumeTypes.ts.
Code logic: Five async functions, one per CRUD operation. Each uses `supabaseAdmin` (the server's privileged Supabase client) and adds `.eq("user_id", userId)` to every query — this ensures a user can only read or modify their own rows. If a row exists for a different user's `user_id` it is invisible to these queries, producing a "not found" error. `rowToDto` (imported from `resumeTypes.ts`) converts each snake_case database row into the camelCase DTO shape before returning. If Supabase returns an error object, the service throws a plain `Error` — caught by the central handler in `app.ts`.
```

```typescript
import { supabaseAdmin } from "../../lib/supabase.js";
import { rowToDto } from "./resumeTypes.js";
import type {
  CreateResumeRequest,
  ResumeDto,
  ResumeRow,
  UpdateResumeRequest,
} from "./resumeTypes.js";

export async function listResumes(userId: string): Promise<ResumeDto[]> {
  const { data, error } = await supabaseAdmin
    .from("resumes")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as ResumeRow[]).map(rowToDto);
}

export async function getResume(userId: string, resumeId: string): Promise<ResumeDto> {
  const { data, error } = await supabaseAdmin
    .from("resumes")
    .select("*")
    .eq("id", resumeId)
    .eq("user_id", userId)
    .single();

  if (error || !data) throw new Error("Resume not found");
  return rowToDto(data as ResumeRow);
}

export async function createResume(
  userId: string,
  input: CreateResumeRequest
): Promise<ResumeDto> {
  const { data, error } = await supabaseAdmin
    .from("resumes")
    .insert({
      user_id: userId,
      title: input.title,
      resume_json: input.resumeJson,
      source_document_id: input.sourceDocumentId ?? null,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return rowToDto(data as ResumeRow);
}

export async function updateResume(
  userId: string,
  resumeId: string,
  input: UpdateResumeRequest
): Promise<ResumeDto> {
  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.resumeJson !== undefined) patch.resume_json = input.resumeJson;
  if (input.sourceDocumentId !== undefined) patch.source_document_id = input.sourceDocumentId;

  const { data, error } = await supabaseAdmin
    .from("resumes")
    .update(patch)
    .eq("id", resumeId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) throw new Error("Resume not found");
  return rowToDto(data as ResumeRow);
}

export async function deleteResume(userId: string, resumeId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("resumes")
    .delete()
    .eq("id", resumeId)
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
}
```

```text
File: server/src/modules/resumes/resumeController.ts
Action: Add
Phase: 2
Purpose: Thin controllers; parse with Zod schemas and forward errors with next(err) (the central handler maps ZodError→400). Responses use { resume } / { resumes } envelopes.
Code logic: Five handler functions, one per HTTP operation. Each follows a three-step pattern: (1) extract the input — parse the request body with a Zod schema or read a URL parameter via `getIdParam`; (2) call the matching service function, passing `req.user.id` as the first argument to scope the query; (3) send the result in an envelope (`{ resumes }` for lists, `{ resume }` for single items, or 204 No Content for delete). Any error at any step is passed to `next(err)` — Express forwards it to the central error handler in `app.ts`, which formats Zod errors as 400 and all others as 500.
```

```typescript
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { createResumeSchema, updateResumeSchema } from "./resumeSchema.js";
import {
  createResume,
  deleteResume,
  getResume,
  listResumes,
  updateResume,
} from "./resumeService.js";

function getIdParam(req: AuthenticatedRequest): string {
  const id = req.params.id;
  if (typeof id !== "string" || id.length === 0) throw new Error("Missing resume id");
  return id;
}

export async function listResumesHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const resumes = await listResumes(req.user.id);
    res.json({ resumes });
  } catch (err) {
    next(err);
  }
}

export async function getResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const resume = await getResume(req.user.id, getIdParam(req));
    res.json({ resume });
  } catch (err) {
    next(err);
  }
}

export async function createResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = createResumeSchema.parse(req.body);
    const resume = await createResume(req.user.id, body);
    res.status(201).json({ resume });
  } catch (err) {
    next(err);
  }
}

export async function updateResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = updateResumeSchema.parse(req.body);
    const resume = await updateResume(req.user.id, getIdParam(req), body);
    res.json({ resume });
  } catch (err) {
    next(err);
  }
}

export async function deleteResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await deleteResume(req.user.id, getIdParam(req));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
```

```text
File: server/src/modules/resumes/resumeRoutes.ts
Action: Add
Phase: 2
Purpose: Named resumesRouter using router.use(requireAuth) + wrap() cast helper (repo convention). Mounted at /api/resumes. Phases 3 and 4 add the match-analysis and tailor-section routes to this same file.
Code logic: Creates a named `resumesRouter` Express sub-router. `router.use(requireAuth)` applies auth middleware to every route on this router — you cannot accidentally forget to protect one. The `wrap()` helper solves a TypeScript problem: Express's `Request` type does not include `req.user`, but handlers typed as `AuthenticatedRequest` expect it. `wrap()` casts the type transparently so TypeScript compiles without errors. Routes map standard HTTP verbs to handlers: `GET /` → list, `POST /` → create, `GET /:id` → single, `PATCH /:id` → update, `DELETE /:id` → delete.
```

```typescript
import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  createResumeHandler,
  deleteResumeHandler,
  getResumeHandler,
  listResumesHandler,
  updateResumeHandler,
} from "./resumeController.js";

export const resumesRouter = Router();

resumesRouter.use(requireAuth);

const wrap =
  (
    handler: (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ) => Promise<unknown>
  ) =>
  (req: Request, res: Response, next: NextFunction) =>
    handler(req as AuthenticatedRequest, res, next);

resumesRouter.get("/", wrap(listResumesHandler));
resumesRouter.post("/", wrap(createResumeHandler));
resumesRouter.get("/:id", wrap(getResumeHandler));
resumesRouter.patch("/:id", wrap(updateResumeHandler));
resumesRouter.delete("/:id", wrap(deleteResumeHandler));

// Phase 3 adds: resumesRouter.post("/:id/match-analysis", wrap(matchAnalysisHandler))
// Phase 4 adds: resumesRouter.post("/:id/tailor-section", wrap(tailorSectionHandler))
```

```text
File: client/src/features/resumes/hooks/useResumes.ts
Action: Add
Phase: 2
Purpose: Mirror useApplications: take accessToken, guard on it, pass a RAW object body, unwrap { resume }/{ resumes }.
Code logic: A custom React hook that owns all resume API interactions. `refresh` is memoized with `useCallback` so its identity only changes when `accessToken` changes; the `useEffect` calls it automatically on mount and on token change. `createResume` sends a POST and prepends the new resume to the local list (no re-fetch needed). `updateResume` sends a PATCH and replaces the matching item in the list using `Array.map`. `deleteResume` sends a DELETE and filters the item out with `Array.filter`. All three guard against a null `accessToken` and throw an error rather than silently doing nothing.
```

```typescript
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { CreateResumeRequest, ResumeDto, UpdateResumeRequest } from '@/features/resumes/types'

export function useResumes(accessToken: string | null) {
  const [resumes, setResumes] = useState<ResumeDto[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!accessToken) return
    setLoading(true)
    setError(null)
    try {
      const data = await api<{ resumes: ResumeDto[] }>('/api/resumes', { accessToken })
      setResumes(data.resumes)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load resumes')
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void Promise.resolve().then(refresh)
  }, [refresh])

  const createResume = useCallback(
    async (input: CreateResumeRequest) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ resume: ResumeDto }>('/api/resumes', {
        method: 'POST',
        accessToken,
        body: input,
      })
      setResumes((prev) => [data.resume, ...prev])
      return data.resume
    },
    [accessToken]
  )

  const updateResume = useCallback(
    async (id: string, patch: UpdateResumeRequest) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ resume: ResumeDto }>(`/api/resumes/${id}`, {
        method: 'PATCH',
        accessToken,
        body: patch,
      })
      setResumes((prev) => prev.map((r) => (r.id === id ? data.resume : r)))
      return data.resume
    },
    [accessToken]
  )

  const deleteResume = useCallback(
    async (id: string) => {
      if (!accessToken) throw new Error('Not authenticated')
      await api<void>(`/api/resumes/${id}`, { method: 'DELETE', accessToken })
      setResumes((prev) => prev.filter((r) => r.id !== id))
    },
    [accessToken]
  )

  return { resumes, loading, error, refresh, createResume, updateResume, deleteResume }
}
```

```text
File: client/src/features/resumes/components/ResumeCard.tsx
Action: Add
Phase: 2
Purpose: Display a single resume with actions, using the real Button.
Code logic: A purely presentational, stateless component — it receives a `ResumeDto` object and two callbacks as props and renders them. `resume.resumeJson.contact.fullName` reads the name from inside the nested JSON blob. The "Open in AI Builder" button only renders if the `onOpenInBuilder` prop was provided (it is optional). The "Delete" button uses the `destructive` variant of `Button` which renders it red. The component holds no internal state and makes no API calls — all actions are forwarded to the parent via callbacks.
```

```tsx
import type { ResumeDto } from '@/features/resumes/types'
import { Button } from '@/components/ui/button'

interface ResumeCardProps {
  resume: ResumeDto
  onDelete: () => void
  onOpenInBuilder?: () => void
}

export function ResumeCard({ resume, onDelete, onOpenInBuilder }: ResumeCardProps) {
  return (
    <div className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition">
      <h3 className="font-semibold text-base mb-1">{resume.title}</h3>
      <p className="text-sm text-gray-600 mb-4">
        {resume.resumeJson.contact.fullName || 'No name set'}
      </p>
      <div className="flex flex-wrap gap-2">
        {onOpenInBuilder && (
          <Button variant="outline" size="sm" onClick={onOpenInBuilder}>
            Open in AI Builder
          </Button>
        )}
        <Button variant="destructive" size="sm" onClick={onDelete}>
          Delete
        </Button>
      </div>
    </div>
  )
}
```

```text
File: client/src/features/resumes/components/CreateResumeModal.tsx
Action: Add
Phase: 2
Purpose: Create a new master resume. Calls createEmptyResume(title) (the factory REQUIRES a name arg).
Code logic: A modal dialog (overlay) with two text inputs and two buttons. State variables `title`, `fullName`, and `submitting` are declared with `useState`. When the user clicks "Create," `handleCreate` checks the title is not blank, sets `submitting = true` to disable the button and prevent double-submits, then calls `onCreate({ title, resumeJson: createEmptyResume(fullName) })` — this packages up a brand-new empty resume JSON tree and passes it to the parent. The `finally` block resets `submitting` even if the API call fails. `onClose()` is called only on success (inside the `try`), so the modal stays open if the API throws.
```

```tsx
import { useState } from 'react'
import type { CreateResumeRequest } from '@/features/resumes/types'
import { createEmptyResume } from '@/features/resumes/types'
import { Button } from '@/components/ui/button'

interface CreateResumeModalProps {
  onClose: () => void
  onCreate: (input: CreateResumeRequest) => Promise<void> | void
}

export function CreateResumeModal({ onClose, onCreate }: CreateResumeModalProps) {
  const [title, setTitle] = useState('')
  const [fullName, setFullName] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleCreate() {
    if (!title.trim()) return
    setSubmitting(true)
    try {
      await onCreate({
        title: title.trim(),
        // createEmptyResume requires a contact name argument.
        resumeJson: createEmptyResume(fullName.trim()),
      })
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
      <div className="bg-white rounded-2xl border border-gray-100 p-6 max-w-md w-full">
        <h2 className="text-lg font-semibold mb-4">Create new resume</h2>
        <label className="block text-xs font-medium text-gray-500 mb-1">Resume title</label>
        <input
          type="text"
          placeholder="e.g. Master Resume 2026"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 mb-3 text-sm"
        />
        <label className="block text-xs font-medium text-gray-500 mb-1">Full name (optional)</label>
        <input
          type="text"
          placeholder="Your name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 mb-4 text-sm"
        />
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={!title.trim() || submitting}>
            {submitting ? 'Creating…' : 'Create'}
          </Button>
        </div>
      </div>
    </div>
  )
}
```

### 6.7 Full Code for Files to Update

```text
File: server/src/app.ts
Action: Update
Phase: 2
Purpose: Register resumesRouter. (Phases 3 and 5 add jobContextsRouter and resumeVersionsRouter — shown here so you register all three once.)
Code logic: This is Express's main application file — the "wiring board" that connects every module together. Each `app.use("/api/...", router)` line mounts a router at a URL prefix, so all routes inside `resumesRouter` become reachable under `/api/resumes`. The CORS middleware at the top allows requests from the frontend dev server. The 404 handler catches any URL that no router matched. The bottom error handler is the single place where errors from *any* route are caught — if a controller calls `next(err)` and `err` is a Zod validation error, this handler returns HTTP 400; otherwise it returns 500. Note: the Phase 3 and 5 imports are shown here for completeness — add them only when those modules exist, otherwise TypeScript won't compile.
Update style: full file replacement
```

```typescript
import cors from "cors";
import express from "express";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { healthRouter } from "./modules/health/healthRoutes.js";
import { applicationsRouter } from "./modules/applications/applicationRoutes.js";
import { resumesRouter } from "./modules/resumes/resumeRoutes.js";
// Added in Phase 3:
import { jobContextsRouter } from "./modules/jobContexts/jobContextRoutes.js";
// Added in Phase 5:
import { resumeVersionsRouter } from "./modules/resumeVersions/resumeVersionRoutes.js";

export const app = express();

app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json());

app.use("/api/health", healthRouter);
app.use("/api/applications", applicationsRouter);
app.use("/api/resumes", resumesRouter);
app.use("/api/job-contexts", jobContextsRouter);
app.use("/api/resume-versions", resumeVersionsRouter);

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (error instanceof ZodError) {
      res.status(400).json({ error: "Invalid request body", issues: error.flatten() });
      return;
    }
    console.error(error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Something went wrong",
    });
  }
);
```

> If you are implementing strictly phase-by-phase, add only the `resumesRouter` import + `app.use("/api/resumes", …)` line now, and add the other two import/`app.use` lines when you reach Phases 3 and 5 (otherwise the server won't compile until those modules exist).

```text
File: client/src/features/resumes/components/ResumeLibraryPage.tsx
Action: Update (replace Phase 1 stub)
Phase: 2
Purpose: Real resume library: list, create, delete. Receives accessToken from App.tsx.
Code logic: The top-level page component for the Resumes view. It calls `useResumes(accessToken)` at the top — this hook runs the API fetch and returns a `resumes` array plus `createResume`/`deleteResume` functions. `useState(false)` tracks whether the "Create Resume" modal is open. The JSX renders a topbar with navigation buttons, then conditionally shows a loading spinner, an error message, an empty-state prompt, or the grid of `ResumeCard` components depending on the current data state. When the user confirms creation inside `CreateResumeModal`, `createResume(input)` is called, which POSTs to the API — `useResumes` then re-fetches so the new card appears automatically.
Update style: full file replacement
```

```tsx
import { useState } from 'react'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import { ResumeCard } from '@/features/resumes/components/ResumeCard'
import { CreateResumeModal } from '@/features/resumes/components/CreateResumeModal'
import { Button } from '@/components/ui/button'

interface ResumeLibraryPageProps {
  accessToken: string
  onBack: () => void
  onOpenAIBuilder: () => void
}

export function ResumeLibraryPage({ accessToken, onBack, onOpenAIBuilder }: ResumeLibraryPageProps) {
  const { resumes, loading, error, createResume, deleteResume } = useResumes(accessToken)
  const [showCreate, setShowCreate] = useState(false)

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <span className="text-sm font-semibold">Resumes</span>
        <div className="flex items-center gap-3">
          <button onClick={onOpenAIBuilder} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
            AI Resume Builder
          </button>
          <button onClick={onBack} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
            Back to Applications
          </button>
        </div>
      </div>

      <div className="p-8">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold">Resume library</h1>
          <Button onClick={() => setShowCreate(true)}>New resume</Button>
        </div>

        {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}
        {loading && <div className="text-sm text-gray-500">Loading resumes…</div>}

        {!loading && resumes.length === 0 ? (
          <div className="text-center py-12 bg-white border border-gray-100 rounded-lg">
            <p className="text-gray-600 mb-4">No resumes yet. Create one to get started.</p>
            <Button onClick={() => setShowCreate(true)}>Create resume</Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {resumes.map((resume) => (
              <ResumeCard
                key={resume.id}
                resume={resume}
                onDelete={() => void deleteResume(resume.id)}
                onOpenInBuilder={onOpenAIBuilder}
              />
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <CreateResumeModal
          onClose={() => setShowCreate(false)}
          onCreate={async (input) => {
            await createResume(input)
          }}
        />
      )}
    </div>
  )
}
```

### 6.8 Why These Changes Work With This Repo

- The service/controller/route trio matches the applications module exactly (named router, `router.use(requireAuth)`, `wrap()`, `next(err)`, `{ … }` envelopes, `supabaseAdmin` scoped by `user_id`, `rowToDto`).
- `useResumes` matches `useApplications`'s real signature: `accessToken` arg, raw-object `body`, envelope unwrap — so it works with the actual `api()` wrapper.
- `createEmptyResume(fullName)` is called with the required argument.
- All UI imports use `@/` + `Button` from `@/components/ui/button`.

### 6.9 Manual Test Checklist

- [ ] `cd server && npm run typecheck` passes; server starts.
- [ ] `POST /api/resumes` with a valid body returns `201 { resume }`; invalid body returns `400` from the central handler.
- [ ] `GET /api/resumes` returns only the signed-in user's resumes.
- [ ] In the UI: create a resume (title required), see it listed, delete it, see it removed. Reload persists via the API.
- [ ] A second user cannot see the first user's resumes (RLS + `user_id` scoping).

### 6.10 Common Failure Points

- **401 on every call** → the hook isn't passing `accessToken`, or you double-stringified `body`.
- **Body saved as a string / empty** → you passed `JSON.stringify(input)`; pass the raw object.
- **`res.json(resume)` then client reads `data.resumes`** → keep envelopes consistent (`{ resume }` / `{ resumes }`).
- **Server won't compile** → you registered `jobContextsRouter`/`resumeVersionsRouter` before those modules exist; add those lines in Phases 3/5.

### 6.11 Phase 2 Code Flow

This is how data moves from the user's browser to the database and back when the user opens the Resumes page.

1. **App.tsx → ResumeLibraryPage** — `App.tsx` renders `<ResumeLibraryPage accessToken={…} onBack={…} onOpenAIBuilder={…} />`. It passes the Supabase JWT (`accessToken`) it obtained from the auth session down as a prop.

2. **ResumeLibraryPage → useResumes** — On mount, `useResumes(accessToken)` fires a `GET /api/resumes` request via the shared `api()` utility, attaching the token in the `Authorization` header.

3. **api() → Express server** — The `api()` helper (client) serialises options and adds the header. The request arrives at `app.ts`, passes through CORS and `express.json()`, and is routed to `resumesRouter` because the URL starts with `/api/resumes`.

4. **resumesRouter → requireAuth** — `router.use(requireAuth)` runs first on every request. It reads the `Authorization` header, validates the JWT against Supabase, and attaches `req.user.id` + `req.accessToken` to the request. If invalid, it returns `401` immediately and the controller never runs.

5. **resumesRouter → resumeController** — The matching route handler (e.g. `GET /`) calls `wrap(listResumesHandler)` which casts the request to `AuthenticatedRequest` so TypeScript knows `req.user` exists. The controller reads `req.user.id`.

6. **resumeController → resumeService** — The controller calls `getResumes(userId)` (or `createResume`, `deleteResume`). The service uses `supabaseAdmin` (the secret-key Supabase client) to query the `resumes` table, filtering by `user_id = userId`. RLS provides a second layer of user-scoping.

7. **resumeService → resumeController → Express** — The service returns raw DB rows; `rowToDto()` converts each row to a `ResumeDto` (strips internal DB columns, remaps names). The controller wraps the result in `{ resumes: […] }` and calls `res.json(…)`.

8. **Express → api() → useResumes → ResumeLibraryPage** — The `api()` helper receives the JSON and returns the parsed body. `useResumes` unwraps `data.resumes` and stores it in React state (`setResumes`). React re-renders `ResumeLibraryPage`, which maps the array into `<ResumeCard>` elements.

9. **Create flow** — User types a title in `CreateResumeModal`, clicks "Create." The modal calls `onCreate({ title, resumeJson: createEmptyResume(fullName) })`, which resolves to `createResume(input)` in `useResumes`. That posts to `POST /api/resumes`; the server inserts the row and returns `{ resume }`. `useResumes` appends the new resume to state, the modal closes, and the new card appears without a full page reload.

10. **Delete flow** — `ResumeCard` calls `onDelete()` → `deleteResume(id)` in `useResumes` → `DELETE /api/resumes/:id`. The server verifies ownership via `user_id`, deletes the row, returns 204. `useResumes` filters the deleted resume out of state so the card disappears immediately.

---

## 7. Phase 3 - Job Context and Match Analysis

### 7.1 Goal

From a pasted job description, produce a structured Job Context via Gemini (server-side, Zod-validated), store one per application (ownership-checked), display it in the application details modal, and compute a deterministic resume↔job match analysis surfaced in the AI Builder.

### 7.2 Files to Add

- `server/src/modules/jobContexts/jobContextService.ts`
- `server/src/modules/jobContexts/jobContextController.ts`
- `server/src/modules/jobContexts/jobContextRoutes.ts`
- `server/src/modules/ai/jobContextAiService.ts`
- `server/src/modules/resumes/matchService.ts`
- `client/src/features/applications/hooks/useJobContext.ts`
- `client/src/features/applications/components/ApplicationJobContextTab.tsx`
- `client/src/features/resumeBuilder/types.ts`
- `client/src/features/resumeBuilder/components/JobMatchAnalysis.tsx`

### 7.3 Files to Update

- `server/src/modules/resumes/resumeController.ts` (add `matchAnalysisHandler`)
- `server/src/modules/resumes/resumeRoutes.ts` (add the `POST /:id/match-analysis` route)
- `server/src/app.ts` (register `jobContextsRouter` if not already)
- `client/src/features/kanban/components/KanbanBoard.tsx` (Job Context tab inside the `selectedApp` modal)
- `client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx` (real workspace)

### 7.4 Existing Files to Reuse

- `jobContextTypes.ts` / `jobContextSchema.ts` (Phase 1), `resumeTypes.ts`, `getResume` (Phase 2), `requireAuth`, `supabaseAdmin`, `env`, `useApplications`, `useResumes`, `Button`.

### 7.5 Step-by-Step Manual Instructions

1. Install `@google/genai` in `server/` and set `GEMINI_API_KEY`.
2. Add `jobContextAiService.ts`, `jobContextService.ts`, `jobContextController.ts`, `jobContextRoutes.ts`; register `jobContextsRouter` in `app.ts`.
3. Add `matchService.ts`; add `matchAnalysisHandler` to `resumeController.ts` and its route to `resumeRoutes.ts`.
4. `cd server && npm run typecheck`.
5. Add the client hook + components; integrate the Job Context tab into KanbanBoard's modal; build out `AIResumeBuilderPage`.
6. `cd client && npm run build`; test end-to-end.

### 7.6 Full Code for Files to Add

```text
File: server/src/modules/ai/jobContextAiService.ts
Action: Add
Phase: 3
Purpose: Call Gemini (`@google/genai` generateContent, JSON mode), validate with Zod. Uses env (not process.env); throws clearly if GEMINI_API_KEY is unset.
Code logic: `getClient()` is a lazy factory — it only constructs the `GoogleGenAI` SDK instance when an AI call is actually made, so the server starts fine even if `GEMINI_API_KEY` is not set. `extractJobContextWithAi` builds two strings: a system prompt (passed as `config.systemInstruction` — permanent instructions that shape the AI's behaviour) and a user prompt (passed as `contents` — the actual job description data). `responseMimeType: "application/json"` tells the Gemini API to guarantee it returns valid JSON — no prose. `temperature: 0` makes the output deterministic (no randomness). `response.text` is the raw JSON string from the model; it is parsed with `JSON.parse`, then run through `jobContextSchema.parse(parsed)` — Zod checks the shape and throws a `ZodError` if anything is missing or wrong, which the central error handler converts to HTTP 400.
```

```typescript
import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";
import type { JobContext } from "../jobContexts/jobContextTypes.js";
import { jobContextSchema } from "../jobContexts/jobContextSchema.js";

// Lazily construct the client so the server boots even without a key configured.
function getClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured on the server");
  }
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

export async function extractJobContextWithAi(params: {
  company: string;
  role: string;
  sourceText: string;
}): Promise<JobContext> {
  const { company, role, sourceText } = params;
  const ai = getClient();

  const systemPrompt = [
    "You are a job-listing extraction engine for an internship resume builder.",
    "Extract ONLY information supported by the provided job text.",
    "Separate required skills from preferred skills.",
    "Every signal must include short evidence quoted/paraphrased from the job text.",
    "If something is unclear, leave it empty and add a warning.",
    "Respond with a single JSON object only — no prose, no markdown.",
  ].join(" ");

  const userPrompt = `Job title: ${role}
Company: ${company}

Job description:
"""
${sourceText}
"""

Return JSON with exactly these keys:
{
  "roleSummary": string,
  "roleCategory": "frontend"|"backend"|"fullstack"|"data"|"ai_ml"|"product"|"operations"|"other"|"unknown",
  "seniority": "internship"|"graduate"|"junior"|"unknown",
  "responsibilities": [{ "label": string, "category": "technical"|"domain"|"soft_skill"|"responsibility"|"qualification"|"other", "importance": "high"|"medium"|"low", "evidence": string }],
  "requiredSkills": [ /* same shape as responsibilities */ ],
  "preferredSkills": [ /* same shape */ ],
  "technicalKeywords": [ /* same shape */ ],
  "softSkillKeywords": [ /* same shape */ ],
  "resumeSignalsWanted": [{ "signal": string, "reason": string, "priority": "high"|"medium"|"low", "evidence": string }],
  "tailoringStrategy": { "summaryFocus": string[], "projectFocus": string[], "experienceFocus": string[], "skillsToEmphasise": string[], "skillsToAvoidOveremphasising": string[] },
  "confidence": number,
  "warnings": string[]
}
"confidence" is a number from 0 to 1.`;

  const response = await ai.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      temperature: 0,
      responseMimeType: "application/json",
    },
  });

  const content = response.text;
  if (!content) throw new Error("Empty AI response");

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("AI did not return valid JSON");
  }

  // Throws ZodError on shape mismatch → central handler maps to 400.
  return jobContextSchema.parse(parsed);
}
```

```text
File: server/src/modules/jobContexts/jobContextService.ts
Action: Add
Phase: 3
Purpose: Fetch/analyze job context. Ownership-checks the application before analyzing; upserts one row per application; uses supabaseAdmin.
Code logic: `getJobContextForApplication` reads the `job_contexts` table filtered by both `user_id` and `application_id`. `.maybeSingle()` returns `null` (not an error) if no row is found — this is the correct Supabase method for "might or might not exist." `analyzeJobDescription` first does an ownership check: it fetches the application by `id AND user_id`, so users cannot trigger AI analysis on another user's application. Only after that passes does it call the AI service. The result is written with `.upsert(..., { onConflict: "application_id" })` — if a job context for this application already exists it is overwritten; if not, a new row is inserted. This enforces the one-row-per-application constraint in the migration.
```

```typescript
import { supabaseAdmin } from "../../lib/supabase.js";
import { jobContextRowToDto } from "./jobContextTypes.js";
import type { JobContextDto, JobContextRow } from "./jobContextTypes.js";
import { extractJobContextWithAi } from "../ai/jobContextAiService.js";

export async function getJobContextForApplication(
  userId: string,
  applicationId: string
): Promise<JobContextDto | null> {
  const { data, error } = await supabaseAdmin
    .from("job_contexts")
    .select("*")
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? jobContextRowToDto(data as JobContextRow) : null;
}

export async function analyzeJobDescription(
  userId: string,
  applicationId: string,
  sourceUrl: string | null,
  sourceText: string
): Promise<JobContextDto> {
  // Ownership check: the application must belong to this user.
  const { data: appData, error: appError } = await supabaseAdmin
    .from("applications")
    .select("company, role")
    .eq("id", applicationId)
    .eq("user_id", userId)
    .single();

  if (appError || !appData) throw new Error("Application not found");

  const contextJson = await extractJobContextWithAi({
    company: appData.company as string,
    role: appData.role as string,
    sourceText,
  });

  const { data, error } = await supabaseAdmin
    .from("job_contexts")
    .upsert(
      {
        user_id: userId,
        application_id: applicationId,
        source_url: sourceUrl,
        source_text: sourceText,
        context_json: contextJson,
        status: "ready",
        confidence: contextJson.confidence,
        error_message: null,
      },
      { onConflict: "application_id" }
    )
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return jobContextRowToDto(data as JobContextRow);
}
```

```text
File: server/src/modules/jobContexts/jobContextController.ts
Action: Add
Phase: 3
Purpose: GET returns { jobContext } (or null); POST validates body, analyzes, returns { jobContext }. Errors via next(err).
Code logic: The controller contains two handlers, one per HTTP method. `getApplicationIdParam` is a tiny helper that extracts the `:applicationId` route parameter and throws if it is missing — this avoids repeating that logic in each handler. The GET handler returns `{ jobContext: null }` (not 404) when no analysis has been done yet — the frontend can display a "paste a JD" form on null. The POST handler first runs Zod validation on the request body via `analyzeJobSchema.parse(req.body)`, then delegates to the service. All `catch` blocks call `next(err)` — the central handler in `app.ts` converts `ZodError` to 400 and any other error to 500.
```

```typescript
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { analyzeJobSchema } from "./jobContextSchema.js";
import {
  analyzeJobDescription,
  getJobContextForApplication,
} from "./jobContextService.js";

function getApplicationIdParam(req: AuthenticatedRequest): string {
  const id = req.params.applicationId;
  if (typeof id !== "string" || id.length === 0) throw new Error("Missing application id");
  return id;
}

export async function getJobContextHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const jobContext = await getJobContextForApplication(
      req.user.id,
      getApplicationIdParam(req)
    );
    res.json({ jobContext });
  } catch (err) {
    next(err);
  }
}

export async function analyzeJobContextHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = analyzeJobSchema.parse(req.body);
    const jobContext = await analyzeJobDescription(
      req.user.id,
      getApplicationIdParam(req),
      body.sourceUrl ?? null,
      body.pastedJobDescription
    );
    res.json({ jobContext });
  } catch (err) {
    next(err);
  }
}
```

```text
File: server/src/modules/jobContexts/jobContextRoutes.ts
Action: Add
Phase: 3
Purpose: jobContextsRouter mounted at /api/job-contexts. Routes keyed by applicationId (distinct base avoids overlap with /api/applications + double requireAuth).
Code logic: Identical pattern to `resumeRoutes.ts` — named `export const jobContextsRouter`, `router.use(requireAuth)`, and a local `wrap()` cast. Routes use `/:applicationId` as the parameter (not `/:id`) to make the URL semantic: `GET /api/job-contexts/abc123` means "get job context for application abc123." Using a separate `/api/job-contexts` base instead of nesting under `/api/applications/:id/job-context` keeps the routers independent and avoids Express router nesting complexities.
```

```typescript
import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  analyzeJobContextHandler,
  getJobContextHandler,
} from "./jobContextController.js";

export const jobContextsRouter = Router();

jobContextsRouter.use(requireAuth);

const wrap =
  (
    handler: (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ) => Promise<unknown>
  ) =>
  (req: Request, res: Response, next: NextFunction) =>
    handler(req as AuthenticatedRequest, res, next);

jobContextsRouter.get("/:applicationId", wrap(getJobContextHandler));
jobContextsRouter.post("/:applicationId", wrap(analyzeJobContextHandler));
```

```text
File: server/src/modules/resumes/matchService.ts
Action: Add
Phase: 3
Purpose: Deterministic (no-AI) resume↔job match scoring. Strict-safe typing; respects entry.isIncluded.
Code logic: This is a pure function with no side effects — it takes a resume JSON object and a job context object and returns a score, no database or API calls. `collectResumeTerms` walks every experience bullet and project to extract all words (>3 chars) and technologies from items where `isIncluded = true`, building a flat array of lowercase strings. `includesTerm` is a substring matcher — "react" matches "reactjs" and vice versa, which handles slight naming differences. `scoreEntry` gives a higher weight (+3) to technology tag matches than text body matches (+2), because a listed technology is a stronger signal. The overall score is a weighted sum of required/preferred/technical keyword hits, capped at 100 and normalised. The per-section `sectionMatches` array is sorted descending by match score so the frontend can highlight the most relevant sections first.
```

```typescript
import type { ExperienceEntry, ProjectEntry, ResumeJson } from "./resumeTypes.js";
import type { JobContext } from "../jobContexts/jobContextTypes.js";

export type SectionMatch = {
  sectionType: "professional_experience" | "personal_project";
  sectionItemId: string;
  title: string;
  matchScore: number;
  matchedSignals: string[];
  recommendation: string;
};

export type MatchAnalysis = {
  overallMatchScore: number;
  sectionMatches: SectionMatch[];
  strongMatches: string[];
  missingSignals: string[];
  recommendedActions: string[];
};

function includesTerm(haystack: string[], term: string): boolean {
  return haystack.some((h) => h.includes(term) || term.includes(h));
}

function collectResumeTerms(resume: ResumeJson): string[] {
  const all: string[] = [];

  for (const exp of resume.professionalExperience) {
    if (!exp.isIncluded) continue;
    for (const b of exp.bullets) {
      all.push(...b.text.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
      all.push(...b.technologies.map((t) => t.toLowerCase()));
      all.push(...b.tags.map((t) => t.toLowerCase()));
    }
  }
  for (const proj of resume.personalProjects) {
    if (!proj.isIncluded) continue;
    all.push(...proj.technologies.map((t) => t.toLowerCase()));
    for (const b of proj.bullets) {
      all.push(...b.text.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
      all.push(...b.technologies.map((t) => t.toLowerCase()));
    }
  }
  all.push(...resume.skillsInterests.technicalSkills.map((s) => s.toLowerCase()));
  all.push(...resume.skillsInterests.tools.map((s) => s.toLowerCase()));

  return Array.from(new Set(all));
}

function scoreEntry(
  text: string,
  techs: string[],
  terms: string[]
): { score: number; matched: string[] } {
  let score = 0;
  const matched: string[] = [];
  for (const term of terms) {
    const t = term.toLowerCase();
    if (text.includes(t)) {
      score += 2;
      matched.push(term);
    }
    if (includesTerm(techs, t)) {
      score += 3;
      if (!matched.includes(term)) matched.push(term);
    }
  }
  return { score: Math.min(100, score), matched };
}

function experienceText(exp: ExperienceEntry): string {
  return exp.bullets.map((b) => b.text.toLowerCase()).join(" ");
}
function experienceTechs(exp: ExperienceEntry): string[] {
  return exp.bullets.flatMap((b) => b.technologies.map((t) => t.toLowerCase()));
}
function projectText(proj: ProjectEntry): string {
  return proj.bullets.map((b) => b.text.toLowerCase()).join(" ");
}

export function matchResumeToJobContext(
  resume: ResumeJson,
  jobContext: JobContext
): MatchAnalysis {
  const required = jobContext.requiredSkills.map((s) => s.label.toLowerCase());
  const preferred = jobContext.preferredSkills.map((s) => s.label.toLowerCase());
  const technical = jobContext.technicalKeywords.map((s) => s.label.toLowerCase());
  const resumeTerms = collectResumeTerms(resume);

  const strongMatches: string[] = [];
  const missingSignals: string[] = [];
  let raw = 0;

  for (const term of required) {
    if (includesTerm(resumeTerms, term)) {
      raw += 3;
      strongMatches.push(term);
    } else {
      missingSignals.push(term);
    }
  }
  for (const term of preferred) {
    if (includesTerm(resumeTerms, term)) {
      raw += 2;
      strongMatches.push(term);
    } else {
      missingSignals.push(term);
    }
  }
  for (const term of technical) {
    if (includesTerm(resumeTerms, term)) raw += 2;
  }

  const overallMatchScore = Math.round(Math.min(100, Math.max(0, raw / 1.5)));

  const sectionTerms = [...required, ...technical];
  const sectionMatches: SectionMatch[] = [];

  for (const exp of resume.professionalExperience) {
    if (!exp.isIncluded) continue;
    const { score, matched } = scoreEntry(
      experienceText(exp),
      experienceTechs(exp),
      sectionTerms
    );
    sectionMatches.push({
      sectionType: "professional_experience",
      sectionItemId: exp.id,
      title: `${exp.organisation} — ${exp.role}`,
      matchScore: score,
      matchedSignals: matched,
      recommendation: score > 70 ? "Strong match" : "Consider tailoring",
    });
  }
  for (const proj of resume.personalProjects) {
    if (!proj.isIncluded) continue;
    const { score, matched } = scoreEntry(
      projectText(proj),
      proj.technologies.map((t) => t.toLowerCase()),
      technical
    );
    sectionMatches.push({
      sectionType: "personal_project",
      sectionItemId: proj.id,
      title: proj.name,
      matchScore: score,
      matchedSignals: matched,
      recommendation: score > 60 ? "Good match" : "Include only if relevant",
    });
  }

  sectionMatches.sort((a, b) => b.matchScore - a.matchScore);

  const recommendedActions: string[] = [];
  if (missingSignals.length > 0) {
    recommendedActions.push(
      `Address missing signals where truthful: ${missingSignals.slice(0, 5).join(", ")}`
    );
  }
  const weak = sectionMatches.filter((s) => s.matchScore < 40);
  if (weak.length > 0) {
    recommendedActions.push(`Tailor low-scoring sections, e.g. "${weak[0]!.title}"`);
  }
  if (sectionMatches.every((s) => s.matchScore <= 70)) {
    recommendedActions.push("Tailor your strongest experience to the required skills");
  }

  return {
    overallMatchScore,
    sectionMatches,
    strongMatches: Array.from(new Set(strongMatches)),
    missingSignals: Array.from(new Set(missingSignals)),
    recommendedActions,
  };
}
```

```text
File: client/src/features/resumeBuilder/types.ts
Action: Add
Phase: 3
Purpose: Client mirror of matchService output (MatchAnalysis, SectionMatch). Plain TS.
Code logic: Two plain TypeScript type definitions — no logic, no imports. They mirror the server's `matchService.ts` types exactly so the `useJobContext` hook and `JobMatchAnalysis` component can be fully type-checked. There is no Zod here because this is a client file — Zod is server-only. The `JobMatchAnalysis` component imports `MatchAnalysis` as a type from this file; the API endpoint returns an object of this shape.
```

```typescript
export type SectionMatch = {
  sectionType: 'professional_experience' | 'personal_project'
  sectionItemId: string
  title: string
  matchScore: number
  matchedSignals: string[]
  recommendation: string
}

export type MatchAnalysis = {
  overallMatchScore: number
  sectionMatches: SectionMatch[]
  strongMatches: string[]
  missingSignals: string[]
  recommendedActions: string[]
}
```

```text
File: client/src/features/applications/hooks/useJobContext.ts
Action: Add
Phase: 3
Purpose: Load/analyze job context for an application. Takes accessToken; unwraps { jobContext }; calls /api/job-contexts/:applicationId.
Code logic: Exposes a **plain `analyzeJobContext(applicationId, input, accessToken)` function** alongside the hook. The plain function exists so callers that don't have a mounted hook — specifically the "Add application" flow, which analyzes a pasted JD right after creating the app (see §3.1) — can reuse the exact same POST. Because the backend upserts on `application_id`, this same call also powers re-analysis when editing an existing JD. The `useJobContext` hook then wraps that function. On mount, the `useEffect` GETs any existing context; the fetch lives inside an inner `async load()` and is invoked with `void load()` so that the `setLoading(true)`/`setError(null)` calls are **not** made synchronously in the effect body — this satisfies the `react-hooks/set-state-in-effect` lint rule (calling setState directly in an effect body is flagged). The `let active = true` / `return () => { active = false }` guard skips state updates if the component unmounts mid-flight. Two loading flags (`loading` for the GET, `analyzing` for the POST) are tracked separately.

> **Revised after Phase 3 (2026-06-03):** the original block inlined the POST in `analyzeJob` and called `setLoading` synchronously in the effect. The current code (below) factors the POST into the exported `analyzeJobContext` and moves the effect's state updates into an inner async function. See §3.1.
```

```typescript
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { JobContextDto } from '@/features/applications/jobContextTypes'

export type AnalyzeJobInput = { sourceUrl: string | null; pastedJobDescription: string }

// Plain function (no hook) so callers without a mounted hook — e.g. the
// "Add application" flow, which analyzes right after creating the app — can
// reuse the same request. The backend upserts on application_id, so this also
// powers re-analysis.
export async function analyzeJobContext(
  applicationId: string,
  input: AnalyzeJobInput,
  accessToken: string
): Promise<JobContextDto> {
  const data = await api<{ jobContext: JobContextDto }>(
    `/api/job-contexts/${applicationId}`,
    { method: 'POST', accessToken, body: input }
  )
  return data.jobContext
}

export function useJobContext(applicationId: string, accessToken: string | null) {
  const [jobContext, setJobContext] = useState<JobContextDto | null>(null)
  const [loading, setLoading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken) return
    let active = true
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const data = await api<{ jobContext: JobContextDto | null }>(
          `/api/job-contexts/${applicationId}`,
          { accessToken }
        )
        if (active) setJobContext(data.jobContext)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load job context')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [applicationId, accessToken])

  const analyzeJob = useCallback(
    async (input: AnalyzeJobInput) => {
      if (!accessToken) throw new Error('Not authenticated')
      setAnalyzing(true)
      setError(null)
      try {
        const jobContext = await analyzeJobContext(applicationId, input, accessToken)
        setJobContext(jobContext)
        return jobContext
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to analyze job')
        throw err
      } finally {
        setAnalyzing(false)
      }
    },
    [applicationId, accessToken]
  )

  return { jobContext, loading, analyzing, error, analyzeJob }
}
```

```text
File: client/src/features/applications/components/ApplicationJobContextTab.tsx
Action: Add
Phase: 3
Purpose: Paste-a-JD form + structured display. Receives applicationId + accessToken from the KanbanBoard modal.
Code logic: The component renders an **editor** or the **structured results**. The editor (the paste-a-JD form) shows when there is no saved context **or** when the user has entered edit mode. The JD URL + textarea live in a shared, reusable `JobDescriptionFields` component (see §3.1) rather than inline markup. When results exist and the user is not editing, it shows role summary, category, seniority, required/preferred skill chips, and any warnings. Crucially, the formerly-disabled "Re-analyze" button is now an enabled **"Edit / Re-analyze"** button: clicking it pre-fills the textarea + URL from the saved `jobContext.sourceText` / `sourceUrl` and switches to edit mode, where "Re-analyze" re-runs `analyzeJob` (the backend upserts, so it overwrites) and "Cancel" discards. All data management stays in the `useJobContext` hook.

> **Revised after Phase 3 (2026-06-03):** the MVP shipped with a disabled "Re-analyze" button (no way to edit a saved JD). The current code (below) adds an `editing` state, reuses `JobDescriptionFields`, and makes re-analysis work. See §3.1.
```

```tsx
import { useState } from 'react'
import { useJobContext } from '@/features/applications/hooks/useJobContext'
import { Button } from '@/components/ui/button'
import { JobDescriptionFields } from './JobDescriptionFields'

interface ApplicationJobContextTabProps {
  applicationId: string
  accessToken: string
}

export function ApplicationJobContextTab({ applicationId, accessToken }: ApplicationJobContextTabProps) {
  const { jobContext, loading, analyzing, error, analyzeJob } = useJobContext(applicationId, accessToken)
  const [sourceUrl, setSourceUrl] = useState('')
  const [jobDescription, setJobDescription] = useState('')
  // When a job context already exists, the input form is hidden until the user
  // chooses to edit. Entering edit mode pre-fills the fields with what's saved.
  const [editing, setEditing] = useState(false)

  function startEditing() {
    setSourceUrl(jobContext?.sourceUrl ?? '')
    setJobDescription(jobContext?.sourceText ?? '')
    setEditing(true)
  }

  async function handleAnalyze() {
    await analyzeJob({ sourceUrl: sourceUrl.trim() || null, pastedJobDescription: jobDescription })
    setEditing(false)
  }

  if (loading) return <div className="text-sm text-gray-500">Loading job context…</div>

  // Show the editor when there's nothing yet, or the user opted to edit.
  const showEditor = !jobContext || editing

  return (
    <div className="space-y-4 text-sm">
      {error && <div className="p-2 bg-red-50 text-red-700 rounded text-xs">{error}</div>}

      {showEditor ? (
        <>
          <JobDescriptionFields
            jobDescription={jobDescription}
            onJobDescriptionChange={setJobDescription}
            sourceUrl={sourceUrl}
            onSourceUrlChange={setSourceUrl}
            disabled={analyzing}
          />
          <div className="flex gap-2">
            <Button onClick={handleAnalyze} disabled={jobDescription.trim().length < 50 || analyzing}>
              {analyzing ? 'Analyzing…' : jobContext ? 'Re-analyze' : 'Analyze job'}
            </Button>
            {jobContext && (
              <Button variant="outline" onClick={() => setEditing(false)} disabled={analyzing}>
                Cancel
              </Button>
            )}
          </div>
          {jobDescription.trim().length < 50 && (
            <p className="text-[11px] text-gray-400">Paste at least 50 characters to analyze.</p>
          )}
        </>
      ) : (
        <>
          <div className="bg-blue-50 p-3 rounded">
            <p className="text-xs text-gray-500 mb-1">Role summary</p>
            <p className="font-medium">{jobContext.contextJson.roleSummary || '—'}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-gray-500">Category</p>
              <p className="font-medium">{jobContext.contextJson.roleCategory}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Seniority</p>
              <p className="font-medium">{jobContext.contextJson.seniority}</p>
            </div>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">Required skills</p>
            <div className="flex flex-wrap gap-1.5">
              {jobContext.contextJson.requiredSkills.map((s, i) => (
                <span key={i} className="bg-red-100 text-red-800 px-2 py-0.5 rounded text-xs">{s.label}</span>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">Preferred skills</p>
            <div className="flex flex-wrap gap-1.5">
              {jobContext.contextJson.preferredSkills.map((s, i) => (
                <span key={i} className="bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded text-xs">{s.label}</span>
              ))}
            </div>
          </div>
          {jobContext.contextJson.warnings.length > 0 && (
            <div className="bg-yellow-50 border-l-4 border-yellow-400 p-2">
              <p className="text-xs font-medium text-yellow-800 mb-1">Warnings</p>
              <ul className="text-xs text-yellow-700 list-disc pl-4">
                {jobContext.contextJson.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          )}
          <Button variant="outline" size="sm" onClick={startEditing}>
            Edit / Re-analyze
          </Button>
        </>
      )}
    </div>
  )
}
```

```text
File: client/src/features/resumeBuilder/components/JobMatchAnalysis.tsx
Action: Add
Phase: 3
Purpose: Presentational match analysis panel. Imports MatchAnalysis as a type from the local types file.
Code logic: A purely presentational component — it receives a `MatchAnalysis` object (or null) and a `loading` boolean, and renders one of three states: a loading placeholder, a "no analysis yet" message, or the full breakdown. The progress bar is implemented with an inline `style={{ width: \`${analysis.overallMatchScore}%\` }}` which lets Tailwind handle the container/track styling while the dynamic width is applied as a CSS property. Strong matches are shown in green, missing signals in red, and recommended actions as a blue-arrow list. No state or API calls — all data flows down from props.
```

```tsx
import type { MatchAnalysis } from '@/features/resumeBuilder/types'

interface JobMatchAnalysisProps {
  analysis: MatchAnalysis | null
  loading: boolean
}

export function JobMatchAnalysis({ analysis, loading }: JobMatchAnalysisProps) {
  if (loading) return <div className="p-4 text-sm text-gray-500">Analyzing match…</div>
  if (!analysis) return <div className="p-4 text-sm text-gray-600">No match analysis yet.</div>

  return (
    <div className="p-4 space-y-5 bg-gray-50 rounded">
      <div>
        <p className="text-xs text-gray-500 mb-1">Application fit score</p>
        <div className="flex items-center gap-3">
          <div className="text-3xl font-bold text-blue-600">{analysis.overallMatchScore}%</div>
          <div className="flex-1 bg-gray-200 h-2.5 rounded-full overflow-hidden">
            <div className="bg-blue-600 h-full" style={{ width: `${analysis.overallMatchScore}%` }} />
          </div>
        </div>
      </div>

      {analysis.strongMatches.length > 0 && (
        <div>
          <h4 className="font-semibold text-green-700 text-sm mb-1">Strong matches</h4>
          <ul className="text-sm space-y-0.5">
            {analysis.strongMatches.slice(0, 6).map((m, i) => (
              <li key={i}><span className="text-green-600">✓</span> {m}</li>
            ))}
          </ul>
        </div>
      )}

      {analysis.missingSignals.length > 0 && (
        <div>
          <h4 className="font-semibold text-red-700 text-sm mb-1">Missing signals</h4>
          <ul className="text-sm space-y-0.5">
            {analysis.missingSignals.slice(0, 6).map((m, i) => (
              <li key={i}><span className="text-red-600">✗</span> {m}</li>
            ))}
          </ul>
        </div>
      )}

      {analysis.recommendedActions.length > 0 && (
        <div>
          <h4 className="font-semibold text-sm mb-1">Recommended actions</h4>
          <ul className="text-sm space-y-1">
            {analysis.recommendedActions.map((a, i) => (
              <li key={i} className="flex gap-2"><span className="text-blue-600">→</span><span>{a}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
```

### 7.7 Full Code for Files to Update

```text
File: server/src/modules/resumes/resumeController.ts
Action: Update
Phase: 3
Purpose: Add a deterministic match-analysis endpoint that loads the user's resume + job context (both ownership-scoped) and returns { analysis }.
Code logic: A new handler appended to the existing `resumeController.ts`. A `matchAnalysisSchema` Zod object validates the request body expects exactly one field: `applicationId` (a UUID string). The handler loads the resume (which already does an ownership check), loads the job context for that application, then calls the pure `matchResumeToJobContext` function from `matchService`. The early-return `400` check prevents a confusing error if the job description hasn't been analyzed yet — it gives the user an actionable message instead of a cryptic crash.
Update style: targeted additions — add these imports at the top and append this handler.
```

Add imports:

```typescript
import { z } from "zod";
import { getJobContextForApplication } from "../jobContexts/jobContextService.js";
import { matchResumeToJobContext } from "./matchService.js";
```

Append handler:

```typescript
const matchAnalysisSchema = z.object({ applicationId: z.string().uuid() });

export async function matchAnalysisHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const { applicationId } = matchAnalysisSchema.parse(req.body);
    const resume = await getResume(req.user.id, getIdParam(req));
    const jobContext = await getJobContextForApplication(req.user.id, applicationId);
    if (!jobContext || jobContext.status !== "ready") {
      res.status(400).json({ error: "Analyze the job description for this application first" });
      return;
    }
    const analysis = matchResumeToJobContext(resume.resumeJson, jobContext.contextJson);
    res.json({ analysis });
  } catch (err) {
    next(err);
  }
}
```

```text
File: server/src/modules/resumes/resumeRoutes.ts
Action: Update
Phase: 3
Purpose: Register the match-analysis route.
Code logic: Two targeted additions to the existing `resumeRoutes.ts`: add `matchAnalysisHandler` to the named import from the controller, then add one route line `resumesRouter.post("/:id/match-analysis", wrap(matchAnalysisHandler))`. The `:id` is the resume's UUID; the `applicationId` comes from the request body (not the URL) so the URL remains clean. The route lives under `/api/resumes/:id/match-analysis` — a POST because it is a computation that requires a body.
Update style: targeted additions — extend the controller import and add one route line.
```

```typescript
// extend the existing import from "./resumeController.js" to include:
import {
  createResumeHandler,
  deleteResumeHandler,
  getResumeHandler,
  listResumesHandler,
  matchAnalysisHandler,
  updateResumeHandler,
} from "./resumeController.js";

// add with the other routes:
resumesRouter.post("/:id/match-analysis", wrap(matchAnalysisHandler));
```

```text
File: client/src/features/kanban/components/KanbanBoard.tsx
Action: Update
Phase: 3
Purpose: Add an Overview / Job Context tab switch inside the existing selectedApp modal, rendering ApplicationJobContextTab. accessToken is already a prop.
Code logic: (a) imports for `ApplicationJobContextTab` and `ApplicationDocumentsSection`. (b) a `useState<'overview' | 'jobContext'>('overview')` tab selector. (c) the modal card body is a tabbed layout — Overview shows the fields (status, platform, deadline, url, notes) **plus a persisted Documents section**, Job Context shows `<ApplicationJobContextTab>`. The Close button resets the tab to `'overview'`.
Update style: targeted replacement — add the imports, the state hook, and replace the inner content of the `selectedApp && (...)` modal with the version below.

> **Revised after Phase 3 (2026-06-03):** two changes from the version shown here. (1) **Scroll fix** — the card is now `max-h-[90vh] flex flex-col` with a fixed `p-5 pb-0 flex-shrink-0` header/tabs and a scrollable `p-5 pt-4 overflow-y-auto` body, so tall content (e.g. a long Job Context) no longer pushes the Close button off-screen. (2) **Documents persist** — the Overview tab renders `<ApplicationDocumentsSection applicationId=… accessToken=… />` (real Supabase Storage upload/list/delete) instead of the old in-memory `DocumentUploadSection`. The current modal body is shown below; `handleAdd` (uploads docs + auto-analyzes a pasted JD after create) is documented in §3.1.
```

Add imports near the other imports:

```tsx
import { ApplicationJobContextTab } from '@/features/applications/components/ApplicationJobContextTab'
import { ApplicationDocumentsSection } from '@/features/applications/components/ApplicationDocumentsSection'
```

Add a state hook alongside the other `useState`s in the component:

```tsx
const [detailsTab, setDetailsTab] = useState<'overview' | 'jobContext'>('overview')
```

Replace the modal card body (the `<div className="bg-white border …">` inside `selectedApp && (…)`) with the current version — note the `max-h-[90vh] flex flex-col` card, the fixed header/tabs section, and the scrollable body:

```tsx
          <div className="bg-white border border-gray-100 rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col">
            <div className="p-5 pb-0 flex-shrink-0">
              <div className="flex items-start justify-between gap-4 mb-3">
                <div>
                  <h2 className="text-base font-semibold">{selectedApp.company}</h2>
                  <p className="text-sm text-gray-500">{selectedApp.role}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setSelectedApp(null); setDetailsTab('overview') }}
                  className="text-xs text-gray-500 hover:text-gray-900"
                >
                  Close
                </button>
              </div>

              <div className="flex gap-4 border-b border-gray-100">
                <button
                  onClick={() => setDetailsTab('overview')}
                  className={`pb-2 text-sm ${detailsTab === 'overview' ? 'border-b-2 border-blue-600 font-medium' : 'text-gray-500'}`}
                >
                  Overview
                </button>
                <button
                  onClick={() => setDetailsTab('jobContext')}
                  className={`pb-2 text-sm ${detailsTab === 'jobContext' ? 'border-b-2 border-blue-600 font-medium' : 'text-gray-500'}`}
                >
                  Job Context
                </button>
              </div>
            </div>

            <div className="p-5 pt-4 overflow-y-auto">
            {detailsTab === 'overview' ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-xs font-medium text-gray-500">Status</span>
                  <span className="text-right text-gray-800">{selectedApp.status}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-xs font-medium text-gray-500">Platform</span>
                  <span className="text-right text-gray-800">{selectedApp.platform}</span>
                </div>
                {selectedApp.deadline && (
                  <div className="flex justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Deadline</span>
                    <span className="text-right text-gray-800">{formatDisplayDate(selectedApp.deadline)}</span>
                  </div>
                )}
                {selectedApp.url && (
                  <div className="flex justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Listing</span>
                    <a href={selectedApp.url} target="_blank" rel="noreferrer" className="text-right text-blue-600 hover:underline break-all">
                      {selectedApp.url}
                    </a>
                  </div>
                )}
                {selectedApp.notes && (
                  <div>
                    <p className="text-xs font-medium text-gray-500 mb-1">Notes</p>
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{selectedApp.notes}</p>
                  </div>
                )}
                <ApplicationDocumentsSection
                  applicationId={selectedApp.id}
                  accessToken={accessToken}
                />
              </div>
            ) : (
              <ApplicationJobContextTab applicationId={selectedApp.id} accessToken={accessToken} />
            )}
            </div>
          </div>
```

> **Documents are now persisted, not retired.** The original plan suggested dropping the in-memory `DocumentUploadSection` (and `documentsByApplication` / `handleAddDocuments` / `selectedDocuments` / `UploadedDocument`) when Documents was deprecated as a top-level nav item. Instead, per-application document upload was **upgraded to real Supabase Storage persistence** and kept under the Overview tab via `<ApplicationDocumentsSection>`. The in-memory state was removed from KanbanBoard; uploads now go through the backend. Full details, including the new `documents` table/bucket/module and the `handleAdd` rewrite (which uploads dropped files and auto-analyzes a pasted JD right after the app is created), are in **§3.1**. The standalone mock `features/documents/` library remains unlinked from navigation as the original plan intended.

```text
File: client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx
Action: Update (replace Phase 1 stub)
Phase: 3
Purpose: Real workspace — pick a resume + target application, run deterministic match analysis. (Tailoring drawer arrives in Phase 4.)
Code logic: The AI Builder main page. It uses two existing hooks — `useResumes` and `useApplications` — to populate two `<select>` dropdowns. When the user picks a resume and an application and clicks "Analyse Match," `runMatch` POSTs to `/api/resumes/:id/match-analysis` with the `applicationId` in the body. The response `{ analysis }` is stored in local state and passed to `<JobMatchAnalysis>` for rendering. The `loading`/`error` state is managed locally (not in a hook) because this is a one-shot action, not a persistent data subscription. The tailoring affordances (Phase 4) will be added as a drawer triggered from the section match cards.
Update style: full file replacement
```

```tsx
import { useState } from 'react'
import { api } from '@/lib/api'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import { useApplications } from '@/features/applications/hooks/useApplications'
import { JobMatchAnalysis } from '@/features/resumeBuilder/components/JobMatchAnalysis'
import { Button } from '@/components/ui/button'
import type { MatchAnalysis } from '@/features/resumeBuilder/types'

interface AIResumeBuilderPageProps {
  accessToken: string
  onBack: () => void
  onOpenResumes: () => void
}

export function AIResumeBuilderPage({ accessToken, onBack, onOpenResumes }: AIResumeBuilderPageProps) {
  const { resumes } = useResumes(accessToken)
  const { applications } = useApplications(accessToken)
  const [resumeId, setResumeId] = useState('')
  const [applicationId, setApplicationId] = useState('')
  const [analysis, setAnalysis] = useState<MatchAnalysis | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function runMatch() {
    if (!resumeId || !applicationId) return
    setLoading(true)
    setError(null)
    setAnalysis(null)
    try {
      const data = await api<{ analysis: MatchAnalysis }>(`/api/resumes/${resumeId}/match-analysis`, {
        method: 'POST',
        accessToken,
        body: { applicationId },
      })
      setAnalysis(data.analysis)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze match')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <span className="text-sm font-semibold">AI Resume Builder</span>
        <div className="flex items-center gap-3">
          <button onClick={onOpenResumes} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">Resumes</button>
          <button onClick={onBack} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">Back to Applications</button>
        </div>
      </div>

      <div className="p-8 max-w-3xl mx-auto space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Master resume</label>
            <select value={resumeId} onChange={(e) => setResumeId(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm">
              <option value="">Select a resume…</option>
              {resumes.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Target application</label>
            <select value={applicationId} onChange={(e) => setApplicationId(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm">
              <option value="">Select an application…</option>
              {applications.map((a) => <option key={a.id} value={a.id}>{a.company} — {a.role}</option>)}
            </select>
          </div>
        </div>

        <Button onClick={runMatch} disabled={!resumeId || !applicationId || loading}>
          {loading ? 'Analyzing…' : 'Analyze match'}
        </Button>

        {error && <div className="p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}

        <JobMatchAnalysis analysis={analysis} loading={loading} />

        <p className="text-xs text-gray-400">
          Tip: analyze the job description from the application's Job Context tab first, or the match will report that it's missing.
        </p>
      </div>
    </div>
  )
}
```

### 7.8 Why These Changes Work With This Repo

- The AI service uses the **installed-SDK-correct** `@google/genai` API (`ai.models.generateContent`, `config.responseMimeType: "application/json"`, `response.text`) and reads `env` (consistent with `config/env.ts`).
- Job context rows are scoped to the user, and the application is ownership-checked before any AI call or write.
- The job-context routes live at a distinct base (`/api/job-contexts/:applicationId`) so they don't collide with `applicationsRouter` (which would otherwise double-run `requireAuth`).
- Match scoring is deterministic (no AI), runs on the server, and reuses the existing resume + job-context types.
- The UI integrates into the **real** application modal in `KanbanBoard` (no nonexistent `ApplicationDetailsModal`), and uses `useApplications`/`useResumes` exactly as the rest of the app does.

### 7.9 Manual Test Checklist

- [ ] With `GEMINI_API_KEY` set: open an application → Job Context tab → paste a JD (≥50 chars) → Analyze → structured fields render; reopening shows the saved context.
- [ ] Without `GEMINI_API_KEY`: analyze returns a clear 500 "GEMINI_API_KEY is not configured" (server still boots and all non-AI routes work).
- [ ] `POST /api/resumes/:id/match-analysis` with `{ applicationId }`: returns `{ analysis }` when a ready job context exists; `400` otherwise.
- [ ] In AI Builder, picking a resume + application and clicking Analyze shows a score, strong/missing signals, and actions.
- [ ] A user cannot analyze or read another user's application/job context.

### 7.10 Common Failure Points

- **`@google/genai` import fails** → run `npm install @google/genai` in `server/`.
- **`responseMimeType` / JSON output rejected** → your chosen `GEMINI_MODEL` doesn't support JSON mode; pick a JSON-capable model (e.g. `gemini-2.5-flash`).
- **429 / quota errors** → you've hit the free-tier rate limit (requests-per-minute/day); wait and retry, or switch to a lighter model like `gemini-2.5-flash-lite`.
- **ZodError 400 on analyze** → the model returned a shape that doesn't match `jobContextSchema`; lower temperature is already 0; tighten the prompt or loosen the schema as needed.
- **Match always 400** → analyze the job first (status must be `ready`).
- **Double `requireAuth`** → you mounted job-context routes under `/api/applications/...`; keep them at `/api/job-contexts`.

### 7.11 Phase 3 Code Flow

There are two distinct flows in Phase 3: the Job Context analysis flow (triggered from the Kanban application modal) and the Match Analysis flow (triggered from the AI Builder page).

**Job Context Analysis Flow:**

1. **KanbanBoard → ApplicationJobContextTab** — The user opens an application card and clicks "Job Context." `KanbanBoard` renders `<ApplicationJobContextTab applicationId={selectedApp.id} accessToken={accessToken} />`.

2. **ApplicationJobContextTab → useJobContext (GET)** — On mount, `useJobContext` fires `GET /api/job-contexts/:applicationId`. If no row exists, the server returns `{ jobContext: null }` and the form is shown.

3. **User pastes JD → analyzeJob (POST)** — The user fills the textarea and clicks "Analyze job." `handleAnalyze` calls `analyzeJob({ sourceUrl, pastedJobDescription })` from the hook, which POSTs to `/api/job-contexts/:applicationId`.

4. **requireAuth → jobContextController → jobContextService → jobContextAiService** — The server validates the JWT, parses the request body with `analyzeJobSchema`, ownership-checks the application, and calls `extractJobContextWithAi`.

5. **jobContextAiService → Gemini → Zod** — A structured prompt is sent to Gemini with `responseMimeType: "application/json"`. The raw JSON string from `response.text` is `JSON.parse`d then validated with `jobContextSchema.parse`. Any shape mismatch throws a `ZodError` → central handler returns 400.

6. **jobContextService → upsert** — The validated `JobContext` object is written to the `job_contexts` table via `.upsert(..., { onConflict: "application_id" })`, so re-analyzing overwrites rather than duplicates.

7. **Response → useJobContext → ApplicationJobContextTab** — The server returns `{ jobContext }`. The hook sets `setJobContext(data.jobContext)`. React re-renders the tab showing the structured results instead of the form.

8. **Edit / re-analyze (added 2026-06-03)** — Clicking **"Edit / Re-analyze"** on the results view pre-fills the editor with the saved `sourceText`/`sourceUrl` and re-runs step 3; because the service upserts on `application_id`, the existing row is overwritten. A pasted JD on the **Add application** page runs this same analysis automatically right after the app is created (see §3.1).

**Match Analysis Flow:**

1. **AIResumeBuilderPage → dropdowns** — `useResumes` and `useApplications` populate two `<select>` elements. The user picks a resume and an application.

2. **runMatch → POST /api/resumes/:id/match-analysis** — The `api()` call POSTs `{ applicationId }` in the body with the resume ID in the URL.

3. **resumeController → matchAnalysisHandler** — `matchAnalysisSchema.parse(req.body)` validates `applicationId`. The handler loads both the resume (via `getResume`) and the job context (via `getJobContextForApplication`). If the job context doesn't exist or isn't `ready`, a 400 is returned with an actionable message.

4. **matchResumeToJobContext (no AI)** — This is a pure, synchronous function. It extracts all terms from the resume and compares them against required/preferred/technical keywords from the job context. Scores are accumulated and capped at 100. Per-section scores are computed and sorted.

5. **Response → AIResumeBuilderPage → JobMatchAnalysis** — `{ analysis }` is returned, stored in `useState`, and passed to `<JobMatchAnalysis>` which renders the score bar, strong matches, missing signals, and recommended actions.

---

## Phase 3.1 — Post-Phase-3 Revisions: Documents, JD-on-Add, Editable JD (2026-06-03)

> Unlike §§5–18 (which are a *plan* to implement), this section documents code that **was actually implemented and verified** (server typecheck, client lint + build, migration applied to local DB, and a live Supabase Storage round-trip). It captures three user-requested fixes to the Phase 3 work:
>
> 1. **Per-application documents now persist** to Supabase Storage (previously in-memory blob URLs that vanished on reload), and the drop zone is also available on the **Add application** page.
> 2. **A Job Description can be pasted on the Add page** and is **auto-analyzed** right after the app is created (reusing the existing Listing URL as the source URL).
> 3. **A saved JD is now editable / re-analyzable** (the old "Re-analyze" button was disabled).
>
> Plus a modal **scroll fix** (tall detail modals no longer hide the Close button). The Phase 3 blocks in §7 carry inline "Revised after Phase 3" pointers back here.

### 3.1.1 Documents — Database & Storage Bucket

```text
File: supabase/migrations/20260601000005_create_documents.sql
Action: Add
Phase: 3.1
Purpose: Persist per-application uploaded files. Adds a `documents` metadata table (RLS, same pattern as job_contexts) and a private Storage bucket. The server (service-role) mediates all access; the browser receives short-lived signed URLs.
Code logic: `documents` stores one row per uploaded file (`storage_path` points into the bucket; `file_name`/`mime_type`/`size_bytes` are metadata). FK to `applications(id) on delete cascade` so deleting an app removes its docs. Four own-row RLS policies + the shared `set_updated_at()` trigger. The bucket is created idempotently via `insert ... on conflict (id) do nothing` so re-applying is safe. No `storage.objects` policies are needed because the server uses the service-role client (which bypasses RLS) and hands the browser signed URLs.
```

```sql
-- DOCUMENTS: uploaded files attached to an application (resume, transcript, etc.).
-- Files live in the private 'application-documents' Storage bucket; this table
-- holds the metadata. The server (service-role) mediates all access and serves
-- files to the browser via short-lived signed URLs.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  mime_type text,
  size_bytes bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_documents_user_id on public.documents(user_id);
create index idx_documents_application on public.documents(application_id);

alter table public.documents enable row level security;

create policy "documents_select_own" on public.documents
  for select to authenticated using (auth.uid() = user_id);

create policy "documents_insert_own" on public.documents
  for insert to authenticated with check (auth.uid() = user_id);

create policy "documents_update_own" on public.documents
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "documents_delete_own" on public.documents
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_documents_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

-- Private bucket for the uploaded files. Idempotent so re-running the migration
-- (or applying it on an environment that already has the bucket) is safe.
insert into storage.buckets (id, name, public)
values ('application-documents', 'application-documents', false)
on conflict (id) do nothing;
```

### 3.1.2 Documents — Server Module (`server/src/modules/documents/`)

A new module mirroring `jobContexts/`. Uses **multer** (memory storage) on the upload route and the existing `supabaseAdmin` client + Supabase Storage.

```text
Dependency change (server/): npm install multer @types/multer
- multer is pinned to ^2.0.1 (1.x is flagged for known vulnerabilities; the 2.x memoryStorage / upload.array API is identical for our use).
app.ts: register the router →  app.use("/api/documents", documentsRouter);
(multer parses multipart only on its own routes, so the global express.json() is unaffected.)
```

```text
File: server/src/modules/documents/documentTypes.ts
Action: Add
Phase: 3.1
Purpose: Document row, API DTO (omits user_id + storage_path; adds a transient signed `url`), and row→DTO mapper.
```

```typescript
// Document model: a file uploaded against an application, stored in the private
// 'application-documents' Storage bucket. Plain TS only (matches the applications/
// jobContexts module split). The browser never gets the storage path directly;
// instead the DTO carries a short-lived signed `url`.

// snake_case row as stored in Postgres.
export type DocumentRow = {
  id: string;
  user_id: string;
  application_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
  updated_at: string;
};

// camelCase DTO for API responses (omits user_id + storage_path, like the other
// modules; adds a transient signed `url` the client uses to view/download).
export type DocumentDto = {
  id: string;
  applicationId: string;
  fileName: string;
  mimeType: string | null;
  sizeBytes: number | null;
  url: string | null;
  createdAt: string;
  updatedAt: string;
};

export function documentRowToDto(row: DocumentRow, url: string | null): DocumentDto {
  return {
    id: row.id,
    applicationId: row.application_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
```

```text
File: server/src/modules/documents/documentService.ts
Action: Add
Phase: 3.1
Purpose: list/upload/delete documents. Ownership-checks the application (like jobContextService); uploads buffers to Storage; generates signed URLs; cleans up Storage if the metadata insert fails.
```

```typescript
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "../../lib/supabase.js";
import { documentRowToDto } from "./documentTypes.js";
import type { DocumentDto, DocumentRow } from "./documentTypes.js";

const BUCKET = "application-documents";
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

// Confirms the application exists and belongs to the user. Mirrors the ownership
// check in jobContextService.analyzeJobDescription.
async function assertApplicationOwned(userId: string, applicationId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from("applications")
    .select("id")
    .eq("id", applicationId)
    .eq("user_id", userId)
    .single();

  if (error || !data) throw new Error("Application not found");
}

async function signUrl(storagePath: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
  if (error) return null;
  return data?.signedUrl ?? null;
}

export async function listDocuments(
  userId: string,
  applicationId: string
): Promise<DocumentDto[]> {
  const { data, error } = await supabaseAdmin
    .from("documents")
    .select("*")
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .order("created_at", { ascending: true });

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as DocumentRow[];
  return Promise.all(
    rows.map(async (row) => documentRowToDto(row, await signUrl(row.storage_path)))
  );
}

export async function uploadDocument(
  userId: string,
  applicationId: string,
  file: { originalname: string; mimetype: string; size: number; buffer: Buffer }
): Promise<DocumentDto> {
  await assertApplicationOwned(userId, applicationId);

  const storagePath = `${userId}/${applicationId}/${randomUUID()}-${file.originalname}`;

  const { error: uploadError } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(storagePath, file.buffer, {
      contentType: file.mimetype || "application/octet-stream",
      upsert: false,
    });

  if (uploadError) throw new Error(uploadError.message);

  const { data, error } = await supabaseAdmin
    .from("documents")
    .insert({
      user_id: userId,
      application_id: applicationId,
      file_name: file.originalname,
      storage_path: storagePath,
      mime_type: file.mimetype || null,
      size_bytes: file.size,
    })
    .select("*")
    .single();

  if (error) {
    // Best-effort cleanup so we don't leave an orphaned object in storage.
    await supabaseAdmin.storage.from(BUCKET).remove([storagePath]);
    throw new Error(error.message);
  }

  const row = data as DocumentRow;
  return documentRowToDto(row, await signUrl(row.storage_path));
}

export async function deleteDocument(
  userId: string,
  applicationId: string,
  documentId: string
): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from("documents")
    .select("*")
    .eq("id", documentId)
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .single();

  if (error || !data) throw new Error("Document not found");

  const row = data as DocumentRow;
  await supabaseAdmin.storage.from(BUCKET).remove([row.storage_path]);

  const { error: deleteError } = await supabaseAdmin
    .from("documents")
    .delete()
    .eq("id", documentId)
    .eq("user_id", userId);

  if (deleteError) throw new Error(deleteError.message);
}
```

```text
File: server/src/modules/documents/documentController.ts
Action: Add
Phase: 3.1
Purpose: Handlers for list / upload (multipart, reads req.files) / delete. Forwards errors to the central handler with next(err).
```

```typescript
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  deleteDocument,
  listDocuments,
  uploadDocument,
} from "./documentService.js";

function getApplicationIdParam(req: AuthenticatedRequest): string {
  const id = req.params.applicationId;
  if (typeof id !== "string" || id.length === 0) throw new Error("Missing application id");
  return id;
}

export async function listDocumentsHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const documents = await listDocuments(req.user.id, getApplicationIdParam(req));
    res.json({ documents });
  } catch (err) {
    next(err);
  }
}

export async function uploadDocumentsHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    // multer's `upload.array("files")` populates `req.files`.
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw new Error("No files provided");

    const applicationId = getApplicationIdParam(req);
    const documents = [];
    for (const file of files) {
      documents.push(await uploadDocument(req.user.id, applicationId, file));
    }
    res.status(201).json({ documents });
  } catch (err) {
    next(err);
  }
}

export async function deleteDocumentHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const documentId = req.params.documentId;
    if (typeof documentId !== "string" || documentId.length === 0) {
      throw new Error("Missing document id");
    }
    await deleteDocument(req.user.id, getApplicationIdParam(req), documentId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
```

```text
File: server/src/modules/documents/documentRoutes.ts
Action: Add
Phase: 3.1
Purpose: Router (requireAuth + wrap, same pattern as applicationRoutes). multer memoryStorage with a 10 MB / 10-file limit and an allowed-mime filter; rejections flow to the central error handler.
```

```typescript
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  deleteDocumentHandler,
  listDocumentsHandler,
  uploadDocumentsHandler,
} from "./documentController.js";

export const documentsRouter = Router();

documentsRouter.use(requireAuth);

const wrap =
  (
    handler: (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ) => Promise<unknown>
  ) =>
  (req: Request, res: Response, next: NextFunction) =>
    handler(req as AuthenticatedRequest, res, next);

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

// Buffer uploads in memory; the service streams them straight to Supabase Storage.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 }, // 10 MB per file, 10 files
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
});

documentsRouter.get("/:applicationId", wrap(listDocumentsHandler));
documentsRouter.post("/:applicationId", upload.array("files", 10), wrap(uploadDocumentsHandler));
documentsRouter.delete("/:applicationId/:documentId", wrap(deleteDocumentHandler));
```

### 3.1.3 Documents — Client (hook, helper, components)

```text
File: client/src/lib/api.ts
Action: Update (add apiUpload alongside the existing api)
Phase: 3.1
Purpose: Multipart upload helper. Sends FormData and intentionally omits Content-Type so the browser sets the multipart boundary; keeps the Bearer header. The JSON `api` is unchanged.
Update style: targeted addition — append this exported function.
```

```typescript
// Multipart upload helper for file endpoints. Unlike `api`, this sends a
// `FormData` body and intentionally omits `Content-Type` so the browser sets
// the multipart boundary itself. Files are appended under the `files` field,
// matching the server's `upload.array("files")`.
export async function apiUpload<T>(
  path: string,
  options: { files: File[]; accessToken: string }
): Promise<T> {
  const { files, accessToken } = options
  const form = new FormData()
  for (const file of files) {
    form.append('files', file)
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  })

  if (response.status === 204) {
    return undefined as T
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : null) ?? `Request failed with status ${response.status}`
    throw new Error(message)
  }

  return data as T
}
```

```text
File: client/src/features/applications/documentTypes.ts
Action: Add
Phase: 3.1
Purpose: Client mirror of the server DocumentDto (no shared package; same convention as jobContextTypes.ts).
```

```typescript
// Client mirror of server/src/modules/documents/documentTypes.ts (DocumentDto).
// Intentional duplication: there is no shared client/server package in this repo
// (job context + resume types are duplicated the same way). Keep both in sync.

export type DocumentDto = {
  id: string
  applicationId: string
  fileName: string
  mimeType: string | null
  sizeBytes: number | null
  url: string | null
  createdAt: string
  updatedAt: string
}
```

```text
File: client/src/features/applications/hooks/useDocuments.ts
Action: Add
Phase: 3.1
Purpose: List/upload/delete documents for one application (mirrors useJobContext). Also exports plain `uploadDocuments`/`listDocuments` functions so the Add-application flow can upload without a mounted hook. The load effect uses an inner async function (same `react-hooks/set-state-in-effect` consideration as useJobContext).
```

```typescript
import { useCallback, useEffect, useState } from 'react'
import { api, apiUpload } from '@/lib/api'
import type { DocumentDto } from '@/features/applications/documentTypes'

// Plain functions (no hook) so callers without a mounted hook — e.g. the
// "Add application" flow, which uploads right after creating the app — can
// reuse the exact same network logic.
export async function uploadDocuments(
  applicationId: string,
  files: File[],
  accessToken: string
): Promise<DocumentDto[]> {
  const data = await apiUpload<{ documents: DocumentDto[] }>(
    `/api/documents/${applicationId}`,
    { files, accessToken }
  )
  return data.documents
}

export async function listDocuments(
  applicationId: string,
  accessToken: string
): Promise<DocumentDto[]> {
  const data = await api<{ documents: DocumentDto[] }>(
    `/api/documents/${applicationId}`,
    { accessToken }
  )
  return data.documents
}

// Hook: loads, uploads and deletes documents for a single application. Mirrors
// useJobContext (load on mount, expose async actions that update local state).
export function useDocuments(applicationId: string, accessToken: string | null) {
  const [documents, setDocuments] = useState<DocumentDto[]>([])
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken) return
    let active = true
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const docs = await listDocuments(applicationId, accessToken)
        if (active) setDocuments(docs)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load documents')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [applicationId, accessToken])

  const upload = useCallback(
    async (files: File[]) => {
      if (!accessToken) throw new Error('Not authenticated')
      if (files.length === 0) return
      setUploading(true)
      setError(null)
      try {
        const created = await uploadDocuments(applicationId, files, accessToken)
        setDocuments((prev) => [...prev, ...created])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload documents')
        throw err
      } finally {
        setUploading(false)
      }
    },
    [applicationId, accessToken]
  )

  const remove = useCallback(
    async (documentId: string) => {
      if (!accessToken) throw new Error('Not authenticated')
      setError(null)
      try {
        await api<void>(`/api/documents/${applicationId}/${documentId}`, {
          method: 'DELETE',
          accessToken,
        })
        setDocuments((prev) => prev.filter((d) => d.id !== documentId))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete document')
        throw err
      }
    },
    [applicationId, accessToken]
  )

  return { documents, loading, uploading, error, upload, remove }
}
```

```text
File: client/src/features/applications/components/DocumentUploadSection.tsx
Action: Add (extracted from KanbanBoard's old inline component, made reusable)
Phase: 3.1
Purpose: Presentational drag-and-drop zone + file list + image preview. Used by both the detail panel (persisted docs) and the Add form (pending local files). `useId` gives each instance a unique input id; optional `onRemove` + `busy` props.
```

```tsx
import { useId, useState } from 'react'

// A single item to display in the list. Works for both persisted documents
// (signed `url`, server `mimeType`) and not-yet-uploaded files selected on the
// Add page (object-URL `url`, the File's `type`).
export type DocumentDisplayItem = {
  id: string
  name: string
  type: string | null
  url: string | null
}

interface Props {
  documents: DocumentDisplayItem[]
  onAddDocuments: (files: FileList) => void
  onRemove?: (id: string) => void
  busy?: boolean
}

// Presentational drag-and-drop document zone. Stateless except for the local
// image preview. Parents decide where the files go (upload immediately in the
// detail panel, or hold locally on the Add page).
export function DocumentUploadSection({ documents, onAddDocuments, onRemove, busy }: Props) {
  const inputId = useId()
  const [previewDocument, setPreviewDocument] = useState<DocumentDisplayItem | null>(null)

  function handleFiles(files: FileList | null) {
    if (files && files.length > 0) {
      onAddDocuments(files)
    }
  }

  return (
    <div className="pt-2">
      <p className="text-xs font-medium text-gray-500 mb-1">Documents</p>
      <input
        id={inputId}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          handleFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <label
        htmlFor={inputId}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          handleFiles(event.dataTransfer.files)
        }}
        className="block rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-xs text-gray-500 hover:border-gray-300 hover:bg-gray-50 cursor-pointer"
      >
        {busy ? 'Uploading…' : 'Drop files here or browse'}
      </label>
      {documents.length > 0 && (
        <div className="mt-2 space-y-1">
          {documents.map((document) => (
            <div key={document.id} className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPreviewDocument(document)}
                className="flex-1 text-left text-sm text-blue-600 hover:underline truncate"
              >
                {document.name}
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={() => {
                    if (previewDocument?.id === document.id) setPreviewDocument(null)
                    onRemove(document.id)
                  }}
                  className="text-xs text-gray-400 hover:text-red-600 flex-shrink-0"
                  aria-label={`Remove ${document.name}`}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {previewDocument && (
        <div className="mt-3 rounded-lg border border-gray-100 bg-gray-50 p-2">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="text-xs font-medium text-gray-600 truncate">{previewDocument.name}</p>
            {previewDocument.url && (
              <a
                href={previewDocument.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-blue-600 hover:underline flex-shrink-0"
              >
                Open file
              </a>
            )}
          </div>
          {previewDocument.type?.startsWith('image/') && previewDocument.url ? (
            <img
              src={previewDocument.url}
              alt={previewDocument.name}
              className="max-h-64 w-full rounded-md object-contain bg-white"
            />
          ) : (
            <p className="text-xs text-gray-500">
              Preview is only available for images. Use Open file to view this document.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
```

```text
File: client/src/features/applications/components/ApplicationDocumentsSection.tsx
Action: Add
Phase: 3.1
Purpose: Detail-panel container — wraps useDocuments and renders DocumentUploadSection (uploads/deletes persist). Mounted only while the modal is open (same pattern as ApplicationJobContextTab).
```

```tsx
import { useDocuments } from '@/features/applications/hooks/useDocuments'
import { DocumentUploadSection, type DocumentDisplayItem } from './DocumentUploadSection'

interface Props {
  applicationId: string
  accessToken: string
}

// Detail-panel documents section: persists uploads to the backend via
// useDocuments. Mirrors how ApplicationJobContextTab wraps useJobContext, so the
// hook is only mounted while the panel is open.
export function ApplicationDocumentsSection({ applicationId, accessToken }: Props) {
  const { documents, loading, uploading, error, upload, remove } = useDocuments(
    applicationId,
    accessToken
  )

  const items: DocumentDisplayItem[] = documents.map((doc) => ({
    id: doc.id,
    name: doc.fileName,
    type: doc.mimeType,
    url: doc.url,
  }))

  return (
    <div>
      <DocumentUploadSection
        documents={items}
        busy={uploading}
        onAddDocuments={(files) => void upload(Array.from(files))}
        onRemove={(id) => void remove(id)}
      />
      {loading && <p className="text-xs text-gray-400 mt-1">Loading documents…</p>}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  )
}
```

### 3.1.4 Job Description — shared input component

```text
File: client/src/features/applications/components/JobDescriptionFields.tsx
Action: Add
Phase: 3.1
Purpose: Presentational Job-URL + Job-description inputs, shared by the Add form and the Job Context tab so the paste-and-analyze UI stays consistent. `showUrl` (default true) hides the URL field on the Add page, which already has a "Listing URL" field that doubles as the source URL.
```

```tsx
interface Props {
  jobDescription: string
  onJobDescriptionChange: (value: string) => void
  sourceUrl?: string
  onSourceUrlChange?: (value: string) => void
  // When false, the optional Job URL input is hidden. The Add page hides it
  // because it already has a "Listing URL" field that doubles as the source URL.
  showUrl?: boolean
  rows?: number
  disabled?: boolean
}

// Presentational Job-URL + Job-description inputs, shared by the Add form and the
// Job Context tab so the paste-and-analyze UI stays consistent.
export function JobDescriptionFields({
  jobDescription,
  onJobDescriptionChange,
  sourceUrl = '',
  onSourceUrlChange,
  showUrl = true,
  rows = 8,
  disabled = false,
}: Props) {
  return (
    <div className="space-y-3">
      {showUrl && (
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Job URL (optional)</label>
          <input
            type="url"
            placeholder="https://company.com/jobs/…"
            value={sourceUrl}
            onChange={(e) => onSourceUrlChange?.(e.target.value)}
            disabled={disabled}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
          />
        </div>
      )}
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1">Job description</label>
        <textarea
          placeholder="Paste the full job description here…"
          value={jobDescription}
          onChange={(e) => onJobDescriptionChange(e.target.value)}
          rows={rows}
          disabled={disabled}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 resize-none"
        />
      </div>
    </div>
  )
}
```

### 3.1.5 Add Application form — JD + documents (gated)

```text
File: client/src/features/applications/components/AddApplicationForm.tsx
Action: Update
Phase: 3.1
Purpose: When `enableJobAndDocuments` is set (Add usage only — the Edit usage leaves it off), render a JD textarea (no URL field — reuses Listing URL) + a pending-mode document drop zone, and extend the submit payload. Also caps the card height + scrolls (it's now taller), and shows a "Saving…" state while post-create work runs.
Code logic: A new exported `AddApplicationSubmit` type extends the app fields with optional `documents: File[]` and `jobDescription: string`. Dropped files are held locally as `{ id, file, url }` (object-URL previews) until submit; on submit they're handed back to the parent as `File[]`. The JD textarea uses `JobDescriptionFields` with `showUrl={false}`.
Update style: targeted — add imports, the export type + prop, the pending-files/JD state + handlers, the gated JSX, and `max-h-[90vh] overflow-y-auto` on the card.
```

New imports + submit type + prop:

```tsx
import { DocumentUploadSection, type DocumentDisplayItem } from './DocumentUploadSection'
import { JobDescriptionFields } from './JobDescriptionFields'

// Submit payload: the application fields plus, when `enableJobAndDocuments` is on,
// the files to upload and the JD to analyze once the application has been created.
export type AddApplicationSubmit = Omit<Application, 'id' | 'createdAt'> & {
  documents?: File[]
  jobDescription?: string
}

// Props gains:  enableJobAndDocuments?: boolean
// onSubmit is retyped to: (data: AddApplicationSubmit) => void | Promise<void>
```

State + handlers + submit (added to the component):

```tsx
  const [submitting, setSubmitting] = useState(false)
  // Files chosen before the application exists. Held locally with object-URL
  // previews and uploaded by the parent once the application is created.
  const [pendingDocs, setPendingDocs] = useState<{ id: string; file: File; url: string }[]>([])
  const [jobDescription, setJobDescription] = useState('')

  function handleAddFiles(files: FileList) {
    const added = Array.from(files).map((file, i) => ({
      id: `${Date.now()}-${i}-${file.name}`,
      file,
      url: URL.createObjectURL(file),
    }))
    setPendingDocs((prev) => [...prev, ...added])
  }

  function handleRemoveFile(id: string) {
    setPendingDocs((prev) => {
      const found = prev.find((d) => d.id === id)
      if (found) URL.revokeObjectURL(found.url)
      return prev.filter((d) => d.id !== id)
    })
  }

  const docItems: DocumentDisplayItem[] = pendingDocs.map((d) => ({
    id: d.id, name: d.file.name, type: d.file.type, url: d.url,
  }))

  // handleSubmit now sets `submitting`, and (when enabled) includes:
  //   documents: pendingDocs.map((d) => d.file), jobDescription: jobDescription.trim()
```

Gated JSX (rendered only when `enableJobAndDocuments`, after the Notes field) + card class change:

```tsx
  // Card root: add  max-h-[90vh] overflow-y-auto  so the (now taller) form scrolls.
  {enableJobAndDocuments && (
    <>
      <div className="mb-4">
        <label className="text-xs text-gray-500 mb-1 block">
          Job description <span className="text-gray-400">(optional — for AI analysis)</span>
        </label>
        <JobDescriptionFields
          jobDescription={jobDescription}
          onJobDescriptionChange={setJobDescription}
          showUrl={false}
          rows={5}
          disabled={submitting}
        />
        <p className="text-[11px] text-gray-400 mt-1">
          Paste the full posting to auto-analyze it after saving. Uses the Listing URL above as the source.
        </p>
      </div>
      <div className="mb-4">
        <DocumentUploadSection
          documents={docItems}
          onAddDocuments={handleAddFiles}
          onRemove={handleRemoveFile}
        />
      </div>
    </>
  )}
```

### 3.1.6 KanbanBoard — create-then-upload-then-analyze

```text
File: client/src/features/kanban/components/KanbanBoard.tsx
Action: Update
Phase: 3.1
Purpose: Pass `enableJobAndDocuments` to the Add form; rewrite `handleAdd` to create the app first, then (non-blocking) upload dropped files and auto-analyze a pasted JD; remove the old in-memory document state; surface post-create errors after the form closes. (The detail-modal body + scroll fix are in §7.7.)
Code logic: `handleAdd` destructures `{ documents, jobDescription, ...appFields }`, calls `create(appFields)`, then — guarded by try/catch so a failure never loses the created app — `uploadDocuments(newApp.id, …)` and, if the JD is ≥50 chars, `analyzeJobContext(newApp.id, { sourceUrl: newApp.url || null, pastedJobDescription }, accessToken)`. On success it opens the new app's detail panel (Job Context tab if analyzed). Removed: `documentsByApplication`, `handleAddDocuments`, `selectedDocuments`, the `UploadedDocument` type, and the inline `DocumentUploadSection`.
Update style: targeted — imports, handleAdd body, the `enableJobAndDocuments` prop on the Add form, and a board-level submitError banner.
```

```tsx
import { AddApplicationForm, type AddApplicationSubmit } from '@/features/applications/components/AddApplicationForm'
import { ApplicationDocumentsSection } from '@/features/applications/components/ApplicationDocumentsSection'
import { uploadDocuments } from '@/features/applications/hooks/useDocuments'
import { analyzeJobContext } from '@/features/applications/hooks/useJobContext'

// ...

  async function handleAdd(data: AddApplicationSubmit) {
    try {
      setSubmitError(null)
      const { documents, jobDescription, ...appFields } = data
      const newApp = await create(appFields)

      if (documents && documents.length > 0) {
        try {
          await uploadDocuments(newApp.id, documents, accessToken)
        } catch (err) {
          setSubmitError(
            `Application saved, but document upload failed: ${
              err instanceof Error ? err.message : 'unknown error'
            }`
          )
        }
      }

      let analyzed = false
      if (jobDescription && jobDescription.trim().length >= 50) {
        try {
          await analyzeJobContext(
            newApp.id,
            { sourceUrl: newApp.url || null, pastedJobDescription: jobDescription },
            accessToken
          )
          analyzed = true
        } catch (err) {
          setSubmitError(
            `Application saved, but job analysis failed: ${
              err instanceof Error ? err.message : 'unknown error'
            }`
          )
        }
      }

      setShowForm(false)
      setAddPrefill(undefined)

      // Surface the new application so uploaded docs / analysis are visible.
      if ((documents && documents.length > 0) || analyzed) {
        setDetailsTab(analyzed ? 'jobContext' : 'overview')
        setSelectedApp(newApp)
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to create')
    }
  }

  // The Add-form overlay passes the new flag:  <AddApplicationForm ... enableJobAndDocuments ... />
  // A board-level banner surfaces post-create failures once the form has closed:
  //   {submitError && !showForm && !editingApp && (
  //     <div className="px-5 py-2 text-xs text-red-600">{submitError}</div>
  //   )}
```

> **Superseded 2026-06-04 (see §3.2.10):** the `await analyzeJobContext(...)` shown above blocked the
> "Saving…" state for ~20s. `handleAdd` was changed so the JD analysis runs **in the background**
> (fire-and-forget) — the form closes immediately and the Job Context fills in when ready. The
> auto-open-on-success behaviour was removed. See §3.2.10 for the new `handleAdd`.

### 3.1.7 Verification performed

- `server`: `npm install` (multer 2.x), `npm run typecheck` — pass.
- `client`: `npm run lint` (also fixed a pre-existing `react-hooks/set-state-in-effect` violation in `useJobContext`) and `npm run build` — pass.
- DB: applied **non-destructively** with `supabase migration up` (not `db reset`, to preserve local data); confirmed the `documents` table + private `application-documents` bucket exist.
- Live storage round-trip against a real application: upload → metadata row → signed URL → `fetch` 200 (correct bytes) → delete — pass.
- Not yet browser-clicked end-to-end (no browser-automation tooling locally).

### 3.1.8 How this interacts with the remaining phases

- **Phase 4 (tailoring)** is unaffected — these changes touch applications/documents/job-context UI, not the tailoring backend.
- **Phase 5 (versioning)** `source_document_id` on `resumes` is still a nullable `uuid` with **no FK**; it could now optionally reference `public.documents(id)`, but that wiring was **not** added here.
- The `confidence` field the AI returns is stored-but-not-displayed in the Job Context tab (display choice, not a bug). *(Historical note: `responsibilities`, `softSkillKeywords`, `resumeSignalsWanted`, and `tailoringStrategy` were also stored-but-unused and have since been removed entirely; `technicalKeywords` remains because tailoring and scoring-fallback consume it.)*

---

## Phase 3.2 — Resume Editor, Upload-Parse, AI Builder Workspace & Async JD Analysis (2026-06-04)

> Like §3.1, this section documents **code that was actually implemented and verified**, not a plan.
> It closes the "no structured resume editor" gap from §17 and turns the bare AI-Builder match screen
> into the mocked workspace, plus makes the Add-application JD analysis non-blocking.
>
> **What the user asked for, and what was built:**
> 1. **Tap a resume** → see it rendered like a document and **edit** it (persists).
> 2. **Get content in two ways:** a structured form **and** **upload a PDF → Gemini parses it** into the
>    structured resume. The PDF drop zone is available both in the editor **and** in the "Create new resume" modal.
> 3. **Open in AI Builder** → a workspace: left = sections list + per-section **Tailor** buttons + an
>    **Application Fit** panel (reusing the §7 match analysis); centre = the selected section's content with
>    Tailor buttons; right = a **Live Preview** of the resume.
> 4. **Async JD analysis:** saving an application with a pasted JD no longer blocks ~20s — the analysis
>    runs in the **background** and the Job Context fills in when ready.
>
> **Deferred (placed but inert / not built):** AI *tailoring* suggestions (§8), "Save Master"/"Save Version"
> (§9) and "Export PDF" (§10). The Tailor buttons render but are disabled.
>
> All resume types/factories already existed in [resumes/types.ts](InternshipTracker/client/src/features/resumes/types.ts);
> the server already had `GET/PATCH /api/resumes/:id` and `resumeJsonSchema`. The larger client components
> (`ResumeEditor`, `ResumeDetailPage`, `AIResumeBuilderPage`) are summarised step-by-step with key excerpts
> — their **complete source lives at the cited paths in the repo**.

### 3.2.1 Backend (new) — `server/src/modules/ai/resumeParseAiService.ts`

**What it does:** turns an uploaded PDF (or pasted text) into a valid `ResumeJson` using Gemini, mirroring
the proven `jobContextAiService` pattern.

**Steps:**
1. `getClient()` lazily builds the Gemini client and throws a clear error if `GEMINI_API_KEY` is missing
   (so the server still boots without a key).
2. For a **PDF**, the bytes are sent to Gemini *natively* as an `inlineData` part (base64) — Gemini 2.5
   reads PDFs directly, so **no `pdf-parse` dependency** is needed. For **text**, it's inlined in the prompt.
3. The prompt asks for the exact `ResumeJson` shape and tells the model **not** to invent facts and **not**
   to include `id`s (the server assigns them).
4. The model's JSON is **normalized** defensively (`normalizeResumeJson`): coerce missing strings/arrays,
   assign a fresh `randomUUID()` to every entry/bullet, default `isIncluded` to `true`.
5. `resumeJsonSchema.parse(...)` is the final guard — a bad shape throws `ZodError` → the central handler
   returns HTTP 400.

```typescript
import { randomUUID } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";
import type {
  EducationEntry, ExperienceEntry, ProjectEntry, ResumeBullet, ResumeJson,
} from "../resumes/resumeTypes.js";
import { resumeJsonSchema } from "../resumes/resumeSchema.js";

function getClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured on the server");
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

// --- defensive coercion helpers (model output is untrusted) ---
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const optStr = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim().length > 0 ? v : undefined;
const strArray = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function normalizeBullet(raw: unknown): ResumeBullet {
  if (typeof raw === "string") return { id: randomUUID(), text: raw, tags: [], technologies: [], metrics: [] };
  const b = (raw ?? {}) as Record<string, unknown>;
  return {
    id: randomUUID(), text: str(b.text), tags: strArray(b.tags),
    technologies: strArray(b.technologies), metrics: strArray(b.metrics),
    impact: optStr(b.impact), evidenceNotes: optStr(b.evidenceNotes),
  };
}
function normalizeEducation(raw: unknown): EducationEntry {
  const e = (raw ?? {}) as Record<string, unknown>;
  return { id: randomUUID(), institution: str(e.institution), qualification: str(e.qualification),
    startDate: optStr(e.startDate), endDate: optStr(e.endDate), grade: optStr(e.grade),
    bullets: asArray(e.bullets).map(normalizeBullet) };
}
function normalizeProject(raw: unknown): ProjectEntry {
  const p = (raw ?? {}) as Record<string, unknown>;
  return { id: randomUUID(), name: str(p.name), technologies: strArray(p.technologies),
    startDate: optStr(p.startDate), endDate: optStr(p.endDate),
    bullets: asArray(p.bullets).map(normalizeBullet), isIncluded: true };
}
function normalizeExperience(raw: unknown): ExperienceEntry {
  const x = (raw ?? {}) as Record<string, unknown>;
  return { id: randomUUID(), organisation: str(x.organisation), role: str(x.role), location: optStr(x.location),
    startDate: optStr(x.startDate), endDate: optStr(x.endDate),
    bullets: asArray(x.bullets).map(normalizeBullet), isIncluded: true };
}
function normalizeResumeJson(raw: unknown): ResumeJson {
  const r = (raw ?? {}) as Record<string, unknown>;
  const contact = (r.contact ?? {}) as Record<string, unknown>;
  const summary = (r.summary ?? {}) as Record<string, unknown>;
  const skills = (r.skillsInterests ?? {}) as Record<string, unknown>;
  const normalized: ResumeJson = {
    contact: { fullName: str(contact.fullName), phone: optStr(contact.phone), email: optStr(contact.email),
      linkedin: optStr(contact.linkedin), github: optStr(contact.github), portfolio: optStr(contact.portfolio) },
    summary: { text: str(summary.text) },
    education: asArray(r.education).map(normalizeEducation),
    personalProjects: asArray(r.personalProjects).map(normalizeProject),
    professionalExperience: asArray(r.professionalExperience).map(normalizeExperience),
    skillsInterests: { technicalSkills: strArray(skills.technicalSkills), tools: strArray(skills.tools),
      interests: strArray(skills.interests) },
  };
  return resumeJsonSchema.parse(normalized); // final guard → ZodError ⇒ 400
}

const SYSTEM_PROMPT = [
  "You are a resume parser for a structured resume builder.",
  "Extract the resume into the exact JSON shape requested.",
  "Use ONLY information present in the resume; do not invent facts.",
  "Split each role/project's description into separate bullet objects.",
  "When a bullet mentions tools or languages, copy them into `technologies`.",
  "When a bullet contains numbers/quantified outcomes, copy them into `metrics`.",
  "Do not include id fields — they are assigned by the server.",
  "Respond with a single JSON object only — no prose, no markdown.",
].join(" ");

const SHAPE_PROMPT = `Return JSON with exactly these keys: { "contact": {...}, "summary": { "text": string },
"education": [...], "personalProjects": [...], "professionalExperience": [...], "skillsInterests": {...} }
Omit any field you cannot find rather than guessing.`; // (full shape in repo)

export async function parseResumeWithAi(input: {
  buffer?: Buffer; mimeType?: string; text?: string;
}): Promise<ResumeJson> {
  const ai = getClient();
  const contents: unknown[] = [{ text: SHAPE_PROMPT }];
  if (input.buffer && input.mimeType === "application/pdf") {
    contents.push({ inlineData: { mimeType: "application/pdf", data: input.buffer.toString("base64") } });
  } else {
    const text = input.text ?? input.buffer?.toString("utf-8") ?? "";
    if (text.trim().length === 0) throw new Error("No resume content provided");
    contents.push({ text: `Resume text:\n"""\n${text}\n"""` });
  }
  const response = await ai.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: contents as never, // SDK Part[] — cast off its verbose typings
    config: { systemInstruction: SYSTEM_PROMPT, temperature: 0, responseMimeType: "application/json" },
  });
  const content = response.text;
  if (!content) throw new Error("Empty AI response");
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { throw new Error("AI did not return valid JSON"); }
  return normalizeResumeJson(parsed);
}
```

### 3.2.2 Backend (update) — `parseResumeHandler` in `resumeController.ts`

**What it does:** the HTTP handler for parsing. **Stateless** — it returns the parsed JSON for the client to
review and save; it does **not** write to the DB.

**Steps:** (1) read the uploaded file from `req.files?.[0]` (multipart) or `req.body.text`; (2) 400 if neither
is present; (3) call `parseResumeWithAi`; (4) respond `{ resumeJson }`.

```typescript
import { parseResumeWithAi } from "../ai/resumeParseAiService.js";

export async function parseResumeHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const file = files[0];
    const text = typeof req.body?.text === "string" ? req.body.text : undefined;
    if (!file && (!text || text.trim().length === 0)) {
      res.status(400).json({ error: "Provide a PDF file or resume text" });
      return;
    }
    const resumeJson = await parseResumeWithAi({ buffer: file?.buffer, mimeType: file?.mimetype, text });
    res.json({ resumeJson });
  } catch (err) { next(err); }
}
```

### 3.2.3 Backend (update) — `/parse` route in `resumeRoutes.ts`

**What it does:** registers `POST /api/resumes/parse` with a `multer` memory-storage instance (10 MB, PDF/text
allowlist), copied from `documentRoutes`.

**Steps:** (1) build a `parseUpload` multer instance; (2) declare the route **before** the `/:id` routes so
`/parse` isn't captured as an id; (3) use `upload.array("files", 1)` so the client can reuse the existing
`apiUpload` helper (which posts under the `files` field).

```typescript
import multer from "multer";
const ALLOWED_PARSE_MIME = new Set(["application/pdf", "text/plain"]);
const parseUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    ALLOWED_PARSE_MIME.has(file.mimetype) ? cb(null, true) : cb(new Error(`Unsupported file type: ${file.mimetype}. Upload a PDF.`)),
});
// declared BEFORE "/:id":
resumesRouter.post("/parse", parseUpload.array("files", 1), wrap(parseResumeHandler));
```

### 3.2.4 Client (new) — `hooks/useResume.ts` + `parseResume`

**What it does:** loads a single resume (`GET /api/resumes/:id`) and saves it (`PATCH`); also exports a plain
`parseResume(files)` so the editor and the create modal can both call the parser without a hook.

**Steps:** (1) `parseResume` uploads via the existing `apiUpload` helper and returns `{ resumeJson }`; (2) the
hook fetches on mount using the lint-safe inner-`async` effect (same pattern as `useDocuments`); (3) `save(patch)`
PATCHes and updates local state.

```typescript
import { useCallback, useEffect, useState } from 'react'
import { api, apiUpload } from '@/lib/api'
import type { ResumeDto, ResumeJson, UpdateResumeRequest } from '@/features/resumes/types'

export async function parseResume(files: File[], accessToken: string): Promise<ResumeJson> {
  const data = await apiUpload<{ resumeJson: ResumeJson }>('/api/resumes/parse', { files, accessToken })
  return data.resumeJson
}

export function useResume(resumeId: string | null, accessToken: string | null) {
  const [resume, setResume] = useState<ResumeDto | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken || !resumeId) return
    let active = true
    const load = async () => {
      setLoading(true); setError(null)
      try {
        const data = await api<{ resume: ResumeDto }>(`/api/resumes/${resumeId}`, { accessToken })
        if (active) setResume(data.resume)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load resume')
      } finally { if (active) setLoading(false) }
    }
    void load()
    return () => { active = false }
  }, [resumeId, accessToken])

  const save = useCallback(async (patch: UpdateResumeRequest) => {
    if (!accessToken || !resumeId) throw new Error('Not authenticated')
    setSaving(true); setError(null)
    try {
      const data = await api<{ resume: ResumeDto }>(`/api/resumes/${resumeId}`, { method: 'PATCH', accessToken, body: patch })
      setResume(data.resume); return data.resume
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save resume'); throw err
    } finally { setSaving(false) }
  }, [resumeId, accessToken])

  return { resume, loading, saving, error, save }
}
```

### 3.2.5 Client (new) — `components/ResumePreview.tsx` (shared renderer)

**What it does:** a pure presentational component that renders a `ResumeJson` as a formatted resume document.
Used by both the detail page and the AI Builder's Live Preview.

**Steps:** (1) build a contact line by joining the non-empty contact fields with `•`; (2) render Summary,
Education, Personal Projects, Professional Experience, Skills — **projects/experience are filtered to
`isIncluded`** so excluded items don't show; (3) each entry shows a title + date range + its bullets.
Full source: [ResumePreview.tsx](InternshipTracker/client/src/features/resumes/components/ResumePreview.tsx).

```tsx
export function ResumePreview({ resumeJson, className }: { resumeJson: ResumeJson; className?: string }) {
  const { contact, summary, education, personalProjects, professionalExperience, skillsInterests } = resumeJson
  const contactLine = [contact.phone, contact.email, contact.linkedin, contact.github, contact.portfolio]
    .filter((x): x is string => Boolean(x && x.trim())).join(' • ')
  const includedProjects = personalProjects.filter((p) => p.isIncluded)
  const includedExperience = professionalExperience.filter((x) => x.isIncluded)
  // …renders header (name + contactLine), then Summary / Education / Projects / Experience / Skills sections,
  //   each with a <SectionHeading> and bulleted entries. (~140 lines; see file.)
}
```

### 3.2.6 Client (new) — `components/ResumeEditor.tsx` (structured form)

**What it does:** a **controlled** form (`value: ResumeJson`, `onChange`) for editing every section. The parent
owns the draft + Save/Cancel.

**Steps:**
1. Small reusable inputs: `Field` (label + text input), `CommaList` (edits a `string[]` as a comma-joined field),
   `BulletsEditor` (add/edit/remove bullet texts — **existing bullet metadata like `technologies`/`tags` is
   preserved on edit** by spreading the old bullet), `Section`/`EntryCard` wrappers.
2. A `patch(partial)` helper does immutable updates: `onChange({ ...value, ...partial })`.
3. Each list section (Education, Personal Projects, Professional Experience) maps its entries to an `EntryCard`
   with the right `Field`s + `BulletsEditor`, an `isIncluded` checkbox (projects/experience), a **Remove** button,
   and an **+ Add** button that appends via the existing factory (`createEmptyEducationEntry`, etc.).
4. Skills uses three `CommaList`s.

Full source: [ResumeEditor.tsx](InternshipTracker/client/src/features/resumes/components/ResumeEditor.tsx). Key shape:

```tsx
export function ResumeEditor({ value, onChange }: { value: ResumeJson; onChange: (next: ResumeJson) => void }) {
  function patch(p: Partial<ResumeJson>) { onChange({ ...value, ...p }) }
  // updateEducation/updateProject/updateExperience(id, partial) map over the array immutably.
  // <Section>s for Contact, Summary, Education, Personal Projects, Professional Experience, Skills & Interests.
  // Adds use createEmpty* factories; bullets via <BulletsEditor> (+ Add bullet / ✕ remove).
}
```

### 3.2.7 Client (new) — `components/ResumeDetailPage.tsx` (the "tap a resume" screen)

**What it does:** view a resume rendered, switch to edit, upload a PDF to populate, and save.

**Steps:**
1. `useResume(resumeId)` loads the resume. **View mode** shows `<ResumePreview>` + an **Edit** button.
2. **Edit** copies the resume into a local `draft` (`structuredClone`) and a `draftTitle`, then renders
   `<ResumeEditor value={draft} onChange={setDraft}>` on the left and a live `<ResumePreview resumeJson={draft}>`
   on the right.
3. **Upload PDF** (a hidden file input) calls `parseResume([file])`; on success it replaces `draft` with the
   parsed JSON and shows "Parsed — review & Save" (nothing is saved until the user clicks Save).
4. **Save** calls `save({ title, resumeJson: draft })` (PATCH) and returns to view mode; **Cancel** discards the draft.

Full source: [ResumeDetailPage.tsx](InternshipTracker/client/src/features/resumes/components/ResumeDetailPage.tsx).

### 3.2.8 Client (rewrite) — `components/AIResumeBuilderPage.tsx` (the workspace)

**What it does:** replaces the old two-dropdown match screen with the mocked 3-pane workspace, opened for a
specific resume.

**Steps:**
1. Props gain an optional `resumeId`. If absent (opened from the Kanban topbar) a **resume picker** `<select>`
   is shown; once chosen, the workspace renders. The chosen/passed id loads via `useResume`.
2. **Top bar:** resume title, a **Target application** `<select>` (`useApplications`), and a **Job Context:
   Ready/None** badge driven by `useJobContext(applicationId, applicationId ? accessToken : null)` (passing a
   `null` token when no app is selected means **no fetch**).
3. **Application Fit (left):** an effect auto-runs `POST /api/resumes/:id/match-analysis` when a resume + a target
   with a **ready** job context are selected, and renders the result with the existing `<JobMatchAnalysis>`. The
   fetch lives inside an inner `async` function (lint-safe). Otherwise it shows an "analyze the JD first" hint.
4. **Sections list (left):** the five sections, each row with a **deferred** `TailorButton`.
5. **Centre:** a read-only view of the selected section's items, each with a deferred Tailor button (+ a section
   "Tailor with AI"). Editing happens on the detail page, so this pane is display-only.
6. **Right:** the **Live Preview** = `<ResumePreview resumeJson={resume.resumeJson} />`.
7. `TailorButton` is rendered **disabled** with `title="AI tailoring — coming in a later phase"` — the buttons
   exist but do nothing (per the locked scope).

Full source: [AIResumeBuilderPage.tsx](InternshipTracker/client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx).

### 3.2.9 Client (updates) — routing + the Create modal drag-and-drop

**`App.tsx`** — adds a `'resumeDetail'` view and a `selectedResumeId` state:
- `ResumeLibraryPage` now also receives `onOpenResume(id)` (→ set id + `'resumeDetail'`) and `onOpenInBuilder(id)`
  (→ set id + `'aiResumeBuilder'`); its topbar `onOpenAIBuilder` clears the id (picker fallback).
- A new block renders `<ResumeDetailPage resumeId={selectedResumeId} …/>` for `'resumeDetail'`.
- `<AIResumeBuilderPage resumeId={selectedResumeId} …/>` is passed the id; the Kanban topbar entry clears it.

**`ResumeLibraryPage.tsx`** — threads `onOpenResume` / `onOpenInBuilder(resume.id)` to each card.

**`ResumeCard.tsx`** — the title/body is now a button calling `onOpen()`, plus an explicit **Open** button (the
existing "Open in AI Builder" / "Delete" remain).

**`CreateResumeModal.tsx`** (drag-and-drop on create) — **What it does:** lets you drop/browse a PDF while
creating a resume; if provided, the new resume is created **populated from the parse** instead of empty.
**Steps:** (1) takes a new `accessToken` prop; (2) a drop zone (`onDragOver`/`onDrop` + hidden file input) calls
`parseResume([file])` and stores the result in `parsed`; (3) if the title is blank it's pre-filled from the parsed
name; (4) **Create** sends `resumeJson: parsed ?? createEmptyResume(fullName)`; (5) a **Clear** button reverts to
the manual path. Full source: [CreateResumeModal.tsx](InternshipTracker/client/src/features/resumes/components/CreateResumeModal.tsx). Core logic:

```tsx
async function handleFile(files: FileList | null) {
  const file = files?.[0]; if (!file) return
  setParsing(true); setParseError(null)
  try {
    const resumeJson = await parseResume([file], accessToken)
    setParsed(resumeJson); setFileName(file.name)
    if (!title.trim() && resumeJson.contact.fullName) setTitle(`${resumeJson.contact.fullName} — Resume`)
  } catch (err) { setParseError(err instanceof Error ? err.message : 'Failed to parse the file') }
  finally { setParsing(false) }
}
async function handleCreate() {
  if (!title.trim()) return
  setSubmitting(true)
  try {
    await onCreate({ title: title.trim(), resumeJson: parsed ?? createEmptyResume(fullName.trim()) })
    onClose()
  } finally { setSubmitting(false) }
}
```

### 3.2.10 Async background JD analysis (saving an application no longer blocks ~20s)

This rectifies §3.1.6 (which `await`ed the AI call) and §7.6 (`useJobContext`).

**`useJobContext.ts` (update)** — add a third `reloadToken = 0` param and include it in the effect deps, so a
caller can force a re-fetch:
```typescript
export function useJobContext(applicationId: string, accessToken: string | null, reloadToken = 0) {
  useEffect(() => { /* …async load… */ }, [applicationId, accessToken, reloadToken])
  // …
}
```

**`ApplicationJobContextTab.tsx` (update)** — accepts `pendingAnalysis?` and `reloadKey?`. It passes `reloadKey`
into `useJobContext` (so the open tab refetches when the background job finishes), and when a background analysis
is still running with nothing saved yet it shows a spinner + *"Analyzing the job description… you can close this
and check back"* instead of the empty paste form:
```tsx
const { jobContext, loading, analyzing, error, analyzeJob } = useJobContext(applicationId, accessToken, reloadKey)
if (!jobContext && pendingAnalysis && !editing) {
  return (<div className="…"><span className="…animate-spin…"/> Analyzing the job description… </div>)
}
```

**`KanbanBoard.tsx` (update)** — the heart of the change. `handleAdd` now creates the app + uploads docs (fast),
**closes the form immediately**, then fires the JD analysis **without `await`** (fire-and-forget). Two new state
values track progress: `analyzingAppIds` (which apps are mid-analysis) and `jobContextReloadKey` (bumped on
completion so an open tab refetches). A small board banner shows while any analysis runs.

**Steps:** (1) `create` → (2) `await uploadDocuments` (fast) → (3) `setShowForm(false)` right away → (4) add the
id to `analyzingAppIds` and call `analyzeJobContext(...)` with `void`, attaching `.catch` (surfaces a banner error)
and `.finally` (removes the id + bumps `jobContextReloadKey`). The old auto-open-on-success was removed.

```tsx
async function handleAdd(data: AddApplicationSubmit) {
  try {
    setSubmitError(null)
    const { documents, jobDescription, ...appFields } = data
    const newApp = await create(appFields)
    if (documents && documents.length > 0) {
      try { await uploadDocuments(newApp.id, documents, accessToken) }
      catch (err) { setSubmitError(`Application saved, but document upload failed: ${err instanceof Error ? err.message : 'unknown error'}`) }
    }
    // Close immediately — the slow AI call runs in the background.
    setShowForm(false); setAddPrefill(undefined)
    if (jobDescription && jobDescription.trim().length >= 50) {
      const jd = jobDescription
      setAnalyzingAppIds((prev) => [...prev, newApp.id])
      void analyzeJobContext(newApp.id, { sourceUrl: newApp.url || null, pastedJobDescription: jd }, accessToken)
        .catch((err) => setSubmitError(`Job analysis failed for ${newApp.company}: ${err instanceof Error ? err.message : 'unknown error'}`))
        .finally(() => {
          setAnalyzingAppIds((prev) => prev.filter((id) => id !== newApp.id))
          setJobContextReloadKey((k) => k + 1) // open tab refetches
        })
    }
  } catch (err) { setSubmitError(err instanceof Error ? err.message : 'Failed to create') }
}
```

The detail-modal renders the tab with the new props, and a banner shows during analysis:
```tsx
<ApplicationJobContextTab applicationId={selectedApp.id} accessToken={accessToken}
  pendingAnalysis={analyzingAppIds.includes(selectedApp.id)} reloadKey={jobContextReloadKey} />
// …
{analyzingAppIds.length > 0 && (
  <div className="px-5 py-2 text-xs text-blue-600 flex items-center gap-2">
    <span className="…animate-spin…" /> Analyzing job description in the background — it'll appear under Job Context when ready.
  </div>
)}
```

> **Known limit of the async approach:** `analyzingAppIds` is in-memory React state. A full page reload while an
> analysis is in flight loses the on-screen "Analyzing…" indicator — but the server still finishes and the result
> is there when the card is reopened.

### 3.2.11 Verification performed

- `server`: `npm run typecheck` — pass.
- `client`: `npm run lint` + `npm run build` — pass (across all of §3.2's changes).
- **Live Gemini smoke test** of the parse path: a sample resume → correct contact/education/projects/experience/
  skills, unique ids assigned, `isIncluded` defaulted, passed `resumeJsonSchema`.
- Server confirmed reachable (`GET /api/health` → 200).
- Not yet browser-clicked end-to-end (no browser-automation tooling locally).

### 3.2.12 Still deferred after §3.2

- **AI tailoring (§8)** — Tailor buttons are placed but inert; no Gemini rewrite endpoint/drawer.
- **Save Master / Save Version (§9)** — the resume detail editor persists via PATCH, but there is no version
  snapshotting, and the AI Builder has no save/version controls.
- **Export PDF (§10).**
- **DOCX upload** — only PDF + plain text are accepted by `/api/resumes/parse` (Gemini reads PDFs natively).


---

## 8. Phase 4 - AI Tailoring Backend and Suggestion Flow

### 8.1 Goal

A server-side endpoint that, for one resume section, asks Gemini for a careful rewrite (no invented facts), validates the response with Zod, stores an audit row in `ai_tailoring_runs`, and returns the suggestion to the client. The frontend shows the suggestion for **explicit accept/reject** — nothing is auto-applied.

### 8.2 Files to Add

- `server/src/modules/ai/resumeTailoringAiService.ts`
- `server/src/modules/resumes/tailoringSchema.ts`
- `server/src/modules/resumes/tailoringService.ts`
- `server/src/modules/resumes/tailoringController.ts`
- `client/src/features/resumeBuilder/components/TailorSectionDrawer.tsx` (MVP placeholder scaffold)

### 8.3 Files to Update

- `server/src/modules/resumes/resumeRoutes.ts` (add `POST /:id/tailor-section`)

### 8.4 Existing Files to Reuse

- `getResume` (Phase 2), `getJobContextForApplication` (Phase 3), `env`, `supabaseAdmin`, the rewritten `ai_tailoring_runs` table (Phase 1), `resumeTypes.ts`.

### 8.5 Step-by-Step Manual Instructions

1. Add `resumeTailoringAiService.ts`, `tailoringSchema.ts`, `tailoringService.ts`, `tailoringController.ts`.
2. Add the tailor route to `resumeRoutes.ts`.
3. `cd server && npm run typecheck`.
4. Add the `TailorSectionDrawer` scaffold; wire it into the AI Builder when you build out the editor (kept minimal here per scope).
5. `cd client && npm run build`.

### 8.6 Full Code for Files to Add

```text
File: server/src/modules/ai/resumeTailoringAiService.ts
Action: Add
Phase: 4
Purpose: Tailor one bullet/section with no-hallucination guardrails. Native `@google/genai` usage + Zod validation. (Fixes the original's `openai.messages.create`, Anthropic response shape, and the `Tailoredu ResponseType` typo.)
Code logic: The same lazy `getClient()` pattern as Phase 3. Three Zod schemas are defined before the function: `tailoringSuggestionSchema` (one suggestion object), `tailoringResponseSchema` (the full response with a suggestions array and a questions array), and the exported `TailoringResponseType` inferred from the schema. The function `tailorResumeBullet` receives a single `ResumeBullet`, the `JobContext`, and a free-text instruction. It builds a prompt that explicitly injects the bullet's technologies, tags, and metrics as "evidence metadata" — this is the no-hallucination guardrail: the AI can only use what it is shown. `temperature: 0.2` allows slight creative variation while staying close to the original. The response is JSON-parsed then Zod-validated. The fix here: the original handoff used `openai.messages.create` (Anthropic SDK syntax) and read `content[0].text` (Anthropic response shape) — this file corrects both to the native `@google/genai` pattern (`ai.models.generateContent` + `response.text`). The typo `Tailoredu ResponseType` is also corrected to `TailoringResponseType`.
```

```typescript
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "../../config/env.js";
import type { ResumeBullet } from "../resumes/resumeTypes.js";
import type { JobContext } from "../jobContexts/jobContextTypes.js";

function getClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured on the server");
  }
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

export const tailoringSuggestionSchema = z.object({
  originalText: z.string(),
  suggestedText: z.string(),
  rationale: z.string(),
  keywordsUsed: z.array(z.string()),
  warnings: z.array(z.string()),
  hallucinationRisk: z.enum(["low", "medium", "high"]),
});

export const tailoringResponseSchema = z.object({
  suggestions: z.array(tailoringSuggestionSchema),
  questions: z.array(z.object({ question: z.string(), reason: z.string() })),
});

export type TailoringResponseType = z.infer<typeof tailoringResponseSchema>;

export async function tailorResumeBullet(
  bullet: ResumeBullet,
  jobContext: JobContext,
  userInstruction: string
): Promise<TailoringResponseType> {
  const ai = getClient();

  const systemPrompt = [
    "You are a resume tailoring expert for student/internship resumes.",
    "CRITICAL RULES:",
    "- Do NOT invent facts, technologies, metrics, dates, or employers.",
    "- Do NOT add technologies not present in the original bullet or its metadata.",
    "- Only rephrase for clarity and emphasis toward the target role.",
    "- If a useful metric is missing, ask a question instead of inventing it.",
    "Respond with a single JSON object only — no prose, no markdown.",
  ].join(" ");

  const userPrompt = `Target role: ${jobContext.roleSummary}
Required skills: ${jobContext.requiredSkills.map((s) => s.label).join(", ") || "none"}
Technical keywords: ${jobContext.technicalKeywords.map((s) => s.label).join(", ") || "none"}

Original bullet:
"""${bullet.text}"""

Evidence metadata:
- Technologies: ${bullet.technologies.join(", ") || "none"}
- Tags: ${bullet.tags.join(", ") || "none"}
- Metrics: ${bullet.metrics.join(", ") || "none"}

User instruction: ${userInstruction}

Return JSON:
{
  "suggestions": [
    { "originalText": ${JSON.stringify(bullet.text)}, "suggestedText": string, "rationale": string, "keywordsUsed": string[], "warnings": string[], "hallucinationRisk": "low"|"medium"|"high" }
  ],
  "questions": [ { "question": string, "reason": string } ]
}`;

  const response = await ai.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      temperature: 0.2,
      responseMimeType: "application/json",
    },
  });

  const content = response.text;
  if (!content) throw new Error("Empty AI response");

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("AI did not return valid JSON");
  }
  return tailoringResponseSchema.parse(parsed);
}
```

```text
File: server/src/modules/resumes/tailoringSchema.ts
Action: Add
Phase: 4
Purpose: Validate the tailor-section request body.
Code logic: A single Zod schema that defines the required shape of the body for `POST /api/resumes/:id/tailor-section`. `applicationId` must be a UUID. `sectionType` is an enum — only four values are allowed. `sectionItemId` is optional (required for experience/project sections, but not for summary). `instruction` has a `.default(...)` so the field can be omitted — Zod fills it in automatically. This file is deliberately separated from `tailoringController.ts` so the schema can be imported elsewhere without pulling in all the controller dependencies.
```

```typescript
import { z } from "zod";

export const tailorSectionSchema = z.object({
  applicationId: z.string().uuid(),
  sectionType: z.enum([
    "summary",
    "personal_project",
    "professional_experience",
    "skills_interests",
  ]),
  sectionItemId: z.string().optional(),
  instruction: z.string().default("Tailor this for the target internship"),
});
```

```text
File: server/src/modules/resumes/tailoringService.ts
Action: Add
Phase: 4
Purpose: Persist an audit row in ai_tailoring_runs (columns match the rewritten migration). Scoped by user_id.
Code logic: A single async function that inserts one row into `ai_tailoring_runs`. Every column maps directly to a field the controller computed: `user_id` for RLS scoping, `resume_id`/`application_id`/`job_context_id` for cross-references, the section coordinates, the original and suggested text for the diff, and the AI's rationale/warnings/keywords. `accepted` is always `false` on insert — if the user later accepts the suggestion, a PATCH endpoint (future work) can set it to `true`. This function only handles persistence; the AI call and business logic live in the controller and AI service.
```

```typescript
import { supabaseAdmin } from "../../lib/supabase.js";

export async function storeAiTailoringRun(params: {
  userId: string;
  resumeId: string;
  applicationId: string | null;
  jobContextId: string | null;
  sectionType: string;
  sectionItemId?: string;
  originalText: string;
  suggestedText: string;
  rationale: string;
  warnings: string[];
  keywordsUsed: string[];
}): Promise<void> {
  const { error } = await supabaseAdmin.from("ai_tailoring_runs").insert({
    user_id: params.userId,
    resume_id: params.resumeId,
    application_id: params.applicationId,
    job_context_id: params.jobContextId,
    section_type: params.sectionType,
    section_item_id: params.sectionItemId ?? null,
    original_text: params.originalText,
    suggested_text: params.suggestedText,
    rationale: params.rationale,
    warnings: params.warnings,
    keywords_used: params.keywordsUsed,
    accepted: false,
  });

  if (error) throw new Error(error.message);
}
```

```text
File: server/src/modules/resumes/tailoringController.ts
Action: Add
Phase: 4
Purpose: Orchestrate tailoring: ownership-load resume + job context, extract the target bullet, call AI, store the run, return { result }. Errors via next(err); 400s for known preconditions.
Code logic: This controller is the orchestration layer — it calls every other service in the right order. (1) Validate the body with `tailorSectionSchema.parse`. (2) Ownership-check the resume via `getResume(userId, resumeId)` — this throws if the resume doesn't belong to the user. (3) Load the job context and return 400 if it's missing or not ready. (4) Resolve the "target bullet": for `summary`, a synthetic bullet is built from `resume.resumeJson.summary.text`; for experience/project, the code finds the entry by `sectionItemId` and uses its first bullet. An unsupported section type returns 400 immediately. (5) Call `tailorResumeBullet` (the AI service). (6) If a suggestion came back, store it with `storeAiTailoringRun`. (7) Return `{ result }`. Any unexpected error falls to `next(err)`.
```

```typescript
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import type { ResumeBullet } from "./resumeTypes.js";
import { tailorSectionSchema } from "./tailoringSchema.js";
import { getResume } from "./resumeService.js";
import { getJobContextForApplication } from "../jobContexts/jobContextService.js";
import { tailorResumeBullet } from "../ai/resumeTailoringAiService.js";
import { storeAiTailoringRun } from "./tailoringService.js";

function getResumeIdParam(req: AuthenticatedRequest): string {
  const id = req.params.id;
  if (typeof id !== "string" || id.length === 0) throw new Error("Missing resume id");
  return id;
}

export async function tailorSectionHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const resumeId = getResumeIdParam(req);
    const input = tailorSectionSchema.parse(req.body);

    const resume = await getResume(req.user.id, resumeId); // ownership-checked
    const jobContext = await getJobContextForApplication(req.user.id, input.applicationId);
    if (!jobContext || jobContext.status !== "ready") {
      res.status(400).json({ error: "Analyze the job description for this application first" });
      return;
    }

    // Resolve the bullet to tailor based on sectionType.
    let bullet: ResumeBullet | null = null;
    if (input.sectionType === "summary") {
      bullet = {
        id: "summary",
        text: resume.resumeJson.summary.text,
        tags: [],
        technologies: [],
        metrics: [],
      };
    } else if (input.sectionType === "professional_experience") {
      const exp = resume.resumeJson.professionalExperience.find((e) => e.id === input.sectionItemId);
      if (!exp || exp.bullets.length === 0) {
        res.status(400).json({ error: "Experience or its first bullet not found" });
        return;
      }
      bullet = exp.bullets[0]!;
    } else if (input.sectionType === "personal_project") {
      const proj = resume.resumeJson.personalProjects.find((p) => p.id === input.sectionItemId);
      if (!proj || proj.bullets.length === 0) {
        res.status(400).json({ error: "Project or its first bullet not found" });
        return;
      }
      bullet = proj.bullets[0]!;
    } else {
      res.status(400).json({ error: "skills_interests tailoring is not supported yet" });
      return;
    }

    const result = await tailorResumeBullet(bullet, jobContext.contextJson, input.instruction);
    const first = result.suggestions[0];
    if (first) {
      await storeAiTailoringRun({
        userId: req.user.id,
        resumeId,
        applicationId: input.applicationId,
        jobContextId: jobContext.id,
        sectionType: input.sectionType,
        sectionItemId: input.sectionItemId,
        originalText: first.originalText,
        suggestedText: first.suggestedText,
        rationale: first.rationale,
        warnings: first.warnings,
        keywordsUsed: first.keywordsUsed,
      });
    }

    res.json({ result });
  } catch (err) {
    next(err);
  }
}
```

```text
File: client/src/features/resumeBuilder/components/TailorSectionDrawer.tsx
Action: Add (MVP placeholder scaffold — expand when you build the structured editor)
Phase: 4
Purpose: Request a suggestion, show original vs suggested + rationale/warnings, and accept/reject. Accept returns the text to the parent (local state only); nothing is auto-saved.
Code logic: A slide-in panel (fixed to the right side of the screen, `z-20` so it overlaps the main content). Props include all the identifiers needed to build the API call, plus two callbacks: `onClose` (dismiss the drawer) and `onAccept(suggestedText)` (give the accepted text back to the parent — the parent decides what to do with it). State tracks the `result` (full AI response), `loading`, `error`, and the customisable `instruction` string. `requestSuggestion` POSTs to `tailor-section` and stores the result. The render shows: the instruction input and "Generate" button, then — if a suggestion exists — the original/suggested text diff, rationale, warnings, hallucination risk label, and Accept/Reject/Regenerate buttons. `result.questions` (things the AI asks the user to clarify) is rendered below as a list. This is explicitly marked as an MVP scaffold — the full structured editor that writes the accepted text back into `resume_json` is deferred.
```

```tsx
import { useState } from 'react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'

// Mirrors server tailoringResponseSchema (kept inline; promote to a shared type when the editor lands).
type TailoringSuggestion = {
  originalText: string
  suggestedText: string
  rationale: string
  keywordsUsed: string[]
  warnings: string[]
  hallucinationRisk: 'low' | 'medium' | 'high'
}
type TailoringResult = {
  suggestions: TailoringSuggestion[]
  questions: { question: string; reason: string }[]
}

interface TailorSectionDrawerProps {
  accessToken: string
  resumeId: string
  applicationId: string
  sectionType: 'summary' | 'personal_project' | 'professional_experience'
  sectionItemId?: string
  onClose: () => void
  /** Called when the user accepts a suggestion. The parent decides how to apply it. */
  onAccept: (suggestedText: string) => void
}

// PLACEHOLDER: this is a minimal working drawer. The structured resume editor that
// applies an accepted suggestion back into resume_json is intentionally deferred
// (see Known Limitations). Accept here just hands the text to the parent.
export function TailorSectionDrawer({
  accessToken,
  resumeId,
  applicationId,
  sectionType,
  sectionItemId,
  onClose,
  onAccept,
}: TailorSectionDrawerProps) {
  const [result, setResult] = useState<TailoringResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [instruction, setInstruction] = useState('Tailor this for the target internship')

  async function requestSuggestion() {
    setLoading(true)
    setError(null)
    try {
      const data = await api<{ result: TailoringResult }>(`/api/resumes/${resumeId}/tailor-section`, {
        method: 'POST',
        accessToken,
        body: { applicationId, sectionType, sectionItemId, instruction },
      })
      setResult(data.result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate suggestion')
    } finally {
      setLoading(false)
    }
  }

  const suggestion = result?.suggestions[0] ?? null

  return (
    <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white border-l border-gray-200 shadow-xl p-5 overflow-y-auto z-20">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold">Tailor section</h3>
        <button onClick={onClose} className="text-xs text-gray-500 hover:text-gray-900">Close</button>
      </div>

      <label className="block text-xs font-medium text-gray-500 mb-1">Instruction</label>
      <input
        value={instruction}
        onChange={(e) => setInstruction(e.target.value)}
        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm mb-3"
      />
      <Button onClick={requestSuggestion} disabled={loading}>
        {loading ? 'Generating…' : 'Generate suggestion'}
      </Button>

      {error && <div className="mt-3 p-2 bg-red-50 text-red-700 rounded text-xs">{error}</div>}

      {suggestion && (
        <div className="mt-4 space-y-3 text-sm">
          <div>
            <p className="text-xs text-gray-500 mb-1">Original</p>
            <p className="bg-gray-50 rounded p-2">{suggestion.originalText}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">Suggested</p>
            <p className="bg-green-50 rounded p-2">{suggestion.suggestedText}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">Rationale</p>
            <p className="text-gray-700">{suggestion.rationale}</p>
          </div>
          {suggestion.warnings.length > 0 && (
            <ul className="text-xs text-yellow-700 list-disc pl-4">
              {suggestion.warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          )}
          <p className="text-xs text-gray-400">Hallucination risk: {suggestion.hallucinationRisk}</p>
          <div className="flex gap-2">
            <Button onClick={() => { onAccept(suggestion.suggestedText); onClose() }}>Accept</Button>
            <Button variant="outline" onClick={onClose}>Reject</Button>
            <Button variant="outline" onClick={requestSuggestion} disabled={loading}>Regenerate</Button>
          </div>
        </div>
      )}

      {result?.questions && result.questions.length > 0 && (
        <div className="mt-4">
          <p className="text-xs text-gray-500 mb-1">Questions to answer (not auto-applied)</p>
          <ul className="text-sm list-disc pl-4">
            {result.questions.map((q, i) => <li key={i}>{q.question}</li>)}
          </ul>
        </div>
      )}
    </div>
  )
}
```

### 8.7 Full Code for Files to Update

```text
File: server/src/modules/resumes/resumeRoutes.ts
Action: Update
Phase: 4
Purpose: Register the tailor-section route.
Code logic: Two lines added to the existing `resumeRoutes.ts`: an import of `tailorSectionHandler` from `./tailoringController.js`, and one route registration `resumesRouter.post("/:id/tailor-section", wrap(tailorSectionHandler))`. This route lives under `/api/resumes/:id/tailor-section` — it is a POST because it triggers an AI call and a DB write, both of which are side effects. Keeping it in `resumesRouter` (alongside CRUD) avoids adding another router/prefix while keeping all resume-related routes in one file.
Update style: targeted additions — add the import and one route line.
```

```typescript
import { tailorSectionHandler } from "./tailoringController.js";

// add with the other routes:
resumesRouter.post("/:id/tailor-section", wrap(tailorSectionHandler));
```

### 8.8 Why These Changes Work With This Repo

- Gemini usage is the `@google/genai` `generateContent` API with JSON mode; the response is validated by Zod before anything is stored or returned — satisfying "validate AI responses" and "no-hallucination guardrails" (prompt rules + `hallucinationRisk` + `warnings`).
- The audit insert matches the **rewritten** `ai_tailoring_runs` columns exactly and is scoped by `user_id`.
- The resume and job context are both ownership-loaded before any AI call.
- The drawer never writes to the resume; `onAccept` only hands text back to the parent — **no auto-apply**.

### 8.9 Manual Test Checklist

- [ ] `POST /api/resumes/:id/tailor-section` with a valid `summary` body returns `{ result }`; an `ai_tailoring_runs` row is inserted with `accepted = false`.
- [ ] `professional_experience` / `personal_project` with a valid `sectionItemId` tailor the first bullet; missing items return `400`.
- [ ] Without a ready job context → `400`.
- [ ] The drawer shows original/suggested/rationale/warnings; Accept hands text up and closes; Reject closes with no change.
- [ ] No DB write occurs to `resumes` from tailoring (only to `ai_tailoring_runs`).

### 8.10 Common Failure Points

- **ZodError 400 from tailoring** → the model didn't return the exact `suggestions/questions` shape; the prompt forces JSON, but you can relax the schema if needed.
- **`sectionItemId` undefined** for experience/project → the client must pass the entry id.
- **Trying to apply suggestions automatically** → don't; the structured editor + apply step is deferred (see [17]).

### 8.11 Phase 4 Code Flow

This flow starts from the AI Builder page when the user wants to improve a specific bullet.

1. **TailorSectionDrawer receives props** — The parent (`AIResumeBuilderPage`) renders `<TailorSectionDrawer resumeId=... applicationId=... sectionType=... sectionItemId=... onAccept=... />`. All the identifiers needed to locate the exact bullet are passed in.

2. **User enters instruction → requestSuggestion** — Clicking "Generate suggestion" calls `requestSuggestion`, which POSTs to `/api/resumes/:resumeId/tailor-section` with the body `{ applicationId, sectionType, sectionItemId, instruction }`.

3. **Express → resumesRouter → tailoringController** — After `requireAuth` validates the token, `tailorSectionHandler` runs. `tailorSectionSchema.parse(req.body)` validates the body — Zod fills in the default instruction if omitted.

4. **tailoringController: dual ownership check** — `getResume(userId, resumeId)` confirms the resume belongs to this user. `getJobContextForApplication(userId, applicationId)` confirms the job context exists and is ready. If either fails, 400 is returned before any AI call.

5. **tailoringController: bullet extraction** — A switch on `sectionType` finds the right part of `resume.resumeJson`: summary → synthetic bullet; experience/project → `.find(e => e.id === sectionItemId)` then `bullets[0]`.

6. **tailorResumeBullet → Gemini** — The AI service builds the prompt injecting all the bullet's metadata (technologies, tags, metrics) and calls `ai.models.generateContent` with `temperature: 0.2` and `responseMimeType: "application/json"`. The response is validated with `tailoringResponseSchema`.

7. **storeAiTailoringRun → `ai_tailoring_runs`** — The first suggestion is persisted as an audit row with `accepted = false`. This is fire-and-forget from the user's perspective — it creates a history of all AI suggestions.

8. **Response → TailorSectionDrawer** — `{ result }` arrives at the drawer, which sets `setResult(data.result)`. The UI re-renders showing the original vs. suggested text, rationale, warnings, and hallucination risk.

9. **Accept → onAccept callback** — The user clicks "Accept." `onAccept(suggestion.suggestedText)` fires, giving the text to the parent. `onClose()` dismisses the drawer. **No write to the database happens at this point.** The parent holds the accepted text in local state; saving it back into `resume_json` requires the structured editor (Phase 6 / future work).

---

## 9. Phase 5 - Resume Versioning and Application Linking

### 9.1 Goal

Save a tailored resume snapshot as a `resume_version` linked to a base resume and (optionally) an application — verifying ownership of **both** first. List versions by resume (Resumes tab) and by application (application modal).

### 9.2 Files to Add

- `server/src/modules/resumeVersions/resumeVersionSchema.ts`
- `server/src/modules/resumeVersions/resumeVersionService.ts`
- `server/src/modules/resumeVersions/resumeVersionController.ts`
- `server/src/modules/resumeVersions/resumeVersionRoutes.ts`
- `client/src/features/resumes/hooks/useResumeVersions.ts`
- `client/src/features/resumeBuilder/components/SaveVersionModal.tsx`

### 9.3 Files to Update

- `server/src/app.ts` (register `resumeVersionsRouter` — already included in the Phase 2 full replacement)
- `client/src/features/applications/components/ApplicationJobContextTab.tsx` *(optional)* or the KanbanBoard modal — to list linked versions (a compact list snippet is provided)

### 9.4 Existing Files to Reuse

- `ResumeVersionRow`, `ResumeVersionDto`, `versionRowToDto` from `resumeTypes.ts` — **do not** create a `resumeVersionTypes.ts`.
- `resumeJsonSchema` from `resumeSchema.ts` (Phase 2) — to validate the snapshot.
- Client `ResumeVersionDto` already exists in `features/resumes/types.ts`.

### 9.5 Step-by-Step Manual Instructions

1. Add the four server files; ensure `resumeVersionsRouter` is registered in `app.ts`.
2. `cd server && npm run typecheck`.
3. Add `useResumeVersions.ts` and `SaveVersionModal.tsx`; surface versions in the Resumes tab and the application modal.
4. `cd client && npm run build`; test save + listing.

### 9.6 Full Code for Files to Add

```text
File: server/src/modules/resumeVersions/resumeVersionSchema.ts
Action: Add
Phase: 5
Purpose: Validate the create-version body. resumeJson uses the shared resumeJsonSchema (fixes the original z.object({}) which stripped the whole resume).
Code logic: Imports and reuses `resumeJsonSchema` from Phase 2's `resumeSchema.ts` — this is the critical fix. The original handoff used `z.object({})` for `resumeJson`, which is an empty Zod object that strips every field, so the snapshot would have been saved as `{}` in the database. Using the shared schema ensures the entire `ResumeJson` tree (contact, summary, education, projects, experience, skills) is validated and stored correctly. `applicationId` is nullable (a version doesn't have to be linked to an application). `matchScore` is nullable with a 0–100 range check.
```

```typescript
import { z } from "zod";
import { resumeJsonSchema } from "../resumes/resumeSchema.js";

export const createVersionSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  applicationId: z.string().uuid().nullable(),
  resumeJson: resumeJsonSchema,
  matchScore: z.number().min(0).max(100).nullable(),
});
```

```text
File: server/src/modules/resumeVersions/resumeVersionService.ts
Action: Add
Phase: 5
Purpose: List/create versions. createVersion ownership-checks BOTH the base resume and the application before inserting. Reuses versionRowToDto.
Code logic: Three exported functions. `listVersionsByResume` queries the `resume_versions` table filtered by `user_id` + `base_resume_id` and orders newest first. `listVersionsByApplication` does the same but filters by `application_id` instead — this powers the "linked versions" list in the application modal. `createVersion` is the most complex: it performs two separate ownership checks (first that the base resume belongs to the user, then that the application belongs to the user if one is provided) before inserting. This prevents an IDOR attack where a user could link another user's application to their version. The `target_company` and `target_role` fields are denormalized (copied from the application row) so the version carries its own context even if the application is later deleted. `versionRowToDto` (imported from `resumeTypes.ts`) converts the DB row to the DTO shape.
```

```typescript
import { supabaseAdmin } from "../../lib/supabase.js";
import { versionRowToDto } from "../resumes/resumeTypes.js";
import type { ResumeJson, ResumeVersionDto, ResumeVersionRow } from "../resumes/resumeTypes.js";

export async function listVersionsByResume(
  userId: string,
  baseResumeId: string
): Promise<ResumeVersionDto[]> {
  const { data, error } = await supabaseAdmin
    .from("resume_versions")
    .select("*")
    .eq("user_id", userId)
    .eq("base_resume_id", baseResumeId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as ResumeVersionRow[]).map(versionRowToDto);
}

export async function listVersionsByApplication(
  userId: string,
  applicationId: string
): Promise<ResumeVersionDto[]> {
  const { data, error } = await supabaseAdmin
    .from("resume_versions")
    .select("*")
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as ResumeVersionRow[]).map(versionRowToDto);
}

export async function createVersion(
  userId: string,
  baseResumeId: string,
  input: {
    title: string;
    applicationId: string | null;
    resumeJson: ResumeJson;
    matchScore: number | null;
  }
): Promise<ResumeVersionDto> {
  // Ownership check 1: base resume belongs to the user.
  const { data: base, error: baseError } = await supabaseAdmin
    .from("resumes")
    .select("id")
    .eq("id", baseResumeId)
    .eq("user_id", userId)
    .single();
  if (baseError || !base) throw new Error("Base resume not found");

  // Ownership check 2 (only if linking): application belongs to the user.
  let targetCompany: string | null = null;
  let targetRole: string | null = null;
  if (input.applicationId) {
    const { data: app, error: appError } = await supabaseAdmin
      .from("applications")
      .select("company, role")
      .eq("id", input.applicationId)
      .eq("user_id", userId)
      .single();
    if (appError || !app) throw new Error("Application not found");
    targetCompany = (app.company as string) ?? null;
    targetRole = (app.role as string) ?? null;
  }

  const { data, error } = await supabaseAdmin
    .from("resume_versions")
    .insert({
      user_id: userId,
      base_resume_id: baseResumeId,
      application_id: input.applicationId,
      title: input.title,
      resume_json: input.resumeJson,
      target_company: targetCompany,
      target_role: targetRole,
      match_score: input.matchScore,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return versionRowToDto(data as ResumeVersionRow);
}
```

```text
File: server/src/modules/resumeVersions/resumeVersionController.ts
Action: Add
Phase: 5
Purpose: Handlers returning { version } / { versions }; errors via next(err).
Code logic: Three thin handlers, each following the same pattern: extract a URL parameter with the shared `getParam` helper, call the service, wrap the result in a `{ version }` or `{ versions }` envelope, and forward errors to `next(err)`. The `createVersionHandler` also validates the request body with `createVersionSchema.parse(req.body)` before calling the service. `getParam` centralises the "read and validate a route parameter" logic to avoid repeating it in every handler.
```

```typescript
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { createVersionSchema } from "./resumeVersionSchema.js";
import {
  createVersion,
  listVersionsByApplication,
  listVersionsByResume,
} from "./resumeVersionService.js";

function getParam(req: AuthenticatedRequest, name: string): string {
  const value = req.params[name];
  if (typeof value !== "string" || value.length === 0) throw new Error(`Missing ${name}`);
  return value;
}

export async function createVersionHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = createVersionSchema.parse(req.body);
    const version = await createVersion(req.user.id, getParam(req, "resumeId"), body);
    res.status(201).json({ version });
  } catch (err) {
    next(err);
  }
}

export async function listVersionsByResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const versions = await listVersionsByResume(req.user.id, getParam(req, "resumeId"));
    res.json({ versions });
  } catch (err) {
    next(err);
  }
}

export async function listVersionsByApplicationHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const versions = await listVersionsByApplication(req.user.id, getParam(req, "applicationId"));
    res.json({ versions });
  } catch (err) {
    next(err);
  }
}
```

```text
File: server/src/modules/resumeVersions/resumeVersionRoutes.ts
Action: Add
Phase: 5
Purpose: resumeVersionsRouter at /api/resume-versions. Distinct base avoids overlap with /api/applications and /api/resumes.
Code logic: Same named-export + `router.use(requireAuth)` + `wrap()` pattern as every other router in the codebase. The URL design uses explicit sub-paths (`/by-resume/:resumeId` and `/by-application/:applicationId`) rather than nested routes, which avoids Express router-nesting complexity. A POST and a GET share the same path `/by-resume/:resumeId` — Express differentiates them by HTTP method. Registered in `app.ts` at `/api/resume-versions` (already included in the Phase 2 `app.ts` full replacement).
```

```typescript
import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  createVersionHandler,
  listVersionsByApplicationHandler,
  listVersionsByResumeHandler,
} from "./resumeVersionController.js";

export const resumeVersionsRouter = Router();

resumeVersionsRouter.use(requireAuth);

const wrap =
  (
    handler: (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ) => Promise<unknown>
  ) =>
  (req: Request, res: Response, next: NextFunction) =>
    handler(req as AuthenticatedRequest, res, next);

resumeVersionsRouter.post("/by-resume/:resumeId", wrap(createVersionHandler));
resumeVersionsRouter.get("/by-resume/:resumeId", wrap(listVersionsByResumeHandler));
resumeVersionsRouter.get("/by-application/:applicationId", wrap(listVersionsByApplicationHandler));
```

```text
File: client/src/features/resumes/hooks/useResumeVersions.ts
Action: Add
Phase: 5
Purpose: Create/list versions. Takes accessToken; unwraps { version } / { versions }. Reuses the existing client ResumeVersionDto and ResumeJson types.
Code logic: One hook, three `useCallback` functions (all wrapped so their references are stable across renders). `listByResume(resumeId)` and `listByApplication(applicationId)` both GET the appropriate endpoint and store the result in the shared `versions` state array. Callers choose which list function to call — the hook itself does not auto-fetch on mount because the caller knows which mode it needs. `createVersion(baseResumeId, input)` POSTs to the server and, on success, prepends the new version to `versions` using the functional updater `setVersions(prev => [data.version, ...prev])` — this gives instant UI feedback without a full re-fetch. All three functions guard on `!accessToken` before making any request.
```

```typescript
import { useCallback, useState } from 'react'
import { api } from '@/lib/api'
import type { ResumeJson, ResumeVersionDto } from '@/features/resumes/types'

export function useResumeVersions(accessToken: string | null) {
  const [versions, setVersions] = useState<ResumeVersionDto[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const listByResume = useCallback(
    async (resumeId: string) => {
      if (!accessToken) return
      setLoading(true)
      setError(null)
      try {
        const data = await api<{ versions: ResumeVersionDto[] }>(
          `/api/resume-versions/by-resume/${resumeId}`,
          { accessToken }
        )
        setVersions(data.versions)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load versions')
      } finally {
        setLoading(false)
      }
    },
    [accessToken]
  )

  const listByApplication = useCallback(
    async (applicationId: string) => {
      if (!accessToken) return
      setLoading(true)
      setError(null)
      try {
        const data = await api<{ versions: ResumeVersionDto[] }>(
          `/api/resume-versions/by-application/${applicationId}`,
          { accessToken }
        )
        setVersions(data.versions)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load versions')
      } finally {
        setLoading(false)
      }
    },
    [accessToken]
  )

  const createVersion = useCallback(
    async (
      baseResumeId: string,
      input: {
        title: string
        applicationId: string | null
        resumeJson: ResumeJson
        matchScore: number | null
      }
    ) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ version: ResumeVersionDto }>(
        `/api/resume-versions/by-resume/${baseResumeId}`,
        { method: 'POST', accessToken, body: input }
      )
      setVersions((prev) => [data.version, ...prev])
      return data.version
    },
    [accessToken]
  )

  return { versions, loading, error, listByResume, listByApplication, createVersion }
}
```

```text
File: client/src/features/resumeBuilder/components/SaveVersionModal.tsx
Action: Add
Phase: 5
Purpose: Name + (optionally) link a tailored version to an application. Typed props (no `any[]`); uses Button.
Code logic: A modal dialog with three fields: a version name input (required), an application dropdown (optional — defaults to "No application"), and a "Save version" button. `defaultApplicationId` pre-selects the application in the dropdown when the modal is opened from a context where we already know the target application. `currentMatchScore` is passed in (from the match analysis result) and forwarded to `onSave` — the score is recorded automatically with the snapshot so it can be displayed in version lists later. `setSaving(true)` disables the button to prevent double-submits; `onClose()` is only called on success. The `onSave` callback is async and receives `{ title, applicationId, matchScore }` — the parent calls `createVersion` in the hook and handles the actual API call.
```

```tsx
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Application } from '@/features/applications/types'

interface SaveVersionModalProps {
  applications: Application[]
  defaultApplicationId?: string
  currentMatchScore: number | null
  onClose: () => void
  onSave: (input: { title: string; applicationId: string | null; matchScore: number | null }) => Promise<void>
}

export function SaveVersionModal({
  applications,
  defaultApplicationId,
  currentMatchScore,
  onClose,
  onSave,
}: SaveVersionModalProps) {
  const [title, setTitle] = useState('')
  const [applicationId, setApplicationId] = useState(defaultApplicationId ?? '')
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    if (!title.trim()) return
    setSaving(true)
    try {
      await onSave({
        title: title.trim(),
        applicationId: applicationId || null,
        matchScore: currentMatchScore,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-20 p-4">
      <div className="bg-white rounded-2xl border border-gray-100 p-6 max-w-md w-full">
        <h2 className="text-lg font-semibold mb-4">Save tailored version</h2>

        <label className="block text-xs font-medium text-gray-500 mb-1">Version name</label>
        <input
          type="text"
          placeholder="e.g. Grab SWE Intern - Jun 2026"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm mb-3"
        />

        <label className="block text-xs font-medium text-gray-500 mb-1">Link to application (optional)</label>
        <select
          value={applicationId}
          onChange={(e) => setApplicationId(e.target.value)}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm mb-4"
        >
          <option value="">No application</option>
          {applications.map((a) => (
            <option key={a.id} value={a.id}>{a.company} — {a.role}</option>
          ))}
        </select>

        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={!title.trim() || saving}>
            {saving ? 'Saving…' : 'Save version'}
          </Button>
        </div>
      </div>
    </div>
  )
}
```

### 9.7 Full Code for Files to Update

`server/src/app.ts` already imports and mounts `resumeVersionsRouter` in the Phase 2 full replacement ([6.7]). No further server change is needed here.

**Surfacing versions in the Resumes tab.** Add a "Versions" affordance to `ResumeCard` (or a detail view) using `useResumeVersions().listByResume(resume.id)`. Minimal inline list you can drop into a resume detail panel:

```tsx
// inside a component that has `accessToken` and a selected `resumeId`:
// const { versions, listByResume } = useResumeVersions(accessToken)
// useEffect(() => { void listByResume(resumeId) }, [resumeId])
<ul className="mt-2 space-y-1 text-sm">
  {versions.map((v) => (
    <li key={v.id} className="flex justify-between">
      <span>{v.title}</span>
      <span className="text-gray-400">
        {v.targetCompany ?? 'Unlinked'}{v.matchScore != null ? ` · ${v.matchScore}%` : ''}
      </span>
    </li>
  ))}
</ul>
```

**Surfacing linked versions in the application modal.** In the KanbanBoard `selectedApp` modal (Overview tab), call `useResumeVersions(accessToken).listByApplication(selectedApp.id)` and render the same list. Because `accessToken` is already a prop, no new threading is required.

### 9.8 Why These Changes Work With This Repo

- Reuses the committed `ResumeVersionDto` / `versionRowToDto` (no duplicate type module, no `userId` in the DTO).
- The snapshot is validated with the shared `resumeJsonSchema`, so `resume_json` is stored intact (the original `z.object({})` would have discarded it).
- **Both** base resume and application are ownership-checked before linking — closing the IDOR gap in the original `createVersion`.
- Distinct route base (`/api/resume-versions`) avoids overlap with applications/resumes routers.

### 9.9 Manual Test Checklist

- [ ] `POST /api/resume-versions/by-resume/:resumeId` with a valid body returns `201 { version }` and stores the full `resume_json`.
- [ ] Linking to another user's application → "Application not found" (ownership enforced).
- [ ] `GET /api/resume-versions/by-resume/:resumeId` and `/by-application/:applicationId` return only the user's versions.
- [ ] Saved versions appear in the Resumes tab and under the linked application.

### 9.10 Common Failure Points

- **`resume_json` saved as `{}`** → you used `z.object({})` instead of `resumeJsonSchema`.
- **Can link to a foreign resume/application** → you skipped one of the two ownership checks.
- **404 on version routes** → wrong base; it's `/api/resume-versions/by-resume/...` and `/by-application/...`.

### 9.11 Phase 5 Code Flow

This phase has two sub-flows: saving a new version from the AI Builder, and loading existing versions in the Resumes tab and application modal.

**Save Version Flow (from the AI Builder):**

1. **AIResumeBuilderPage → SaveVersionModal** — After a match analysis, the user clicks "Save version." The page renders `<SaveVersionModal applications={applications} defaultApplicationId={applicationId} currentMatchScore={analysis.overallMatchScore} onSave={...} />`.

2. **User fills form → handleSave** — The user names the version and optionally links it to an application. Clicking "Save version" calls `onSave({ title, applicationId, matchScore })`.

3. **onSave → useResumeVersions.createVersion → POST /api/resume-versions/by-resume/:resumeId** — The hook POSTs with the full body including the current `resume_json` snapshot and the match score.

4. **requireAuth → resumeVersionsRouter → createVersionHandler** — The token is validated. `createVersionSchema.parse(req.body)` validates the body — crucially, `resumeJsonSchema` validates the entire resume JSON tree so it isn't stripped. The handler calls `createVersion(userId, resumeId, body)`.

5. **resumeVersionService: dual ownership check** — The service first confirms the base resume belongs to the user, then confirms the linked application belongs to the user (if provided). Both checks query the DB by `id AND user_id`.

6. **Insert → versionRowToDto → response** — A row is inserted with all fields including denormalized `target_company`/`target_role`. `versionRowToDto` converts the row. The server returns `201 { version }`.

7. **useResumeVersions → setVersions** — `[data.version, ...prev]` prepends the new version so it appears at the top of any displayed list immediately.

**Load Versions Flow (Resumes tab or application modal):**

1. A component mounts that needs to display versions — e.g. a resume detail panel or the application Overview tab.

2. **useEffect → listByResume / listByApplication** — Depending on the context, the component calls `listByResume(resumeId)` or `listByApplication(applicationId)` from `useResumeVersions(accessToken)`.

3. **GET /api/resume-versions/by-resume/:id or /by-application/:id** — The server queries `resume_versions` filtered by `user_id` + the relevant FK, ordered newest first.

4. **Response → setVersions** — The hook stores the array. The component renders a list showing version name, linked company, and match score.

---

## 10. Phase 6 - Export, Polish, and Security

### 10.1 Goal

MVP PDF export via the browser's print dialog (preserving Tailwind styles via print CSS), reusable loading/empty/error states, and a verified security posture.

### 10.2 Files to Add

- `client/src/features/resumeBuilder/components/ExportPdfButton.tsx`
- `client/src/features/resumeBuilder/components/LoadingStates.tsx`

### 10.3 Files to Update

- `client/src/index.css` (append print CSS)

### 10.4 Existing Files to Reuse

- `@/components/ui/button`, the resume preview markup you render in the AI Builder.

### 10.5 Step-by-Step Manual Instructions

1. Append the print CSS to `index.css`.
2. Add `ExportPdfButton.tsx` and `LoadingStates.tsx`.
3. Wrap your printable resume preview in `<div className="resume-print-area">…</div>` and mark non-printable chrome with `className="no-print"`.
4. `cd client && npm run build`; verify the print preview shows only the resume.

### 10.6 Full Code for Files to Add

```text
File: client/src/features/resumeBuilder/components/ExportPdfButton.tsx
Action: Add
Phase: 6
Purpose: MVP PDF export. Uses the browser's own print (window.print) + print CSS, which preserves the app's Tailwind styles — unlike copying innerHTML into a blank window (the original approach, which loses all styling).
Code logic: A single button component with no state. `handlePrint` does three things: (1) temporarily sets `document.title` to the `fileName` prop — the browser uses the page title as the default filename in the "Save as PDF" dialog, so this controls what the saved file is named; (2) calls `window.print()`, which opens the browser's native print/save-as-PDF dialog; (3) uses `setTimeout(..., 0)` to restore the original title after the dialog returns (the timeout runs after the current call stack, so the dialog has opened by then). The button carries `className="no-print"` so it disappears in the print preview — otherwise you'd see the button itself in the PDF. The print CSS in `index.css` handles which parts of the page actually appear.
```

```tsx
import { Button } from '@/components/ui/button'

interface ExportPdfButtonProps {
  /** Optional: set document.title so the saved PDF gets a sensible filename. */
  fileName?: string
}

export function ExportPdfButton({ fileName }: ExportPdfButtonProps) {
  function handlePrint() {
    const previousTitle = document.title
    if (fileName) document.title = fileName
    window.print()
    // Restore after the print dialog returns.
    if (fileName) {
      window.setTimeout(() => {
        document.title = previousTitle
      }, 0)
    }
  }

  return (
    <Button variant="outline" className="no-print" onClick={handlePrint}>
      Export PDF
    </Button>
  )
}
```

```text
File: client/src/features/resumeBuilder/components/LoadingStates.tsx
Action: Add
Phase: 6
Purpose: Reusable loading / empty / error UI.
Code logic: Three small, stateless components exported from one file. `LoadingSpinner` renders an animated circular div (CSS `animate-spin` on a half-bordered circle creates the spinner effect — no library needed). `EmptyState` displays a centred card with a title and description for when a list has no items. `ErrorState` renders a red alert box with the error message and an optional "Try again" button — the `onRetry` callback is optional (`?`) so callers that have no retry mechanism can omit it. These are used in place of inline conditional JSX scattered around the codebase, making loading/empty/error handling consistent across all pages.
```

```tsx
interface EmptyStateProps {
  title: string
  description: string
}

interface ErrorStateProps {
  error: string
  onRetry?: () => void
}

export function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
    </div>
  )
}

export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <div className="text-center py-12 bg-white border border-gray-100 rounded-lg">
      <p className="text-base font-medium text-gray-900 mb-1">{title}</p>
      <p className="text-sm text-gray-600">{description}</p>
    </div>
  )
}

export function ErrorState({ error, onRetry }: ErrorStateProps) {
  return (
    <div className="bg-red-50 border border-red-200 rounded p-4">
      <p className="text-red-800 font-medium mb-1 text-sm">Something went wrong</p>
      <p className="text-red-700 text-sm mb-2">{error}</p>
      {onRetry && (
        <button onClick={onRetry} className="text-sm text-red-600 hover:text-red-700 font-medium">
          Try again
        </button>
      )}
    </div>
  )
}
```

### 10.7 Full Code for Files to Update

```text
File: client/src/index.css
Action: Update
Phase: 6
Purpose: Print CSS so the browser prints only the resume preview, with print-friendly margins. Preserves Tailwind because we print the live document.
Code logic: A `@media print` block — these rules only apply when the browser is printing, not during normal viewing. The trick is: first hide everything on the page (`body * { visibility: hidden }`), then un-hide only the `.resume-print-area` div and all its children. This is "visibility: hidden" not "display: none" — hidden elements still occupy their layout space, which is needed so the resume area retains its dimensions. The `.resume-print-area` is then absolutely positioned to fill the page with consistent padding. Elements with class `no-print` (like the Export button, the topbar, and any sidebars) are forcibly hidden with `display: none`. The `@page` rule sets printer margins. Tailwind classes still work because the live document's CSS is used — no styles are lost.
Update style: targeted addition — append to the end of the file.
```

```css
/* ---- AI Resume Builder: print / PDF export ---- */
@media print {
  /* Hide everything by default, then reveal only the resume area. */
  body * {
    visibility: hidden;
  }
  .resume-print-area,
  .resume-print-area * {
    visibility: visible;
  }
  .resume-print-area {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 16mm;
    width: 100%;
    background: #fff;
  }
  .no-print {
    display: none !important;
  }
  @page {
    margin: 12mm;
  }
}
```

### 10.8 Why These Changes Work With This Repo

- Browser print + print CSS keeps the app's Tailwind v4 styling intact (the original handoff's "copy `innerHTML` into a blank `window.open`" loses every class and renders unstyled text).
- The export button and any toolbar chrome carry `no-print`, so only `.resume-print-area` prints.
- States components match existing class conventions and need no new dependencies.

### 10.9 Manual Test Checklist (incl. security)

- [ ] Resume preview wrapped in `.resume-print-area`; "Export PDF" opens the print dialog showing only the resume; "Save as PDF" produces a clean one/two-page document.
- [ ] App chrome (`no-print`) does not appear in the print preview.
- [ ] **RLS:** with two users, neither can `select/insert/update/delete` the other's `resumes`, `resume_versions`, `job_contexts`, `ai_tailoring_runs` (verify in Studio with `auth.uid()` impersonation or via the API).
- [ ] **Backend ownership:** every service filters by `user_id`; linking checks base resume + application ownership.
- [ ] **Auth tokens:** every `/api/resumes`, `/api/job-contexts`, `/api/resume-versions` route rejects requests without a valid bearer token (401).
- [ ] **API key safety:** `GEMINI_API_KEY` / `SUPABASE_SECRET_KEY` appear only in `server/.env`; `grep` the client bundle to confirm neither leaks; the client only ever has `VITE_*` vars.
- [ ] **No raw internal leakage beyond project convention:** errors flow through the central handler (same behaviour as the rest of the app).

### 10.10 Common Failure Points

- **Whole app prints** → the preview isn't wrapped in `.resume-print-area`, or chrome lacks `no-print`.
- **Unstyled PDF** → you reverted to the new-window/`innerHTML` approach; use `window.print()` + the print CSS.
- **Secrets in client** → never read `SUPABASE_SECRET_KEY`/`GEMINI_API_KEY` in `client/`; AI is server-only.

### 10.11 Phase 6 Code Flow

Phase 6 has two independent flows: the PDF export flow and the security enforcement flow.

**PDF Export Flow:**

1. **Resume preview markup** — The developer wraps the rendered resume HTML in `<div className="resume-print-area">`. All toolbar UI (topbar, buttons, sidebars) gets `className="no-print"`. `<ExportPdfButton fileName="Resume_2026.pdf" />` is placed in the toolbar.

2. **User clicks "Export PDF"** — `handlePrint` runs in the browser's JavaScript thread. It temporarily sets `document.title = fileName` (this controls the suggested filename in the Save dialog).

3. **window.print()** — The browser freezes JavaScript, activates `@media print` CSS, and opens the system print/save dialog. At this moment: `body * { visibility: hidden }` hides everything; `.resume-print-area, .resume-print-area * { visibility: visible }` un-hides just the resume; `.no-print` elements are hidden. Tailwind styles remain fully applied because the actual page CSS is used.

4. **User saves as PDF** — The browser renders the visible area to a PDF. The `@page { margin: 12mm }` rule controls the page margins. The resume's `padding: 16mm` provides inner spacing.

5. **Dialog closes → title restored** — `setTimeout(() => { document.title = previousTitle }, 0)` fires after the print dialog closes, restoring the page title to its original value.

**Security Enforcement (verified in Phase 6, built throughout):**

1. **RLS at DB layer** — Every table (`resumes`, `resume_versions`, `job_contexts`, `ai_tailoring_runs`) has Row Level Security policies that filter by `auth.uid() = user_id`. Even if a bug bypassed the backend ownership checks, the database would reject cross-user reads/writes.

2. **Backend ownership at service layer** — Every service function queries with `.eq("user_id", userId)` — a second filter independent of RLS. The tailoring and version services add explicit ownership checks for linked resources (application, base resume).

3. **Auth middleware** — Every route on every new router is protected by `router.use(requireAuth)`, which validates the JWT and rejects `401` before any handler runs.

4. **Secret isolation** — `GEMINI_API_KEY` and `SUPABASE_SECRET_KEY` exist only in `server/.env`. They are read only by `config/env.ts` (server-side). The client bundle contains only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. All AI calls travel: browser → `server/` → Gemini, never browser → Gemini directly.

---

## 11. Final File Manifest

| Path | Add/Update | Phase | Purpose | Manual implementation notes |
|---|---|---|---|---|
| `supabase/migrations/20260601000001_create_resumes.sql` | Update (rewrite) | 1 | `resumes` table matching `ResumeRow` | Valid PG17; reuse `set_updated_at()`; `source_document_id` nullable, no FK |
| `supabase/migrations/20260601000002_create_resume_versions.sql` | Update (rewrite) | 1 | `resume_versions` matching `ResumeVersionRow` | `base_resume_id`, `resume_json`, `target_*`, `match_score` |
| `supabase/migrations/20260601000003_create_job_contexts.sql` | Update (rewrite) | 1 | `job_contexts` (`source_text`,`context_json`,`status`) | unique on `application_id` |
| `supabase/migrations/20260601000004_create_ai_tailoring_runs.sql` | Update (rewrite) | 1 | `ai_tailoring_runs` audit table | nullable `application_id`/`job_context_id` |
| `server/src/config/env.ts` | Update | 1 | Add `GEMINI_API_KEY?`, `GEMINI_MODEL` | key optional; model default |
| `server/.env` / `server/.env.example` | Update | 1 | Document Gemini vars | server-only |
| `server/src/modules/jobContexts/jobContextTypes.ts` | Add | 1 | JobContext TS types, row, DTO, mapper | no Zod here |
| `server/src/modules/jobContexts/jobContextSchema.ts` | Add | 1 | Zod for AI output + analyze body | server Zod |
| `client/src/features/applications/jobContextTypes.ts` | Add | 1 | Client mirror of JobContextDto | intentional duplication |
| `client/src/App.tsx` | Update | 1 | Documents→Resumes, +AI Builder, keep auth | full replacement |
| `client/src/features/kanban/components/KanbanBoard.tsx` | Update | 1, 3 | Topbar nav swap; Job Context tab in modal | targeted patches |
| `client/src/features/resumes/types.ts` | Update | 1 | Add `CreateResumeRequest`/`UpdateResumeRequest` | no Zod on client |
| `client/src/features/resumes/components/ResumeLibraryPage.tsx` | Add → Update | 1 → 2 | Stub then real library | full replacement in P2 |
| `client/src/features/resumeBuilder/components/AIResumeBuilderPage.tsx` | Add → Update | 1 → 3 | Stub then workspace | full replacement in P3 |
| `server/src/modules/resumes/resumeSchema.ts` | Add | 2 | Zod for resume create/update + `resumeJsonSchema` | bullet ids are plain strings |
| `server/src/modules/resumes/resumeService.ts` | Add | 2 | Resume DB access | reuse `rowToDto` |
| `server/src/modules/resumes/resumeController.ts` | Add → Update | 2 → 3 | CRUD handlers; + `matchAnalysisHandler` | envelopes; `next(err)` |
| `server/src/modules/resumes/resumeRoutes.ts` | Add → Update | 2 → 3,4 | `resumesRouter` (+ match, + tailor) | `wrap()` + `requireAuth` |
| `server/src/app.ts` | Update | 2 (3,5) | Register the three new routers | `.js` imports |
| `client/src/features/resumes/hooks/useResumes.ts` | Add | 2 | Resume CRUD hook | `accessToken`, raw body |
| `client/src/features/resumes/components/ResumeCard.tsx` | Add | 2 | Resume list item | `Button` |
| `client/src/features/resumes/components/CreateResumeModal.tsx` | Add | 2 | Create modal | `createEmptyResume(name)` |
| `server/src/modules/ai/jobContextAiService.ts` | Add | 3 | Gemini job extraction | @google/genai + JSON mode + Zod |
| `server/src/modules/jobContexts/jobContextService.ts` | Add | 3 | Get/analyze + ownership + upsert | one per application |
| `server/src/modules/jobContexts/jobContextController.ts` | Add | 3 | `{ jobContext }` handlers | `next(err)` |
| `server/src/modules/jobContexts/jobContextRoutes.ts` | Add | 3 | `jobContextsRouter` `/api/job-contexts` | distinct base |
| `server/src/modules/resumes/matchService.ts` | Add | 3 | Deterministic match scoring | respects `isIncluded` |
| `client/src/features/applications/hooks/useJobContext.ts` | Add | 3 | Load/analyze job context | `accessToken` |
| `client/src/features/applications/components/ApplicationJobContextTab.tsx` | Add | 3 | Paste-JD + display | in KanbanBoard modal |
| `client/src/features/resumeBuilder/types.ts` | Add | 3 | `MatchAnalysis`/`SectionMatch` | client mirror |
| `client/src/features/resumeBuilder/components/JobMatchAnalysis.tsx` | Add | 3 | Match panel UI | type-only import |
| `server/src/modules/ai/resumeTailoringAiService.ts` | Add | 4 | Tailor a bullet | fixes SDK + typo + Zod |
| `server/src/modules/resumes/tailoringSchema.ts` | Add | 4 | Tailor request body Zod | — |
| `server/src/modules/resumes/tailoringService.ts` | Add | 4 | Insert `ai_tailoring_runs` | matches rewritten columns |
| `server/src/modules/resumes/tailoringController.ts` | Add | 4 | Orchestrate tailoring | ownership + `{ result }` |
| `client/src/features/resumeBuilder/components/TailorSectionDrawer.tsx` | Add (placeholder) | 4 | Suggestion drawer | no auto-apply |
| `server/src/modules/resumeVersions/resumeVersionSchema.ts` | Add | 5 | Create-version Zod | reuse `resumeJsonSchema` |
| `server/src/modules/resumeVersions/resumeVersionService.ts` | Add | 5 | List/create versions | two ownership checks |
| `server/src/modules/resumeVersions/resumeVersionController.ts` | Add | 5 | `{ version }`/`{ versions }` | `next(err)` |
| `server/src/modules/resumeVersions/resumeVersionRoutes.ts` | Add | 5 | `resumeVersionsRouter` | distinct base |
| `client/src/features/resumes/hooks/useResumeVersions.ts` | Add | 5 | Versions hook | reuse client DTO |
| `client/src/features/resumeBuilder/components/SaveVersionModal.tsx` | Add | 5 | Save/link version | typed `Application[]` |
| `client/src/features/resumeBuilder/components/ExportPdfButton.tsx` | Add | 6 | Print-based PDF | `window.print()` |
| `client/src/features/resumeBuilder/components/LoadingStates.tsx` | Add | 6 | Loading/empty/error | — |
| `client/src/index.css` | Update | 6 | Print CSS | append |

---

## 12. Final Route Manifest

| Method | Route | Module | Auth required | Purpose |
|---|---|---|---|---|
| GET | `/api/resumes` | resumes | Yes | List the user's resumes |
| POST | `/api/resumes` | resumes | Yes | Create a resume |
| GET | `/api/resumes/:id` | resumes | Yes | Get one resume |
| PATCH | `/api/resumes/:id` | resumes | Yes | Update a resume |
| DELETE | `/api/resumes/:id` | resumes | Yes | Delete a resume |
| POST | `/api/resumes/:id/match-analysis` | resumes | Yes | Deterministic match vs. an application's job context |
| POST | `/api/resumes/:id/tailor-section` | resumes (tailoring) | Yes | AI suggestion for one section (stored, not applied) |
| GET | `/api/job-contexts/:applicationId` | jobContexts | Yes | Get the job context for an application (or null) |
| POST | `/api/job-contexts/:applicationId` | jobContexts | Yes | Analyze a pasted JD into a job context |
| POST | `/api/resume-versions/by-resume/:resumeId` | resumeVersions | Yes | Save a tailored version of a base resume |
| GET | `/api/resume-versions/by-resume/:resumeId` | resumeVersions | Yes | List versions of a resume |
| GET | `/api/resume-versions/by-application/:applicationId` | resumeVersions | Yes | List versions linked to an application |

> All routers apply `requireAuth` via `router.use(requireAuth)`. Existing routes (`/api/health`, `/api/applications`) are unchanged.

---

## 13. Final Database Manifest

| Table | Migration | Purpose | RLS enabled | Notes |
|---|---|---|---|---|
| `resumes` | `20260601000001` (rewrite) | Master structured resumes | Yes (4 policies) | `resume_json` jsonb; `source_document_id` nullable, **no FK** |
| `resume_versions` | `20260601000002` (rewrite) | Tailored snapshots linked to a resume/application | Yes (4 policies) | `base_resume_id`→resumes (set null, nullable); `application_id`→applications (set null) |
| `job_contexts` | `20260601000003` (rewrite) | AI-extracted job posting, 1 per application | Yes (4 policies) | unique(`application_id`); `context_json` jsonb; `status` check |
| `ai_tailoring_runs` | `20260601000004` (rewrite) | Audit of AI suggestions + acceptance | Yes (3 policies) | nullable `application_id`/`job_context_id` |
| `applications`, `profiles`, `activity_events` | `20260522093912` (existing) | Core app | Yes | unchanged; `set_updated_at()` defined here and reused |

---

## 14. Manual Implementation Order

1. **Database migrations** — rewrite the four files ([5.8]); run `npm run supabase:reset`.
2. **Server env** — `config/env.ts` + `server/.env` ([5.7]).
3. **Server shared types/schemas** — `jobContextTypes.ts`, `jobContextSchema.ts` (P1); `resumeSchema.ts` (P2). (`resumeTypes.ts` already exists.)
4. **Server services** — `resumeService` (P2); `jobContextAiService`, `jobContextService`, `matchService` (P3); `resumeTailoringAiService`, `tailoringService` (P4); `resumeVersionService` (P5).
5. **Server controllers/routes** — resume controller+routes (P2; extend P3/P4); jobContext controller+routes (P3); tailoring controller + schema (P4); resumeVersion controller+routes+schema (P5).
6. **App route registration** — `app.ts` (register all three new routers; if going strictly phase-by-phase, add each `app.use` when its module exists).
7. **Client types** — `resumes/types.ts` update (P1); `applications/jobContextTypes.ts` (P1); `resumeBuilder/types.ts` (P3).
8. **Client hooks** — `useResumes` (P2); `useJobContext` (P3); `useResumeVersions` (P5).
9. **Client components** — `ResumeLibraryPage`/`ResumeCard`/`CreateResumeModal` (P2); `ApplicationJobContextTab`/`JobMatchAnalysis`/`AIResumeBuilderPage` (P3); `TailorSectionDrawer` (P4); `SaveVersionModal` (P5); `ExportPdfButton`/`LoadingStates` + `index.css` (P6).
10. **App navigation** — `App.tsx` + `KanbanBoard` topbar (P1) and modal tab (P3).
11. **Dependencies** — `npm install @google/genai` in `server/`; set `GEMINI_API_KEY`.
12. **Manual testing** — run section [16].

After each phase: `cd server && npm run typecheck` and `cd client && npm run build`.

---

## 15. Validation Commands

> Only commands that exist in the repo's `package.json` files are listed. **There is no automated test runner** — the root `test` script is a stub (`echo … && exit 1`). "Validation" here means typecheck, build, lint, and a clean DB reset.

**Client** (from `client/`):
```bash
npm run dev        # Vite dev server on :3000
npm run build      # tsc -b && vite build  (this is your client typecheck + build)
npm run lint       # eslint .
npm run preview    # preview the production build
```

**Server** (from `server/`):
```bash
npm run typecheck  # tsc --noEmit  (run this after every server change)
npm run dev        # tsx watch src/server.ts on :8000
npm run build      # tsc
npm run start      # node dist/server.js
npm install @google/genai # one-time, Phase 3 (dependency change)
```

**Supabase** (from repo root):
```bash
npm run supabase:start   # supabase start
npm run supabase:reset   # supabase db reset  (applies the rewritten migrations)
npm run supabase:status  # supabase status
npm run supabase:stop    # supabase stop
```

**Both apps** (from repo root): `npm run dev` (runs client + server concurrently).

---

## 16. End-to-End Manual Test Script

Prerequisite: `npm run supabase:reset` succeeded; `GEMINI_API_KEY` set in `server/.env`; `npm run dev` running.

1. **Sign in** at `http://localhost:3000` (create an account if needed).
2. **Create/open an application** on the Kanban board (e.g. "Grab — SWE Intern"); click the card to open the details modal.
3. **Add a job description**: open the **Job Context** tab, paste the JD (≥50 chars), optionally a URL.
4. **Analyse job**: click **Analyze job**; confirm role summary, category, seniority, required/preferred skills, and any warnings render and persist on reopen.
5. **Create/select a resume**: go to **Resumes**, create "Master Resume 2026" (set a name), confirm it lists.
6. **Open AI builder**: go to **AI Resume Builder**.
7. **View match analysis**: select the resume + the target application, click **Analyze match**; confirm score, strong/missing signals, and recommended actions.
8. **Tailor a section** *(when the drawer is wired in)*: open `TailorSectionDrawer` for a section, **Generate suggestion**.
9. **Review suggestion**: read original vs suggested + rationale/warnings + hallucination risk.
10. **Accept/reject**: Accept hands the text to the parent (local only); Reject discards. Confirm an `ai_tailoring_runs` row exists with `accepted = false`.
11. **Save version**: open `SaveVersionModal`, name it "Grab SWE Intern - Jun 2026", link the application, save.
12. **Verify version in Resumes**: the version is listed under its base resume.
13. **Verify version in Application details**: reopen the application; the linked version appears.
14. **Export PDF**: with a resume preview wrapped in `.resume-print-area`, click **Export PDF** → print dialog shows only the resume → Save as PDF.

---

## 17. Known Limitations After Phase 6

- ~~**No structured resume editor yet.**~~ **RESOLVED 2026-06-04 (see §3.2).** A full structured editor (`ResumeEditor`), a rendered viewer (`ResumePreview`), a detail page (`ResumeDetailPage`), and a **PDF upload → AI parse** path now exist; edits persist via `PATCH /api/resumes/:id`. (AI *tailoring* into `resume_json` is still deferred — the Tailor buttons are placed but inert.)
- **Tailoring covers one bullet per call** (summary text, or the first bullet of a chosen experience/project). `skills_interests` tailoring is intentionally rejected by the backend. *(Note: the tailoring backend in §8 is still **not implemented**; the §3.2 AI Builder shows Tailor buttons as deferred placeholders.)*
- **PDF export is browser-print only** (no server-side PDF/DOCX). Quality depends on the browser and the `.resume-print-area` markup. *(Note: export — §10 — is still **not implemented**.)*
- **Job extraction is paste-only** (no URL scraping), per MVP scope. **Resume** extraction now accepts an uploaded PDF (parsed by Gemini natively) or pasted text — see §3.2.1.
- **Match analysis is deterministic/keyword-based** (no embeddings/RAG), per MVP scope.
- **AI runs are stored but not surfaced** in a history UI.
- **Mock Documents library** (`features/documents/`) is unlinked from navigation but its source files remain in the repo (delete them in a later cleanup if desired). Note: this is the sample/mock library, **not** the real per-application document upload added in §3.1 (which persists to Supabase Storage).
- **Client/server type duplication** (resume + job context types) is intentional — there is no shared package; keep the mirrors in sync manually.

---

## 18. Appendix - Original Handoff Deviations

Each item is a place this rectified version differs from `AI_RESUME_BUILDER_HANDOFF.md`, with the reason.

1. **Migrations rewritten, not added.** Original added `120001`–`4` that re-`create table` the same names → collide with existing `000001`–`4`. Those existing files are also invalid SQL (`create policy/trigger if not exists`, inline partial `unique … where`) and contradict the committed types. We rewrite `000001`–`4` to valid PG17 SQL matching the types. (Owner-approved.)
2. **`source_document_id` has no FK.** Original implied `references documents(id)`; there is no `documents` table. We keep it a nullable `uuid`.
3. **Backend imports use `.js`.** Required by `NodeNext`; the original omitted extensions.
4. **Named routers + `wrap()` + `router.use(requireAuth)`.** Original used `export default` + per-route `requireAuth` and passed `AuthenticatedRequest`-typed handlers directly (type error here).
5. **Centralized error handling.** Removed per-controller `z.ZodError` blocks; the app's existing handler maps `ZodError`→400.
6. **Response envelopes** (`{ resume }`, `{ jobContext }`, `{ version(s) }`, `{ analysis }`, `{ result }`) to match `{ application(s) }`.
7. **Reused existing types.** `resumeTypes.ts` / `resumes/types.ts` already exist; we did **not** recreate them, did not add `userId` to DTOs, used `CreateResumeRequest` (not `CreateResumeInput`), imported `rowToDto`/`versionRowToDto`, and called `createEmptyResume(name)` with its required argument. No `generateId` (used `crypto.randomUUID()`/string ids).
8. **No Zod on the client.** `zod` isn't a client dependency; the original Phase 1 client types imported it. Client validation is plain TS.
9. **`api()` used correctly.** Pass `accessToken` (required) and a **raw object** `body`; hooks take `accessToken` and unwrap envelopes. Original omitted the token and `JSON.stringify`-ed the body (double-encoded).
10. **`@/` alias + `import type`.** Replaced relative `../../../` imports; satisfied `verbatimModuleSyntax`.
11. **`Button` reused** from `@/components/ui/button` (it exists); the original assumed it might not.
12. **`App.tsx` targeted, not rewritten.** Preserved the session/login-signup flow and `KanbanBoard`/`LoginPage` prop contracts; replaced Documents with Resumes and added AI Builder; threaded `accessToken`. The original's `<KanbanBoard session=…/>` + propless `<LoginPage/>` + top tab bar would not compile.
13. **No `ApplicationDetailsModal`.** Integrated the Job Context tab into KanbanBoard's existing `selectedApp` modal; dropped references to nonexistent `ApplicationOverviewTab`/`ApplicationNotesTab`.
14. **AI SDK set to Gemini.** `import { GoogleGenAI } from "@google/genai"`, `ai.models.generateContent`, `config.responseMimeType: "application/json"`, `response.text` + Zod. Removed the Anthropic-style `openai.messages.create` / `content[0].text` (and the earlier OpenAI chat-completions shape). Fixed the `Tailoredu ResponseType` typo to `TailoringResponseType`.
15. **Env centralized.** Added `GEMINI_API_KEY?` + `GEMINI_MODEL` to `env.ts`; AI services read `env` and throw if the key is missing — instead of reading `process.env` directly.
16. **Distinct route bases** (`/api/job-contexts`, `/api/resume-versions`) instead of nesting under `/api/applications`/`/api/resumes` to avoid prefix overlap with the existing `applicationsRouter` and double `requireAuth`.
17. **Versioning hardened.** Reused `ResumeVersionDto`; validated `resumeJson` with the shared `resumeJsonSchema` (original `z.object({})` dropped the resume); ownership-checked **both** base resume and application before linking.
18. **PDF export via `window.print()` + print CSS** instead of copying `innerHTML` into a blank window (which loses Tailwind styling).
19. **Match analysis given a real endpoint.** Original rendered `MatchAnalysis` with no producer; we added `POST /api/resumes/:id/match-analysis` and wired the AI Builder to it.
20. **Single component locations.** One `ResumeLibraryPage` (`features/resumes/components/`) and the AI page under `features/resumeBuilder/components/` — the original had duplicate/ambiguous stubs.

---

*End of rectified handoff. The numbered sections (§§5–18) are the original implementation plan. The two
revision sections — **Phase 3.1 (2026-06-03)** and **Phase 3.2 (2026-06-04)** — sit in sequence immediately
after Phase 3 (§7) and before Phase 4 (§8); they document code that was subsequently implemented and verified.
Earlier sections carry "Superseded/Revised/RESOLVED" pointers to these revision sections where the shipped
code diverged from the plan.*
