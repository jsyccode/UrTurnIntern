-- Keep only resume documents and remove now-unused document categories.

delete from public.documents
where kind <> 'resume';

alter table public.documents
drop column kind;
