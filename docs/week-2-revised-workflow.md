# InternshipTracker - Week 2 Revised Workflow

Updated after scanning the current codebase on 2026-05-25.

Current stack: Vite React client, Express TypeScript server, Supabase local database/auth, Supabase migrations. The original workflow assumed Next.js route files, so this version maps ownership to the repo as it exists now.

## Current Codebase Status

### Infrastructure, Auth, Database, API

- [x] Root `package.json` has scripts for client, server, Supabase, and install-all.
- [x] Client app uses Vite React TypeScript.
- [x] Server app uses Express TypeScript.
- [x] Supabase client exists in `client/src/lib/supabase.ts`.
- [x] Server Supabase clients exist in `server/src/lib/supabase.ts`.
- [x] Environment validation exists in `server/src/config/env.ts`.
- [x] Login UI exists in `client/src/features/auth/components/LoginPage.tsx`.
- [x] Signup UI exists in `client/src/features/auth/components/SignUpPage.tsx`.
- [x] Client session handling exists in `client/src/App.tsx`.
- [x] Protected backend application routes use bearer token auth through `requireAuth`.
- [x] Supabase migration creates `profiles`, `applications`, and `activity_events`.
- [x] RLS is enabled for those tables.
- [x] RLS policies restrict rows by `auth.uid()`.
- [x] Local migration was applied successfully with `npx supabase migration up --local`.
- [x] `public.applications` is visible to Supabase REST after restart.
- [ ] Client route-level routing is not implemented; the app currently switches auth/Kanban views inside `App.tsx`.
- [ ] No deployed Vercel preview was confirmed from this scan.
- [ ] `server/.env` exists locally and contains secrets; confirm it is not committed.
- [ ] Client lint currently fails on two issues: `buttonVariants` export and `useApplications` effect refresh call.

### Applications and Kanban

- [x] `client/src/features/applications/` exists.
- [x] `client/src/features/kanban/` exists.
- [x] Application type definitions exist.
- [x] Add Application form exists.
- [x] Application card component exists.
- [x] Kanban board has six statuses: Wishlist, Applied, OA, Interview, Offer, Rejected.
- [x] Kanban board reads real application data through `useApplications`.
- [x] Add Application form creates rows through the backend API.
- [x] Backend supports list/create/update/delete for applications.
- [x] Server validation exists with Zod.
- [x] Loading and error banners exist on the Kanban board.
- [ ] Query-parameter prefill is not implemented.
- [ ] Application list page is not separate from Kanban board.
- [ ] Application detail page is not implemented.
- [ ] Edit flow is not implemented in the UI.
- [ ] Delete flow exists on the backend/hook but is not exposed in the UI.
- [ ] Drag-and-drop Kanban status updates are not implemented.
- [ ] Status history is created only by DB trigger into `activity_events`; no UI timeline exists.

### Documents

- [ ] No `features/documents` folder exists.
- [ ] No Supabase Storage bucket setup is present in repo code.
- [ ] No `documents` table migration exists.
- [ ] No upload form exists.
- [ ] No attach-document flow exists.
- [ ] No resume text extraction exists.

### Dashboard and Analytics

- [ ] No `features/dashboard` folder exists.
- [ ] No `features/analytics` folder exists.
- [ ] No stat cards, charts, or health alerts are implemented.

### AI

- [ ] No active AI feature module exists in this nested project.
- [ ] No OpenAI SDK dependency is present in `server/package.json`.
- [ ] No AI routes exist in `server/src/modules`.
- [ ] No resume tailoring UI exists.
- [ ] No fit score route exists.
- [ ] No AI suggestion persistence table exists.

### Email Status Automation

- [ ] No email provider OAuth exists.
- [ ] No Gmail API integration exists.
- [ ] No email account connection table exists.
- [ ] No email event/status detection pipeline exists.
- [ ] No review/confirm UI exists before updating application status.

