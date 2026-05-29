-- =========================
-- DOCUMENTS
-- User-owned files (resumes, cover letters, transcripts, certificates).
-- Sprint 2: metadata only (static UI). Sprint 3 will populate storage_path
-- (Supabase Storage bucket `documents`) and extracted_text (resume text for AI).
-- =========================

create table public.documents (
  id uuid primary key default gen_random_uuid(),

  user_id uuid not null references auth.users(id) on delete cascade,

  name text not null,

  kind text not null default 'other'
    check (kind in (
      'resume',
      'cover_letter',
      'transcript',
      'certificate',
      'other'
    )),

  file_name text not null,
  mime_type text,
  size_bytes bigint,

  -- Path to the file inside the `documents` Storage bucket (set in Sprint 3).
  storage_path text,

  -- Plain text pulled from resumes, used by AI resume tailoring (set in Sprint 3).
  extracted_text text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.documents enable row level security;

create policy "documents_select_own"
on public.documents
for select
to authenticated
using (auth.uid() = user_id);

create policy "documents_insert_own"
on public.documents
for insert
to authenticated
with check (auth.uid() = user_id);

create policy "documents_update_own"
on public.documents
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "documents_delete_own"
on public.documents
for delete
to authenticated
using (auth.uid() = user_id);

create trigger set_documents_updated_at
before update on public.documents
for each row
execute function public.set_updated_at();
