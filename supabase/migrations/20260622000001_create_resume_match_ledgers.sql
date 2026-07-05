-- Phase 3: the user "truth ledger" for a (resume × application) match.
-- Stores the human's accept/reject decisions per requirement so they survive reloads and
-- feed the AI résumé tailoring step. The ledger is a jsonb array of
--   { "reqKey": text, "verdict": "accepted"|"rejected", "snippet"?: text }.
create table public.resume_match_ledgers (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id)        on delete cascade,
  resume_id      uuid not null references public.resumes(id)    on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  ledger         jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (user_id, resume_id, application_id)
);

create index idx_resume_match_ledgers_lookup
  on public.resume_match_ledgers(user_id, resume_id, application_id);

alter table public.resume_match_ledgers enable row level security;

create policy "match_ledgers_select_own" on public.resume_match_ledgers
  for select to authenticated using (auth.uid() = user_id);

create policy "match_ledgers_insert_own" on public.resume_match_ledgers
  for insert to authenticated with check (auth.uid() = user_id);

create policy "match_ledgers_update_own" on public.resume_match_ledgers
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "match_ledgers_delete_own" on public.resume_match_ledgers
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_resume_match_ledgers_updated_at
  before update on public.resume_match_ledgers
  for each row execute function public.set_updated_at();
