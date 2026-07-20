-- AI GATEWAY PACING
-- Cross-process signal for server/src/modules/ai/aiGateway.ts's Gemini call
-- spacing. The live Express server and the scheduled `pollMail.ts` cron
-- process each get their own in-memory pacing state (separate OS processes),
-- so this table lets the cron process see when any process last dispatched a
-- call to a given model and yield accordingly. One row per Gemini model
-- string ever configured (bounded — 2-4 rows in practice), not a growing
-- log, so no pruning/TTL is needed.
--
-- This table is SERVER-ONLY: RLS is enabled with NO policies, matching
-- google_mail_scanned_messages — it never needs to reach the browser.
create table public.ai_gateway_pacing (
  model text primary key,
  last_called_at timestamptz not null
);

alter table public.ai_gateway_pacing enable row level security;
