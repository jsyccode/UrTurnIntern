# CLAUDE.md

This file provides essential, permanent guidance for developers working on InternshipTracker.

---

## Stack

- **Frontend**: React + Vite + TypeScript
- **Backend**: Node + Express
- **Styling**: Tailwind CSS
- **Database & Auth**: Supabase
- **AI Calls**: Must go through the backend, never directly from the client

---

## Project Structure

```
InternshipTracker/
├── client/               → React + Vite frontend
├── server/               → Express API
├── server/routes/        → Route definitions
├── server/src/modules/ai/ → Gemini/AI integration logic
├── server/src/modules/googleCalendar/ → Google Calendar OAuth + deadline sync
├── client/src/features/calendar/ → In-app calendar UI (board sidebar)
├── supabase/             → Database migrations
└── docs/                 → Project documentation (for detailed guides)
```

---

## Commands

**From repo root:**

```bash
npm run dev              # Run client (port 3000) + server (port 8000) concurrently
npm run dev:client       # Client only
npm run dev:server       # Server only
npm run install:all      # Install all deps
npm run supabase:start   # Start local database
npm run supabase:stop    # Stop local database
npm run supabase:reset   # Reset database to clean state
```

**Client only** (from `client/`):

```bash
npm run dev              # Vite dev server
npm run build            # Production build
npm run lint             # ESLint check
```

**Server only** (from `server/`):

```bash
npm run dev              # Express with hot reload
npm run build            # Compile TypeScript
npm run start            # Run production build
```

---

## Rules

- **Never commit `.env`** — Add to `.gitignore` and document required variables
- **Frontend env variables** must use `VITE_` prefix
- **AI calls** must route through backend (`server/src/modules/ai/`), never direct client calls
- **No force-push to main** — Use PRs for all changes
- **TypeScript strict mode** — Always use explicit types
- **Component naming** — PascalCase (e.g., `ApplicationCard.tsx`)
- **Hooks** — Prefix with `use` (e.g., `useApplications.ts`)

---

## Environment Variables

**Client** (`.env.local`):
```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=      # Supabase publishable/anon key (safe in the browser)
VITE_API_URL=http://localhost:8000
```

**Server** (`.env`):
```env
PORT=8000
CORS_ORIGIN=http://localhost:3000
CLIENT_APP_URL=http://localhost:3000
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=    # anon key — validates user JWTs
SUPABASE_SECRET_KEY=         # service-role key — full DB access; server-only, never expose
GEMINI_API_KEY=

# Google Gmail + Calendar integration (optional — these features work without them)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:8000/api/google-calendar/callback
GOOGLE_GMAIL_REDIRECT_URI=http://localhost:8000/api/google-mail/callback
TOKEN_ENCRYPTION_KEY=        # 32-byte hex; encrypts the stored Google refresh token
```

> Full variable reference (including the Gemini model/pacing knobs) is in the root
> [README](README.md#environment-variables) and [`server/src/config/env.ts`](server/src/config/env.ts).

---

## Key Architecture Notes

- **Monorepo structure**: Both client and server are independent npm packages
- **Auth**: Supabase handles auth; client gets JWT token → server validates with service role key
- **Database**: PostgreSQL with Row Level Security (RLS) for data isolation by user
- **AI Integration**: All Gemini calls go through `server/src/modules/ai/` with JWT auth from client
- **Calendar**: In-app calendar in the board's left sidebar (`client/src/features/calendar/`), backed by the `calendar_events` table; items are coloured by application status, and application deadlines appear automatically.
- **Google Calendar (opt-in)**: `server/src/modules/googleCalendar/` handles OAuth (encrypted refresh token + a dedicated "InternshipTracker" calendar) and pushes application deadlines as all-day events. Minimal scopes (`calendar.app.created` + `calendar.freebusy`) mean the app cannot read personal events. All Google calls route through the backend.

---

## For Detailed Guides

- **Project overview, setup, and deployment**: the root [README](README.md).
- **Google sign-in / Gmail / Calendar setup**: [docs/google-signin-setup.md](docs/google-signin-setup.md).
- **Database schema**: the migrations in [`supabase/migrations/`](supabase/migrations/).

---

**Repository**: https://github.com/jsyccode/InternshipTracker
