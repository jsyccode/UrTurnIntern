-- GOOGLE MAIL CONNECTIONS + NOTIFICATIONS
-- One row per user who has connected Gmail. Stores the ENCRYPTED OAuth refresh
-- token plus Gmail history state for incremental scans.
--
-- This table is SERVER-ONLY: RLS is enabled with NO policies, so refresh tokens
-- never reach the browser. The backend uses the service-role client.
create table public.google_mail_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token_encrypted text not null,
  email_address text,
  history_id text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.google_mail_connections enable row level security;

create trigger set_google_mail_connections_updated_at
  before update on public.google_mail_connections
  for each row execute function public.set_updated_at();

create type public.email_notification_kind as enum (
  'acceptance',
  'interview',
  'oa',
  'rejection',
  'recruiter_reply',
  'other'
);

create table public.email_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  gmail_message_id text not null,
  gmail_thread_id text not null,
  gmail_history_id text,
  gmail_link text not null,
  sender text,
  subject text not null,
  snippet text,
  kind public.email_notification_kind not null,
  company text,
  role text,
  confidence numeric(4, 3) not null default 0,
  reason text,
  received_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, gmail_message_id)
);

alter table public.email_notifications enable row level security;

create policy "Users can read their email notifications"
  on public.email_notifications
  for select
  using (auth.uid() = user_id);

create policy "Users can update their email notifications"
  on public.email_notifications
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index email_notifications_user_received_idx
  on public.email_notifications (user_id, received_at desc nulls last, created_at desc);

create trigger set_email_notifications_updated_at
  before update on public.email_notifications
  for each row execute function public.set_updated_at();
