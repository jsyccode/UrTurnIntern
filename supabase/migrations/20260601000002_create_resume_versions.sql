-- RESUME_VERSIONS: tailored snapshots of a base resume, optionally linked to an application.
create table public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Versions are independent snapshots: deleting the base resume keeps them
  -- (base_resume_id is cleared to null), it does NOT cascade-delete the versions.
  base_resume_id uuid references public.resumes(id) on delete set null,
  application_id uuid references public.applications(id) on delete set null,
  title text not null,
  resume_json jsonb not null default '{}'::jsonb,
  target_company text,
  target_role text,
  match_score numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_resume_versions_user_id on public.resume_versions(user_id);
create index idx_resume_versions_base_resume on public.resume_versions(base_resume_id);
create index idx_resume_versions_application on public.resume_versions(application_id);

alter table public.resume_versions enable row level security;

create policy "resume_versions_select_own" on public.resume_versions
  for select to authenticated using (auth.uid() = user_id);

create policy "resume_versions_insert_own" on public.resume_versions
  for insert to authenticated with check (auth.uid() = user_id);

create policy "resume_versions_update_own" on public.resume_versions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "resume_versions_delete_own" on public.resume_versions
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_resume_versions_updated_at
  before update on public.resume_versions
  for each row execute function public.set_updated_at();
