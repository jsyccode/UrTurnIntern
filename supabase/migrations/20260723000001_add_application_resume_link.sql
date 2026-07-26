-- Links an application to "the resume submitted for it", which can come from
-- either the resume library (a live reference to public.resumes) or an
-- uploaded file (a public.documents row tagged kind = 'resume'). At most one
-- of these is treated as the active resume per application; the server keeps
-- that invariant when either side is set.

alter table public.applications
  add column resume_id uuid references public.resumes(id) on delete set null;

create index idx_applications_resume_id on public.applications(resume_id);

alter table public.documents
  add column kind text not null default 'other'
    check (kind in ('resume', 'cover_letter', 'transcript', 'other'));
