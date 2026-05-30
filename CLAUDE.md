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
├── server/openaiService.js → OpenAI/AI integration logic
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
- **AI calls** must route through backend (`server/openaiService.js`), never direct client calls
- **No force-push to main** — Use PRs for all changes
- **TypeScript strict mode** — Always use explicit types
- **Component naming** — PascalCase (e.g., `ApplicationCard.tsx`)
- **Hooks** — Prefix with `use` (e.g., `useApplications.ts`)

---

## Environment Variables

**Client** (`.env.local`):
```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

**Server** (`.env`):
```env
PORT=8000
CORS_ORIGIN=http://localhost:3000
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
```

---

## Key Architecture Notes

- **Monorepo structure**: Both client and server are independent npm packages
- **Auth**: Supabase handles auth; client gets JWT token → server validates with service role key
- **Database**: PostgreSQL with Row Level Security (RLS) for data isolation by user
- **AI Integration**: All OpenAI calls go through `server/openaiService.js` with JWT auth from client

---

## For Detailed Guides

See the `docs/` folder for:
- Database schema details
- API endpoint reference
- Development workflows
- Deployment instructions
- Debugging tips

---

**Repository**: https://github.com/jsyccode/InternshipTracker
