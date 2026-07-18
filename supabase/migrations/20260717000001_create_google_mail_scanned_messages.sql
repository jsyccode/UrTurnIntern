-- GOOGLE MAIL SCANNED MESSAGES
-- Records EVERY Gmail message id a scan has ever looked at, regardless of
-- classification outcome (unlike email_notifications, which only holds the
-- ones that turned out to be internship-related). This lets a scan walk
-- Gmail's newest-first search results and stop as soon as it hits one it has
-- already processed, instead of re-fetching and re-classifying the same
-- irrelevant emails on every run.
--
-- This table is SERVER-ONLY: RLS is enabled with NO policies, matching
-- google_mail_connections — it never needs to reach the browser.
create table public.google_mail_scanned_messages (
  user_id uuid not null references auth.users(id) on delete cascade,
  gmail_message_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, gmail_message_id)
);

alter table public.google_mail_scanned_messages enable row level security;

-- Backfill from already-classified emails, so the first scan after this
-- migration doesn't immediately hit the (user_id, gmail_message_id) unique
-- constraint on email_notifications by trying to reclassify them.
insert into public.google_mail_scanned_messages (user_id, gmail_message_id, created_at)
select user_id, gmail_message_id, created_at
from public.email_notifications
on conflict (user_id, gmail_message_id) do nothing;
