# InternshipTracker

A full-stack web app for students to **track internship applications** on a Kanban board and — more
ambitiously — to **score and tailor a résumé against a specific job description** using AI. It can also
connect to Google to keep application deadlines in sync and to notice internship-related emails on its own.

- **Frontend:** React 19 + Vite + TypeScript + Tailwind — deployed on **Vercel**
- **Backend:** Node + Express (TypeScript, ESM) — deployed on **Render**
- **Database & Auth:** Supabase (Postgres + Auth + Storage)
- **AI:** Google Gemini, called **only** from the backend

---

## Features

Each feature below says what it does *and* how it works under the hood.

- **Kanban application tracker** — Every internship is a card that moves through status columns
  (`Wishlist → Applied → Online Assessment → Interview → Offer`, plus `Rejected` and `Ghosted`). Dragging
  a card to a new column is powered by [@dnd-kit](https://dndkit.com); a Postgres trigger records each
  move into an activity feed, so every card carries its own **status-change history**, and some statuses
  auto-set a follow-up deadline.

- **Résumé library & editor** — Upload a PDF and the AI parses it into clean, structured, editable
  sections (experience, education, skills). Every save is **versioned**, so you can keep a tailored copy
  per application without losing the original.

- **Job Fit Tailoring** *(the flagship)* — Paste a job description and the app tells you, honestly, how
  well your résumé fits and how to close the gaps. It works as a four-step loop:
  1. **Parse** — the AI extracts the JD's requirements, split into must-have vs nice-to-have.
  2. **Score** — an AI "judge" grades your résumé against each requirement as **met / partial / missing**,
     then plain, testable code turns those grades into a **0–100 fit score** with a clickable breakdown.
  3. **Tailor** — a chat assistant rewrites weak bullets to raise the score. It won't invent experience —
     if something's missing, it asks you.
  4. **Re-score** — applying a suggestion recomputes the score, closing the loop.

  Verdicts are **cached by résumé content**, so re-scoring an unchanged résumé returns the identical
  number — the score is stable and explainable, not a coin flip.

- **Interview practice** — Generates role-specific practice questions for any application, grounded in
  that application's parsed job context.

- **In-app calendar** — A month view in the board's sidebar showing your events and application
  deadlines, colour-coded by application status. Deadlines appear automatically.

- **Google Calendar sync** *(opt-in)* — Pushes application deadlines into a dedicated "InternshipTracker"
  calendar as all-day events. It requests **minimal scopes**, so it can create its own events but *cannot*
  read your personal calendar.

- **Automatic Gmail scanning** *(opt-in)* — Once you connect Gmail, a scheduled job quietly watches for
  internship-related email, classifies it with the AI, and surfaces it as a **notification with a
  suggested board move** — no manual checking required. Scanning starts clean at connect time (existing
  mail is marked "already seen" without being read), so it only ever surfaces mail that arrives *after*
  you connect.

- **Analytics dashboard** — Visualizes your pipeline as an application funnel, plus role and industry
  breakdowns the AI infers from your saved job descriptions.

- **Chrome extension** — A "Job Clipper" ([client/extension/](client/extension/)) that grabs the key
  fields from a job posting and deep-links into the app's Add-application form, prefilled.

---

## Tech stack

| Layer | Technology | Role |
|---|---|---|
| **Frontend** | React 19, Vite, TypeScript, Tailwind CSS | Single-page app, feature-sliced under `client/src/features/` |
| **Backend** | Node, Express (TypeScript, ESM) | REST API; one module per domain; the *only* caller of the AI |
| **Database / Auth** | Supabase (Postgres + Auth + Storage) | Data, user auth, file storage, Row-Level Security |
| **AI** | Google Gemini via `@google/genai` | Résumé/JD parsing, the scoring judge, tailoring, email classification |
| **Automation** | GitHub Actions | Hourly Gmail scan + auto-deploy of DB migrations |

---

## How it works

### The request lifecycle

Every feature follows the same path, so once you've read one you've read them all:

```
React component / hook
   → lib/api.ts        attaches the Supabase JWT as a Bearer token
   → Express route     requireAuth middleware validates the token with Supabase
   → controller        validates the request body with Zod
   → service           privileged DB access (Supabase secret key), scoped by user_id
   → Postgres / Gemini / Google API
   → typed response    errors become a machine-readable { error, code } the UI branches on
```

### Auth and data isolation

Auth is **client-side**: the browser signs in through Supabase with the *publishable* (anon) key and
receives a JWT. The server re-validates that token on every protected request and does privileged work
with the *secret* (service-role) key. Each user's data is isolated **twice over** — Row-Level Security on
every table (`auth.uid() = user_id`) *and* an explicit `user_id` filter in every backend query.

### The AI gateway (staying inside the free tier)

Google's free Gemini tier limits *requests*, not tokens. So every AI call funnels through one governed
gateway ([aiGateway.ts](server/src/modules/ai/aiGateway.ts)) that **serializes** calls and **spaces**
them out, paired with a retry layer ([aiRetryService.ts](server/src/modules/ai/aiRetryService.ts)) that
tells a recoverable per-minute limit apart from an exhausted daily quota. In plain terms: this is what
keeps the app usable on a free key without leaking raw rate-limit errors to users. Each feature spends
exactly **one** AI call per action, with the heavy reasoning packed inside it.

### The scheduled Gmail scan

The email scan runs as a standalone script ([pollMail.ts](server/src/scripts/pollMail.ts)) invoked
**hourly by GitHub Actions** ([poll-mail.yml](.github/workflows/poll-mail.yml)), not as an HTTP endpoint —
so there's no unauthenticated trigger to protect. It loops over every connected account, isolating each
user in its own try/catch so one dead token never stops the batch.

---

## Repository structure

```
InternshipTracker/
├── client/                         React + Vite frontend
│   ├── src/features/               Feature-sliced UI (kanban, resumes, resumeBuilder,
│   │                               calendar, notifications, analytics, auth, …)
│   ├── src/lib/                    Supabase client, API wrapper, Google auth helpers
│   └── extension/                  Chrome "Job Clipper" extension
├── server/                         Express API
│   ├── src/modules/                One module per domain: routes → controller → service → schema
│   │   ├── ai/                     Governed Gemini gateway + retry/quota classification
│   │   ├── resumes/                Résumé ↔ JD scoring & tailoring (the flagship)
│   │   ├── googleMail/             Gmail OAuth + scanning pipeline
│   │   └── googleCalendar/         Calendar OAuth + deadline sync
│   ├── src/config/env.ts           Zod-validated environment config
│   └── src/scripts/pollMail.ts     Entry point for the scheduled Gmail scan
├── supabase/migrations/            Database schema (Postgres + RLS policies)
├── .github/workflows/              CI, migration deploy, scheduled Gmail poll
└── docs/                           Setup guides
```

---

## Quick start (run it locally)

This gets the whole app running on your machine against a **local** Supabase stack. Nothing is deployed;
everything points at `localhost`.

### Prerequisites

- Node.js 22+
- [Supabase CLI](https://supabase.com/docs/guides/cli) (runs the local database in Docker)
- A free [Google AI Studio](https://aistudio.google.com) API key — only if you want the AI features

### 1. Install dependencies

```bash
npm run install:all      # installs root, client, and server packages
```

### 2. Start the local database

```bash
npm run supabase:start   # boots local Postgres + Auth and applies every migration
```

This prints your **local** Supabase URL and keys — keep them handy for the next step.

### 3. Configure environment variables

```bash
cp client/.env.example client/.env.local
cp server/.env.example  server/.env
```

Paste the URL and keys from step 2 into both files. For local development the defaults already point at
`localhost`, so you usually only need to fill in the Supabase keys (and `GEMINI_API_KEY` for AI features).
See [Environment variables](#environment-variables) for what each one means.

### 4. Run the app

```bash
npm run dev              # client on http://localhost:3000, server on http://localhost:8000
```

Open http://localhost:3000 and sign up. That's it.

> The Google Gmail/Calendar features are **optional** — the app boots and runs fine without them. To turn
> them on locally, follow [docs/google-signin-setup.md](docs/google-signin-setup.md).

---

## Environment variables

The same variables exist for local and hosted; only the **values** differ (see
[Local vs. hosted](#local-vs-hosted) below).

### Client (`client/.env.local`)

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Supabase **publishable/anon** key — safe to expose to the browser. |
| `VITE_API_URL` | Base URL of the Express API. |

### Server (`server/.env`)

**Required**

| Variable | Description |
|---|---|
| `SUPABASE_URL` | Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable/anon key — used only to validate user JWTs. |
| `SUPABASE_SECRET_KEY` | Secret/service-role key — full DB access. **Server-only, never expose.** |

**Server & CORS** (sensible dev defaults)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8000` | Port the API listens on. |
| `CORS_ORIGIN` | `http://localhost:3000` | Allowed browser origin — **must** be the client URL. |
| `CLIENT_APP_URL` | `http://localhost:3000` | Where the server redirects back to after Google OAuth. |

**AI** (required for résumé scoring/tailoring/interview practice)

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio key. Optional so non-AI development still boots; AI calls fail with a clear message if unset. |
| `GEMINI_PARSE_MODEL`, `GEMINI_MODEL`, `GEMINI_JUDGE_MODEL`, `GEMINI_*_THINKING_LEVEL`, `GEMINI_MIN_SPACING_MS`, `GEMINI_REQUEST_TIMEOUT_MS` | Model/pacing tuning — all default in [env.ts](server/src/config/env.ts); set only to override. |

**Google Gmail + Calendar** (optional)

| Variable | Description |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth client. |
| `GOOGLE_REDIRECT_URI` | Calendar OAuth callback (`…/api/google-calendar/callback`). |
| `GOOGLE_GMAIL_REDIRECT_URI` | Gmail OAuth callback (`…/api/google-mail/callback`). |
| `TOKEN_ENCRYPTION_KEY` | 32-byte hex (64 chars); encrypts stored Google refresh tokens. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |

---

## Scripts

**Root**

```bash
npm run dev              # client + server together
npm run dev:client       # client only
npm run dev:server       # server only
npm run install:all      # install all deps
npm run supabase:start   # start local database
npm run supabase:stop    # stop local database
npm run supabase:reset   # reset local database to a clean state
```

**Client** (`client/`) — `dev`, `build`, `lint`, `test`, `build:extension`
**Server** (`server/`) — `dev`, `build`, `start`, `typecheck`, `test`, `poll-mail`

---

## Testing

```bash
npm --prefix server run typecheck   # type safety
npm --prefix server run test        # backend unit tests
npm --prefix client  run lint       # frontend lint
npm --prefix client  run test       # frontend unit tests
npm --prefix client  run build      # verify the production build
```

CI runs the equivalent checks on every pull request, plus a full Supabase migration apply — see
[.github/workflows/ci.yml](.github/workflows/ci.yml).

---

## Deployment (hosted)

Local development runs everything on `localhost` against a local database. **Production** runs the exact
same code across three managed services, wired together by URLs:

| Piece | Platform | How it's built |
|---|---|---|
| **Client** | Vercel | Build `npm run build` in `client/`, serve `dist/`. Set the three `VITE_*` vars. |
| **Backend** | Render | Build `npm install && npm run build` in `server/`, start `npm run start`. Set the server vars. |
| **Database** | Supabase (hosted project) | Migrations deploy automatically on merge to `main` via [deploy-supabase-migrations.yml](.github/workflows/deploy-supabase-migrations.yml). |
| **Scheduled Gmail scan** | GitHub Actions | Runs hourly via [poll-mail.yml](.github/workflows/poll-mail.yml) using repository secrets. |

### Local vs. hosted

The variables are identical — only the values change from `localhost` to your live URLs. This table is the
part people miss:

| Variable | Local value | Hosted value |
|---|---|---|
| `VITE_SUPABASE_URL` / `SUPABASE_URL` | `http://127.0.0.1:54321` | `https://<project-ref>.supabase.co` |
| `VITE_API_URL` | `http://localhost:8000` | `https://<your-api>.onrender.com` |
| `CORS_ORIGIN` | `http://localhost:3000` | `https://<your-app>.vercel.app` |
| `CLIENT_APP_URL` | `http://localhost:3000` | `https://<your-app>.vercel.app` |
| `GOOGLE_REDIRECT_URI` | `http://localhost:8000/api/google-calendar/callback` | `https://<your-api>.onrender.com/api/google-calendar/callback` |
| `GOOGLE_GMAIL_REDIRECT_URI` | `http://localhost:8000/api/google-mail/callback` | `https://<your-api>.onrender.com/api/google-mail/callback` |
| Supabase keys, `GEMINI_API_KEY`, `TOKEN_ENCRYPTION_KEY` | local/dev values | the **hosted project's** values, set as platform secrets |

**Two things that silently break production if you forget them:**
1. `CORS_ORIGIN` and `CLIENT_APP_URL` default to `localhost`, so the deployed frontend is CORS-blocked
   until you set them to your Vercel URL on Render.
2. Any hosted Google redirect URI must also be registered in the Google Cloud Console for the OAuth client
   (see [docs/google-signin-setup.md](docs/google-signin-setup.md)).

---

## License

ISC — see [package.json](package.json).
