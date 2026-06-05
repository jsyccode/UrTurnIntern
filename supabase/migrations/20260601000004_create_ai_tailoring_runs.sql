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
