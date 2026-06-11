-- CALENDAR EVENTS
-- Backs the in-app "our own calendar". Phase 1 stores events entirely in our
-- own DB (deadlines, interviews, manual events). The Google-sync columns
-- (`google_event_id`) and `needs_review` are included now so the Phase 2
-- Google Calendar integration needs no further schema change.
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),

  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid references public.applications(id) on delete cascade,

  title text not null,
  description text,

  event_type text not null default 'manual'
    check (event_type in ('deadline', 'interview', 'manual')),

  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,

  status text not null default 'confirmed'
    check (status in ('proposed', 'confirmed')),

  -- Phase 2 (Google Calendar) fields. Unused in Phase 1.
  google_event_id text,
  needs_review boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_calendar_events_user_id on public.calendar_events(user_id);
create index idx_calendar_events_starts_at on public.calendar_events(starts_at);
create index idx_calendar_events_application_id on public.calendar_events(application_id);

alter table public.calendar_events enable row level security;

create policy "calendar_events_select_own" on public.calendar_events
  for select to authenticated using (auth.uid() = user_id);

create policy "calendar_events_insert_own" on public.calendar_events
  for insert to authenticated with check (auth.uid() = user_id);

create policy "calendar_events_update_own" on public.calendar_events
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "calendar_events_delete_own" on public.calendar_events
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_calendar_events_updated_at
  before update on public.calendar_events
  for each row execute function public.set_updated_at();