### Browser Extension

- [ ] No `extension/` folder exists.
- [ ] No Manifest V3 `manifest.json` exists.
- [ ] No extension popup UI exists.
- [ ] No content script exists for reading job listing pages.
- [ ] No platform detection exists for LinkedIn, JobStreet, MyCareersFuture, Indeed, or company portals.
- [ ] No URL handoff exists from the extension into the web app.
- [ ] Add Application query-parameter prefill is not implemented yet, so the extension has no receiving flow.
- [ ] No extension demo/test checklist exists.

## Revised Sprint 2 - Current Week - Stabilise Core Tracking

Goal: make the existing app reliable end to end before adding documents, AI, or email access.

### Member 1 - Infrastructure and Database

- [ ] Fix local setup docs for the nested project path.
- [ ] Add `.env.example` files for root, client, and server with placeholder values only.
- [ ] Confirm `server/.env`, `client/.env.local`, and Supabase local state are ignored.
- [ ] Fix client lint errors.
- [ ] Run `npm --prefix client run build`.
- [ ] Run `npm --prefix client run lint`.
- [ ] Run `npm --prefix server run typecheck`.
- [ ] Add a short `docs/local-setup.md` with Supabase commands:
  - `npx supabase start`
  - `npx supabase migration up --local`
  - `npx supabase stop`
  - `npx supabase start`
- [ ] Confirm two users can sign up and only see their own applications.

Done when: a teammate can clone, install, create env files, start Supabase, run the app, sign up, and create an application without schema or auth errors.

### Member 2 - Applications and Kanban

- [x] Create application form connected to backend.
- [x] Kanban board reads real data.
- [x] Backend supports application CRUD.
- [ ] Add delete button and confirmation UI.
- [ ] Add edit application modal using the existing form with `prefill`.
- [ ] Add query-parameter prefill for company, role, platform, URL, and job description.
- [ ] Add empty states per Kanban column.
- [ ] Add card click behavior for details.
- [ ] Create a simple application detail panel/modal before building full routing.

Done when: create, edit, delete, refresh, and view detail all work for applications.

### Member 3 - Documents Foundation

- [x] Create `client/src/features/documents`.
- [x] Add static document library UI.
- [x] Add static resume upload UI.
- [x] Draft migration for `documents`.
- [x] Draft migration for `application_documents`.
- [x] Decide where raw resume files live: Supabase Storage bucket `documents`. (Can be stored in Supabase Storage section by creating a bucket)
- [x] Decide where extracted resume text lives: `documents.extracted_text`. (Can be added to a database column that will be decided later) (After teammate pull, run npx supabase migration up --local to update local database and run npx supabase stop and npx supabase start to restart the supabase)

Done when: the document UI exists and the database/storage design is reviewed, even if upload is not connected yet.

### Member 4 - AI Resume Tailoring Foundation

- [ ] Create `server/src/modules/ai`.
- [ ] Add `OPENAI_API_KEY` to `server/.env.example`, not real env files.
- [ ] Add OpenAI SDK dependency to server.
- [ ] Define `POST /api/ai/tailor-resume` contract:
  - input: `applicationId`, `resumeText`, `jobDescription`
  - output: structured list of rewrite suggestions
- [ ] Create `ai_suggestions` migration draft.
- [ ] Add prompt guardrails: no fabricated experience, preserve truthful facts, output suggestions not final edits.
- [ ] Build a static resume tailoring panel in the client.

Done when: the team agrees on the API contract and the UI can display mocked AI suggestions.

### Member 5 - Email Status Automation Spike

- [ ] Write `docs/email-status-automation.md`.
- [ ] Choose first provider: Gmail only.
- [ ] Define minimal status mapping:
  - received application confirmation -> Applied
  - online assessment invitation -> OA
  - interview invitation -> Interview
  - offer email -> Offer
  - rejection email -> Rejected
