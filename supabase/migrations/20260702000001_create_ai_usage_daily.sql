-- Free-tier request governor: a shared daily counter of Gemini calls per model bucket.
-- The Gemini free quota is per-PROJECT (one API key), so this is a single GLOBAL counter keyed by
-- (model, Pacific date) — not per user. Written only by the server (service-role key). No PII.
create table if not exists public.ai_usage_daily (
  model       text        not null,
  usage_date  date        not null,
  count       integer     not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (model, usage_date)
);

alter table public.ai_usage_daily enable row level security;
-- No policies on purpose: only the server's service-role key (which bypasses RLS) reads/writes this.

-- Atomic per-call increment: upsert (model, date) and return the new count. SQL-language function
-- so the increment is a single round trip and safe under the server's serialized AI queue.
create or replace function public.increment_ai_usage(p_model text, p_date date)
returns integer
language sql
as $$
  insert into public.ai_usage_daily (model, usage_date, count, updated_at)
  values (p_model, p_date, 1, now())
  on conflict (model, usage_date)
  do update set count = public.ai_usage_daily.count + 1, updated_at = now()
  returning count;
$$;
