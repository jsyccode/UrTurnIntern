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