- [ ] Design a human-confirmation flow before changing status automatically.
- [ ] Draft migrations:
  - `email_connections`
  - `email_events`
  - `status_update_suggestions`
- [ ] Decide MVP sync mode: manual "Scan inbox" button first, push notifications later.

Done when: there is a reviewed technical design and schema plan for email scanning, without requesting Gmail permissions yet.

### Member 5 - Browser Extension Spike

- [ ] Create `docs/browser-extension-plan.md`.
- [ ] Create an empty `extension/` folder with planned structure documented.
- [ ] Decide extension MVP scope:
  - detect current tab URL
  - detect platform from hostname
  - guess company/role from page title or selected text
  - open the web app with query parameters
- [ ] Define the handoff URL format:
  - `/applications/new?company=&role=&platform=&url=&jobDescription=`
- [ ] Coordinate with Member 2 so the Add Application form can read those query parameters.
- [ ] Decide whether job description extraction happens in Sprint 3 or later.
- [ ] Create a test matrix for LinkedIn, JobStreet, MyCareersFuture, Indeed, and generic company portals.

Done when: the extension MVP is designed clearly enough that implementation can start without blocking on app routing or form prefill decisions.

## Recommended Architecture Changes

### Email Status Automation

Start with a manual Gmail scan rather than always-on mailbox watching. Gmail push notifications require Cloud Pub/Sub setup, mailbox `watch`, and renewal at least every 7 days; Google also recommends handling missed notifications with fallback sync. That is too much for the first implementation sprint.

Use the narrowest scope possible. Gmail's own scope guidance says to request only the access your app needs, and broad Gmail scopes can require verification or security assessment. For an MVP, avoid storing full email bodies unless absolutely necessary.

Suggested flow:

- User clicks "Connect Gmail".
- Server completes OAuth and stores encrypted refresh token.
- User clicks "Scan inbox".
- Server searches recent job-related emails from known senders/keywords.
- Server extracts metadata and small snippets.
- Server creates `status_update_suggestions`.
- User reviews and accepts/rejects each suggestion.
- Only accepted suggestions update `applications.status`.

### AI Resume Tailoring

Use backend routes only. Do not call OpenAI from the browser. The client should send application/resume/job-description context to the Express server, and the server should call OpenAI with strict output structure.

Suggested flow:

- User uploads or pastes resume text.
- User stores job description in the application notes/job description field.
- User clicks "Tailor resume".
- Server sends resume text and job description to OpenAI.
- Server returns structured suggestions.
- UI shows original bullet, suggested bullet, and rationale.
- User accepts suggestions manually.

For OpenAI, plan around text generation with structured outputs so the response is predictable for the UI. OpenAI's Responses API text generation guide and structured output guide are the relevant references.

### Browser Extension

Keep the first extension version intentionally small. It should not need auth tokens, Supabase keys, or direct database access. It should only read the current job page, infer a few fields, and open the web app with query parameters. The web app remains responsible for authentication and saving.

Suggested flow:

- User opens a job listing page.
- User clicks the InternshipTracker extension.
- Extension reads tab URL and title.
- Extension detects platform from hostname.
- Extension optionally reads selected text as job description.
- Extension opens the web app Add Application flow with query parameters.
- Web app pre-fills the form.
- User reviews and saves.

Do not make the extension write to Supabase directly. That keeps secrets out of the browser extension and keeps all application creation behind the normal authenticated web app flow.

## Revised Sprint 3 - Weeks 5-6 - Documents + Status Updates

Goal: attach resumes to applications and make statuses editable/reliable.

### Member 1

- [ ] Apply `documents`, `application_documents`, `ai_suggestions`, `email_connections`, `email_events`, and `status_update_suggestions` migrations.
- [ ] Regenerate `client/src/lib/database.types.ts`.
- [ ] Add RLS policies for all new user-owned tables.
- [ ] Add encrypted-token storage approach for Gmail OAuth tokens.

