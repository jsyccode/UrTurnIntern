-- C2: LLM entailment verdict cache.
-- Key = sha256(reqKey | evidenceText | modelId | promptVersion).
-- No PII stored in rows — just skill-label ↔ evidence-snippet pairs.
create table if not exists public.ai_match_verdicts (
  hash        text        primary key,
  verdict     jsonb       not null,
  created_at  timestamptz not null default now()
);

alter table public.ai_match_verdicts enable row level security;

-- Authenticated users may read verdicts (shared cache — no user-specific data).
create policy "authenticated read verdicts"
  on public.ai_match_verdicts for select
  to authenticated
  using (true);

-- Authenticated users may insert verdicts (upsert pattern).
create policy "authenticated insert verdicts"
  on public.ai_match_verdicts for insert
  to authenticated
  with check (true);

-- Allow upsert (needed for onConflict="hash" from the server).
create policy "authenticated update verdicts"
  on public.ai_match_verdicts for update
  to authenticated
  using (true);
