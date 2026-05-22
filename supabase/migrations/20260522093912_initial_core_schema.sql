create extension if not exists "pgcrypto";

-- =========================
-- PROFILES
-- One profile per Supabase auth user
-- =========================

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own"
on public.profiles
for select
to authenticated
using (auth.uid() = id);

create policy "profiles_update_own"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);


-- =========================
-- APPLICATIONS
-- Main internship application table
-- =========================

create table public.applications (
  id uuid primary key default gen_random_uuid(),

  user_id uuid not null references auth.users(id) on delete cascade,

  company text not null,
  role text not null,
  platform text,
  url text,

  status text not null default 'wishlist'
    check (status in (
      'wishlist',
      'applied',
      'oa',
      'interview',
      'offer',
      'rejected'
    )),

  job_description text,
  deadline timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.applications enable row level security;

create policy "applications_select_own"
on public.applications
for select
to authenticated
using (auth.uid() = user_id);

create policy "applications_insert_own"
on public.applications
for insert
to authenticated
with check (auth.uid() = user_id);

create policy "applications_update_own"
on public.applications
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "applications_delete_own"
on public.applications
for delete
to authenticated
using (auth.uid() = user_id);


-- =========================
-- ACTIVITY EVENTS
-- Timeline/feed table for app activity
-- =========================

create table public.activity_events (
  id uuid primary key default gen_random_uuid(),

  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid references public.applications(id) on delete cascade,

  kind text not null,
  payload jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now()
);

alter table public.activity_events enable row level security;

create policy "activity_events_select_own"
on public.activity_events
for select
to authenticated
using (auth.uid() = user_id);

create policy "activity_events_insert_own"
on public.activity_events
for insert
to authenticated
with check (auth.uid() = user_id);


-- =========================
-- UPDATED_AT TRIGGER
-- Automatically updates updated_at columns
-- =========================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_profiles_updated_at
before update on public.profiles
for each row
execute function public.set_updated_at();

create trigger set_applications_updated_at
before update on public.applications
for each row
execute function public.set_updated_at();


-- =========================
-- PROFILE CREATION TRIGGER
-- Creates a profile row when a user signs up
-- =========================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  );

  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();


-- =========================
-- APPLICATION STATUS CHANGE TRIGGER
-- Writes to activity_events when status changes
-- =========================

create or replace function public.log_application_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status is distinct from new.status then
    insert into public.activity_events (
      user_id,
      application_id,
      kind,
      payload
    )
    values (
      new.user_id,
      new.id,
      'status_changed',
      jsonb_build_object(
        'old_status', old.status,
        'new_status', new.status
      )
    );
  end if;

  return new;
end;
$$;

create trigger on_application_status_changed
after update of status on public.applications
for each row
execute function public.log_application_status_change();