-- UNIFY DEADLINES INTO calendar_events
-- Previously an application deadline lived in three places: the
-- `applications.deadline` column, a client-side derivation, and (for Google) the
-- `google_calendar_event_links` table. This makes `applications.deadline` the
-- single canonical source and materialises a matching `calendar_events` row
-- (event_type='deadline') so the in-app calendar reads ONE table.
--
-- The Google sync path is intentionally left alone: it still reads
-- `applications.deadline` + `google_calendar_event_links`, whose missing FK lets
-- it clean up orphaned Google events after an application is deleted (the
-- calendar_events deadline row is removed by ON DELETE CASCADE).

-- At most one deadline event per application. Partial so it doesn't constrain
-- manual/interview events (which may share a null application_id).
create unique index uq_calendar_events_one_deadline_per_app
  on public.calendar_events (application_id)
  where event_type = 'deadline';

-- Keep the deadline event in sync with the application. Runs as the row owner
-- (security definer) so it can write the calendar_events row under RLS, mirroring
-- the existing handle_new_user / log_application_status_change triggers.
create or replace function public.sync_application_deadline_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.deadline is null then
    -- Deadline cleared: drop any materialised event.
    delete from public.calendar_events
      where application_id = new.id and event_type = 'deadline';
  else
    -- Create or refresh the all-day deadline event. Status colour is derived
    -- client-side from the application, so the event's own status stays
    -- 'confirmed' and is never touched here.
    insert into public.calendar_events (
      user_id, application_id, title, description, event_type, starts_at, all_day, status
    )
    values (
      new.user_id, new.id, new.company || ' — ' || new.role, 'Application deadline',
      'deadline', new.deadline, true, 'confirmed'
    )
    on conflict (application_id) where event_type = 'deadline'
    do update set
      title = excluded.title,
      starts_at = excluded.starts_at;
  end if;
  return new;
end;
$$;

-- Fire only when a field the deadline event depends on changes. Application
-- deletion is handled by the calendar_events.application_id ON DELETE CASCADE.
create trigger on_application_deadline_changed
  after insert or update of deadline, company, role on public.applications
  for each row
  execute function public.sync_application_deadline_event();

-- Backfill: materialise events for deadlines that already exist.
insert into public.calendar_events (
  user_id, application_id, title, description, event_type, starts_at, all_day, status
)
select user_id, id, company || ' — ' || role, 'Application deadline', 'deadline', deadline, true, 'confirmed'
from public.applications
where deadline is not null
on conflict (application_id) where event_type = 'deadline' do nothing;
