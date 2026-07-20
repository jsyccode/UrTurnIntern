-- DOCUMENTS: uploaded files attached to an application (resume, transcript, etc.).
-- Files live in the private 'application-documents' Storage bucket; this table
-- holds the metadata. The server (service-role) mediates all access and serves
-- files to the browser via short-lived signed URLs.
-- Drop first: an earlier draft of this migration (since deleted/consolidated) already
-- created this table on some remote environments before the ledger was repaired.
drop table if exists public.documents cascade;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  mime_type text,
  size_bytes bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_documents_user_id on public.documents(user_id);
create index idx_documents_application on public.documents(application_id);

alter table public.documents enable row level security;

create policy "documents_select_own" on public.documents
  for select to authenticated using (auth.uid() = user_id);

create policy "documents_insert_own" on public.documents
  for insert to authenticated with check (auth.uid() = user_id);

create policy "documents_update_own" on public.documents
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "documents_delete_own" on public.documents
  for delete to authenticated using (auth.uid() = user_id);

create trigger set_documents_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

-- Private bucket for the uploaded files. Idempotent so re-running the migration
-- (or applying it on an environment that already has the bucket) is safe.
insert into storage.buckets (id, name, public)
values ('application-documents', 'application-documents', false)
on conflict (id) do nothing;
