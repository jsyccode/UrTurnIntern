# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

From the repo root:

```bash
npm run install:all      # install deps for root, client, and server
npm run dev              # run client (port 3000) and server (port 8000) concurrently
npm run dev:client       # Next.js only
npm run dev:server       # Express API only
```

Client-specific (run from `client/` or via `npm --prefix client`):

```bash
npm run build            # next build
npm run lint             # eslint
```

Server-specific (run from `server/` or via `npm --prefix server`):

```bash
npm run build            # tsc
npm run start            # node dist/index.js
```

## Architecture

This is a monorepo with two packages:

- **`client/`** — Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **`server/`** — Express 5, TypeScript 6, `tsx` for dev hot-reload

### Auth flow

Supabase handles auth on both sides but with different strategies:

- **Client browser requests:** `lib/supabase/client.ts` creates a browser client using the public anon key.
- **Server Components / Server Actions:** `lib/supabase/server.ts` creates a server-side client using cookies from `next/headers`.
- **Middleware:** `middleware.ts` runs on every non-static request to refresh the Supabase session cookie.
- **Express API calls:** The client passes the Supabase JWT as a `Bearer` token. `server/src/auth.ts` exports `requireUser` middleware that validates it against Supabase using the service role key (`server/src/supabase.ts`).

### Key details

- The `@/*` path alias in the client resolves to the `client/` directory root (e.g. `@/lib/supabase/client`).
- The client dev script forces webpack (`next dev --webpack`) despite Turbopack being configured in `next.config.ts`.
- The server reads `CLIENT_ORIGIN`, `PORT`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` from env. The client reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

### Version warnings

Next.js 16, Express 5, Tailwind CSS v4, and TypeScript 6 all have breaking changes from prior major versions. Before working in any of these, check `node_modules/next/dist/docs/` for Next.js specifics, and be aware that Express 5 route handlers and error signatures differ from Express 4.
