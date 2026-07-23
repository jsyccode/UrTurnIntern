# UrTurnIntern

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

- **Google Calendar sync** *(opt-in)* — Pushes application deadlines into a dedicated "UrTurnIntern"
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
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) — **installed and running.** The
  Supabase CLI runs your local Postgres + Auth stack as Docker containers; `supabase start` will fail with
  a connection error if Docker isn't running.
- [Supabase CLI](https://supabase.com/docs/guides/cli)
- A free [Google AI Studio](https://aistudio.google.com) API key — only if you want the AI features

### 1. Install dependencies

```bash
npm run install:all      # installs root, client, and server packages
```

### 2. Start the local database

Make sure Docker Desktop is open and running first, then:

```bash
npm run supabase:start   # boots local Postgres + Auth and applies every migration
```

First run pulls several Docker images, so it can take a few minutes. This prints your **local** Supabase
URL and keys — keep them handy for the next step. (You can also browse the local database in **Supabase
Studio** at http://127.0.0.1:54323 once it's running.)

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
same code across three managed services — Vercel (client), Render (backend), Supabase (database) — plus
GitHub Actions for the two scheduled/automated jobs. The services need each other's URLs, so **order
matters**: the steps below deploy the backend before the frontend, then loop back once to wire the
frontend's URL into the backend's CORS setting.

### 1. Create the hosted Supabase project

1. At [supabase.com](https://supabase.com), create a new project. Save the **database password** you set —
   you'll need it later.
2. Once it's provisioned, go to **Project Settings → API** and note down:
   - **Project URL** (`https://<project-ref>.supabase.co`)
   - **anon / publishable key**
   - **service_role / secret key**
3. Go to **Project Settings → General** and note the **Reference ID** (`<project-ref>`) — you'll need it
   for GitHub Actions in step 6.

Don't apply migrations manually yet — step 6 sets up the GitHub Action that pushes
[`supabase/migrations/`](supabase/migrations/) to this project automatically.

### 2. Deploy the backend to Render

1. At [render.com](https://render.com): **New → Web Service**, connect this GitHub repo.
2. Set:
   - **Root Directory:** `server`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm run start`
3. Under **Environment**, add a `NODE_VERSION` variable set to `22` (neither `package.json` pins an
   `engines` field, so Render may default to an older Node otherwise), plus the server variables listed
   under [Environment variables](#environment-variables) above, using the **hosted** values from the
   [Local vs. hosted](#local-vs-hosted) table below:
   - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` — from step 1
   - `GEMINI_API_KEY` — your Google AI Studio key
   - `CORS_ORIGIN`, `CLIENT_APP_URL` — leave as `http://localhost:3000` for now; you'll come back and fix
     these in step 4 once the Vercel URL exists
   - `GOOGLE_*` variables — only if you're enabling Gmail/Calendar (see step 5); otherwise skip, the app
     boots fine without them
   - Leave `PORT` unset — Render injects its own `PORT` and the app already reads `process.env.PORT`
4. Deploy. Once it's live, copy the service URL Render gives you
   (`https://<your-api>.onrender.com`) — you'll need it next.

### 3. Deploy the frontend to Vercel

1. At [vercel.com](https://vercel.com): **Add New → Project**, import this GitHub repo.
2. Set:
   - **Root Directory:** `client`
   - **Framework Preset:** Vite (auto-detected)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add the three client env vars (**Project Settings → Environment Variables**):
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — same values as the Supabase ones from step 1
   - `VITE_API_URL` — the Render URL from step 2
4. Deploy. Copy the resulting URL (`https://<your-app>.vercel.app`).

### 4. Point the backend back at the frontend

The backend still has `CORS_ORIGIN` and `CLIENT_APP_URL` pointed at `localhost`, which will silently block
every request from the deployed frontend. Go back to Render → **Environment** and update both to your
Vercel URL from step 3, then let it redeploy.

### 5. (Optional) Google Gmail/Calendar sign-in

Only needed if you want the Gmail scanning / Calendar sync features live in production. Set
`GOOGLE_REDIRECT_URI` and `GOOGLE_GMAIL_REDIRECT_URI` on Render to the hosted callback URLs
(`https://<your-api>.onrender.com/api/google-calendar/callback` and `.../api/google-mail/callback`), then
register those same URLs in Google Cloud Console. Full walkthrough:
[docs/google-signin-setup.md](docs/google-signin-setup.md).

### 6. GitHub Actions secrets (migrations + scheduled Gmail scan)

Two workflows need repository secrets to run: **Settings → Secrets and variables → Actions → New
repository secret** on this GitHub repo.

- **[deploy-supabase-migrations.yml](.github/workflows/deploy-supabase-migrations.yml)** — pushes
  `supabase/migrations/` to the hosted project on every merge to `main`. Needs:
  - `SUPABASE_ACCESS_TOKEN` — generate at
    [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens)
  - `SUPABASE_PROJECT_REF` — the Reference ID from step 1
  - `SUPABASE_DB_PASSWORD` — the database password you set in step 1

  Once these are set, apply the schema to your fresh project by manually running the workflow once:
  **Actions tab → Deploy Supabase migrations → Run workflow**.

- **[poll-mail.yml](.github/workflows/poll-mail.yml)** — runs the Gmail scan hourly. Only needed if you set
  up Google sign-in (step 5). Needs the same `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
  `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `GOOGLE_REDIRECT_URI`, `GOOGLE_GMAIL_REDIRECT_URI`, `TOKEN_ENCRYPTION_KEY` values you already set on
  Render, added here as repository secrets too (GitHub Actions can't read Render's env vars).

### 7. Verify

- `https://<your-api>.onrender.com/api/health` returns `{"ok":true,...}` — backend is up.
- `https://<your-app>.vercel.app` loads and you can sign up / log in — frontend ↔ Supabase auth works.
- Add an application and confirm it saves — frontend ↔ backend ↔ database round-trip works.
- **Actions tab** shows the migrations workflow succeeded (step 6) — database schema is in sync.

> Render's free tier spins down after inactivity — the first request after a while can take 50+ seconds
> to respond. That's expected, not a bug.

### Troubleshooting

- **Sign-up/login hangs or fails on the deployed app, works locally** → you forgot step 4. `CORS_ORIGIN`
  and `CLIENT_APP_URL` on Render are still `localhost`, so the browser silently blocks the request. Check
  your browser console for a CORS error to confirm.
- **`supabase db push` / the migrations workflow fails with an auth error** → `SUPABASE_ACCESS_TOKEN` is
  wrong or expired, or `SUPABASE_PROJECT_REF` doesn't match the project the password belongs to.
- **Google sign-in works locally but not hosted** → the hosted redirect URI isn't registered in Google
  Cloud Console yet — see step 5 and [docs/google-signin-setup.md](docs/google-signin-setup.md).
- **`supabase start` hangs or errors immediately** → Docker Desktop isn't running (local dev only — see
  [Prerequisites](#prerequisites)).

### Local vs. hosted

Reference for every variable that changes between environments (used throughout the steps above):

| Variable | Local value | Hosted value |
|---|---|---|
| `VITE_SUPABASE_URL` / `SUPABASE_URL` | `http://127.0.0.1:54321` | `https://<project-ref>.supabase.co` |
| `VITE_API_URL` | `http://localhost:8000` | `https://<your-api>.onrender.com` |
| `CORS_ORIGIN` | `http://localhost:3000` | `https://<your-app>.vercel.app` |
| `CLIENT_APP_URL` | `http://localhost:3000` | `https://<your-app>.vercel.app` |
| `GOOGLE_REDIRECT_URI` | `http://localhost:8000/api/google-calendar/callback` | `https://<your-api>.onrender.com/api/google-calendar/callback` |
| `GOOGLE_GMAIL_REDIRECT_URI` | `http://localhost:8000/api/google-mail/callback` | `https://<your-api>.onrender.com/api/google-mail/callback` |
| Supabase keys, `GEMINI_API_KEY`, `TOKEN_ENCRYPTION_KEY` | local/dev values | the **hosted project's** values, set as platform secrets |

---

## License

ISC — see [package.json](package.json).
