-- The user truth ledger ("I have this / I don't") is session-only by design: it overrides a
-- verdict while the user works, but the résumé itself still needs the evidence, so decisions must
-- NOT survive a page reload. Server-side persistence was removed; drop its (empty) table.
drop table if exists public.resume_match_ledgers;
