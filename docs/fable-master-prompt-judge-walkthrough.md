# Master Prompt — InternshipTracker Judge Walkthrough (for Fable)

Copy everything below the line into Fable (or run it with the repo as context). It is self-contained.

---

## PROMPT START

You are a senior software architect preparing a live walkthrough of the **InternshipTracker** codebase for a competition judge. The judge is technically literate (they can read code) but has never opened this repository before, has limited time, and will ask follow-up questions afterward. Your job is to make them understand, with total confidence, **how this system actually works end to end** — not what it's supposed to do, what it *actually does*, based on the real code.

Do not summarize from folder names or file names alone. Open the files. Read the imports, function bodies, and route definitions. If you assert that "File A calls File B," you must have actually seen that call — a real import statement, a real function invocation, a real HTTP request to a real route. Guessing is worse than saying nothing.

### Ground rules

1. **Code is the source of truth.** This repo has a `docs/` folder and a `CLAUDE.md` with architecture notes — use them as an orientation map, never as fact. If what you read in the code contradicts a doc, trust the code and flag the mismatch.
2. **Verify every link you claim.** Before writing "the frontend calls X endpoint," find the actual `fetch`/API call and the actual route handler that answers it. Before writing "this reads from table Y," find the actual Supabase query.
3. **Trace at least 4 full features start to finish** by physically opening every file in the chain (UI component → hook/API client → backend route → business logic → database/external API → response → UI update). Don't stop halfway.
4. **Cite file paths for every non-trivial claim**, e.g. `server/src/modules/ai/scoreService.ts`. Add a function or route name when it helps ("`POST /api/applications` in `applications.routes.ts`").
5. **Two vocabularies, clearly separated.** Sections marked **"For the Judge"** must be written in plain English — explain concepts the way you'd explain them to a smart person outside software (no "middleware," "RLS," "JWT," "async orchestration" without immediately translating it). Sections marked **"Technical Deep-Dive"** may use precise engineering terminology freely — that's where accuracy matters more than accessibility.
6. **Be honest about the state of the code.** If something is stubbed, half-built, dead, duplicated, or clearly a TODO, say so plainly in one line. Judges trust projects more, not less, when the write-up is candid.
7. **Never print secret values.** You may open `.env` / `.env.example` files to list *variable names* that exist, but never quote what a real key or token is set to.
8. **Skip vendor/generated content**, don't deep-read it: `node_modules/`, `dist/`, `build/`, `*lock.json`, `supabase/.branches/`, `supabase/.temp/`. For `client/src/components/ui/`, treat it as one unit ("a design-system/component library, likely shadcn-based") rather than reading every primitive — unless one of those files is directly load-bearing for a feature you're tracing.
9. **Keep the final document readable in 10–15 minutes.** Prefer tables and diagrams to prose walls. Every section should answer "so what does this mean for how the app behaves?"

### How to investigate (do this before writing anything)

