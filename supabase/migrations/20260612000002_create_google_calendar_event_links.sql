-- GOOGLE CALENDAR EVENT LINKS (Phase 2)
-- Maps an application's deadline to the Google event we created for it in the
-- user's InternshipTracker calendar, so syncs can update it on change and
-- delete it when the deadline / application goes away.
--
-- NOTE: there is intentionally NO foreign key on application_id. The link must
-- survive an application deletion so the next sync can detect the orphan and
-- delete its Google event. Server-only: RLS enabled with no policies.
create table public.google_calendar_event_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null,
  google_event_id text not null,
  synced_deadline text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, application_id)
);

alter table public.google_calendar_event_links enable row level security;
-- No policies: backend (service-role key) only.

create index idx_gcal_event_links_user_id on public.google_calendar_event_links(user_id);

create trigger set_gcal_event_links_updated_at
  before update on public.google_calendar_event_links
  for each row execute function public.set_updated_at();
