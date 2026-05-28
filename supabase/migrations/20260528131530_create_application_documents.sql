-- =========================
-- APPLICATION_DOCUMENTS
-- Join table linking documents to applications (many-to-many).
-- One document can be attached to several applications, and one application
-- can have several documents. Populated in Sprint 3.
-- =========================

create table public.application_documents (
  id uuid primary key default gen_random_uuid(),

  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,

  created_at timestamptz not null default now(),

  -- Prevent attaching the same document to the same application twice.
  unique (application_id, document_id)
);

alter table public.application_documents enable row level security;

create policy "application_documents_select_own"
on public.application_documents
for select
to authenticated
using (auth.uid() = user_id);

create policy "application_documents_insert_own"
on public.application_documents
for insert
to authenticated
with check (auth.uid() = user_id);

create policy "application_documents_delete_own"
on public.application_documents
for delete
to authenticated
using (auth.uid() = user_id);