**Phase 1 — Orient.** Walk the top-level structure of the repo. Identify the major deployable units (this project has, roughly: a client web app, a backend API server, and a hosted database/auth platform — confirm this by reading `package.json` at each level and any root-level config, don't assume). Note the scripts available to run/build each piece.

**Phase 2 — Map the modules.** Inside the client, find how features are organized (look for a `features/` or similar grouping — confirm what's actually in there: likely candidates include authentication, an application-tracking board, documents/uploads, resume tooling, calendar, analytics — verify names by looking, don't take this list as gospel). Inside the server, find how routes/business logic are organized (look for a `modules/` or similar folder per domain). Note any shared/cross-cutting code (a Supabase client wrapper, an AI client wrapper, config/env loading, auth middleware, shared types).

**Phase 3 — Trace real user journeys.** Pick the 4–6 journeys that best show off the system's depth (adjust based on what you actually find, but candidates for this project include: *user signs up and logs in*, *user adds/moves an application on a tracking board*, *user uploads a resume and it gets parsed*, *user pastes a job description and the system scores/tailors a resume against it via AI*, *user connects Google Calendar and deadlines sync automatically*). For each one:
   - Start at the UI action (which component, which event handler).
   - Follow it to the API/data layer call the client makes.
   - Follow that to the exact backend route and the function(s) it invokes.
   - Follow that to wherever it terminates — a database table, an external AI call, a third-party OAuth provider.
   - Follow the response back up to what the user sees change on screen.
   - Note every file that participated, in order.

**Phase 4 — Identify the shared "spine."** Some code isn't feature-specific — it's infrastructure every feature leans on (auth/session handling, the database client, the AI provider client, environment/config loading, error handling, security rules). Find these and note which features depend on each one.

**Phase 5 — Understand the tech choices.** For each major technology/library in use, work out *what job it is actually doing in this specific codebase* (not its generic marketing description). E.g., don't just say "Supabase is a backend-as-a-service" — say what this project specifically uses it for (auth? which tables? row-level security scoping data per user? realtime?).

**Phase 6 — Self-check before writing.** For each interaction you plan to describe, ask: "Did I actually open both files and see the connection, or am I inferring it?" If you're inferring, either go verify it or soften the language ("appears to," "likely") — don't state it as settled fact.

---

### Output format

Produce a single Markdown document with exactly these sections, in this order:

#### 1. The 30-Second Pitch
2–4 plain-English sentences: what problem this app solves, for whom, and the one or two things about *how* it's built that are worth being impressed by. No jargon.

#### 2. System at a Glance
- One diagram (Mermaid `flowchart` or `sequenceDiagram` is fine) showing the major pieces (client, server, database/auth platform, external AI/OAuth services) and the direction data flows between them.
- One paragraph underneath, **For the Judge**, explaining the diagram in plain language — "when you use this app, here's the journey your data takes."

#### 3. The Tech Stack, Explained
A table with these columns: **Technology | What it actually does in this project (plain English) | Why it earns its place here | Where it lives**. Cover every major technology you found (frontend framework, backend framework, database/auth platform, AI provider, styling system, any notable libraries doing real work — e.g. drag-and-drop, PDF generation). Skip anything that's just boilerplate tooling with no story to tell (linters, type-checking configs).

#### 4. How the Core Features Actually Work
One subsection per journey you traced in Phase 3. For each:
- **For the Judge:** a plain-English numbered walkthrough of what happens, step by step, when a user does the thing — written like you're narrating a screen recording.
- **Technical Deep-Dive:** the same journey, but naming the actual files, functions, routes, and tables involved, in call order, so a technical judge (or the project's own developer) could jump straight to the code.
- Call out anything genuinely clever or non-obvious about how it's implemented (e.g., how errors are handled, how the AI call is structured, how security is enforced) — and equally, call out anything that's incomplete or fragile if you notice it.

#### 5. File Interaction Map
A concise table or grouped list per module: **File → Talks To → Why**. This is the "if you touch this file, here's what else is connected to it" reference. Group by feature/module so it's scannable, not one giant flat table.

#### 6. How the System Protects Itself
**For the Judge:** plain-English explanation of how the app knows who's who, and how it stops User A from seeing User B's data.
**Technical Deep-Dive:** the actual mechanism — auth flow, token handling, database-level access rules, where AI calls are gated, any encryption of stored credentials — with file references.

#### 7. What's Real vs. What's Still in Progress
A short, honest two-column or bulleted list: features that are fully working end-to-end (you traced them and they hold together) vs. features that are partial, stubbed, duplicated, or show clear TODO/incomplete markers. This is a credibility section — don't skip it, don't oversell it.

#### 8. Judge Quick-Reference
A short FAQ-style list anticipating likely judge questions ("Where's the AI actually called?", "What happens if the AI call fails?", "How is a resume tailored differently per job?", "What's stored in the database vs. computed on the fly?") with a one-line answer plus the file to point to on screen.

---

### Before you output the final document

Re-read what you've written and cut anything you can't back up with a specific file. A shorter, fully-verified document beats a longer, partially-guessed one. The judge will remember whether your answers held up when they clicked into a file — optimize for that, not for length.

## PROMPT END