### Member 2

- [ ] Implement edit/delete/detail flows.
- [ ] Implement drag-and-drop Kanban with status update.
- [ ] Show status change history from `activity_events`.
- [ ] Add manual status update controls on each card/detail panel.
- [ ] Implement Add Application query-parameter prefill for extension handoff.
- [ ] Add a route or UI state that can open the Add Application form immediately when extension parameters are present.

### Member 3

- [ ] Connect document upload to Supabase Storage.
- [ ] Store document metadata in `documents`.
- [ ] Attach documents to applications.
- [ ] Extract/store plain text from resumes for AI.

### Member 4

- [ ] Implement `POST /api/ai/tailor-resume`.
- [ ] Store generated suggestions in `ai_suggestions`.
- [ ] Build accept/reject UI for suggestions.
- [ ] Add basic fit-score placeholder only if resume text and job description are both available.

### Member 5

- [ ] Create `extension/manifest.json` using Manifest V3.
- [ ] Build extension popup HTML/CSS/JS.
- [ ] Implement current tab URL/title capture.
- [ ] Implement platform detection from hostname.
- [ ] Implement company and role guessing from page title.
- [ ] Open the web app with query parameters.
- [ ] Test prefill on at least two job sites.
- [ ] Implement Gmail OAuth proof of concept.
- [ ] Implement manual inbox scan for the signed-in user.
- [ ] Generate status update suggestions, not automatic updates.
- [ ] Build review UI for email-derived suggestions.

## Revised Sprint 4 - Weeks 7-8 - AI + Email + Extension Integration

Goal: make the new differentiators demonstrable but still controlled by the user.

- [ ] Resume tailoring works end to end from application detail.
- [ ] Accepted suggestions can be copied/exported into a resume draft.
- [ ] Email scan identifies at least three real status categories reliably.
- [ ] Email-derived status updates require user confirmation.
- [ ] Extension can extract selected job description text and pass it into the Add Application form.
- [ ] Extension works on LinkedIn, JobStreet, and MyCareersFuture for URL/platform/company/role prefill.
- [ ] Creating an application from extension handoff stores the listing URL and job description.
- [ ] Dashboard shows pending status suggestions and pending AI suggestions.
- [ ] Add audit trail: whether a status was changed manually or suggested from email.

## Revised Sprint 5 - Weeks 9-10 - Extension, Polish, and Demo

Goal: stable demo, not maximum feature count.

- [ ] Seed demo user with applications across all statuses.
- [ ] Seed/upload at least one resume.
- [ ] Demo flow: open job listing -> click extension -> prefill application -> save -> attach resume -> tailor resume -> scan email -> accept status update -> view Kanban.
- [ ] Extension install instructions are documented for Chrome/Chromium.
- [ ] Extension fallback state explains when page extraction fails and asks the user to select/copy text manually.
- [ ] Extension does not contain API keys or Supabase credentials.
- [ ] Hide or clearly label unfinished features.
- [ ] Run full lint/build/typecheck before every merge.
- [ ] Confirm no `.env` files or secrets are committed.

## Current Verification

- [x] `npm --prefix client run build` passes.
- [x] `npm --prefix server run typecheck` passes.
- [ ] `npm --prefix client run lint` fails and needs cleanup.

## External References

- Gmail push notifications use Cloud Pub/Sub and mailbox `watch`; the watch must be renewed regularly, and missed notifications need fallback sync: https://developers.google.com/workspace/gmail/api/guides/push
- Gmail scopes should be as narrow as possible; broad read/modify scopes are restricted and can require verification or security assessment: https://developers.google.com/workspace/gmail/api/auth/scopes
- OpenAI text generation and structured outputs are the right planning references for resume-tailoring responses that the UI can parse: https://developers.openai.com/api/docs/guides/text and https://developers.openai.com/api/docs/guides/structured-outputs
