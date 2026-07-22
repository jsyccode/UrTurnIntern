-- Backs the manual-scan cooldown: records when a Gmail scan (manual OR
-- scheduled) last started for a connection, so a manual "Scan Gmail" click
-- can be rejected if one just ran — whether from another manual click or
-- the scheduled poll — instead of racing it and wasting a duplicate AI
-- classification pass over the same emails.
alter table public.google_mail_connections
  add column last_scanned_at timestamptz;
