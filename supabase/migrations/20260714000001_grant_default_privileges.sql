-- Fix "permission denied for table X" on the cloud project: tables created via `supabase db
-- push` don't automatically inherit the anon/authenticated/service_role grants that Supabase's
-- own project bootstrap normally sets up. RLS policies alone aren't enough -- Postgres still
-- requires the base table-level GRANT before RLS is ever evaluated. Idempotent (safe to re-run,
-- no-op locally where these grants already exist).
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant all on all routines in schema public to anon, authenticated, service_role;

-- Ensures tables created by future migrations get these grants automatically too.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on routines to anon, authenticated, service_role;
