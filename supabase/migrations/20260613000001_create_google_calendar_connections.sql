-- GOOGLE CALENDAR CONNECTIONS (Phase 2)
-- One row per user who has connected Google Calendar. Stores the ENCRYPTED
-- OAuth refresh token and the id of the dedicated "InternshipTracker" calendar
-- the app creates in the user's Google account.
--
-- This table is SERVER-ONLY: RLS is enabled with NO policies, so the anon /
-- publishable keys cannot read it (the refresh token must never reach the
-- browser). The backend reaches it via the service-role client, which bypasses
-- RLS.
create table public.google_calendar_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token_encrypted text not null,
  calendar_id text not null,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.google_calendar_connections enable row level security;
-- Intentionally NO policies: only the service-role key (backend) may access it.

create trigger set_google_calendar_connections_updated_at
  before update on public.google_calendar_connections
  for each row execute function public.set_updated_at();
