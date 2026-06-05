-- RESUMES: canonical/master structured resumes. Matches server ResumeRow.
create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  resume_json jsonb not null default '{}'::jsonb,
  -- Optional link to an uploaded source file. No FK: there is no documents table yet.
  source_document_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_resumes_user_id on public.resumes(user_id);
create index idx_resumes_created_at on public.resumes(created_at desc);

alter table public.resumes enable row level security;

create policy "resumes_select_own" on public.resumes
  for select to authenticated using (auth.uid() = user_id);

create policy "resumes_insert_own" on public.resumes
  for insert to authenticated with check (auth.uid() = user_id);

create policy "resumes_update_own" on public.resumes
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "resumes_delete_own" on public.resumes
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_resumes_updated_at
  before update on public.resumes
  for each row execute function public.set_updated_at();
