-- Drops history_id / gmail_history_id, both leftover from an incremental
-- Gmail-history-API sync design that was never actually built — the real
-- scan implementation (see server/src/modules/googleMail) uses a full search
-- query plus a separate seen-message ledger (google_mail_scanned_messages)
-- instead. Neither column has ever been read back anywhere in the codebase,
-- only written.
alter table public.google_mail_connections
  drop column if exists history_id;

alter table public.email_notifications
  drop column if exists gmail_history_id;
