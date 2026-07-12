-- Remove the Phase-B semantic-matching embedding caches. The semantic/embedding scorer was
-- never wired into the live request path (the LLM judge in llmMatchService.ts is the only
-- scorer), so these columns are dead. The verdict cache (ai_match_verdicts) is unaffected.
alter table public.resumes      drop column if exists term_embeddings;
alter table public.job_contexts drop column if exists skill_embeddings;
