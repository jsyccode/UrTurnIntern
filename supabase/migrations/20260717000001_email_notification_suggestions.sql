-- EMAIL NOTIFICATION SUGGESTIONS
-- Adds an AI-generated TLDR plus an optional "move this application" suggestion
-- to each scanned email notification. The suggestion links a notification to a
-- matching row in `applications` (matched by company/role, see
-- server/src/modules/googleMail/applicationMatcher.ts) and proposes a status
-- move the user can accept or dismiss from the Notifications page.
--
-- This table is accessed server-side only via `supabaseAdmin`, same as the
-- original 20260712000001 migration, so no new RLS policies are needed.
alter table public.email_notifications
  add column tldr text;

alter table public.email_notifications
  add column application_id uuid references public.applications(id) on delete set null;

alter table public.email_notifications
  add column suggested_status text
    check (suggested_status in ('oa', 'interview', 'offer', 'rejected'));

alter table public.email_notifications
  add column suggestion_resolution text
    check (suggestion_resolution in ('accepted', 'dismissed'));
