-- Pick list: who did what to a team's row, and the head scout's lock.
-- Run after 20261216000000_init.sql. Safe to run twice.
--
-- pick_entries.last_action: what updated_by did last ("moved", "picked", "dnp"...),
-- so every phone can say "Priya moved this 2 min ago". Plain text, no check, so a
-- newer app can add verbs without older databases turning its rows away.
--
-- settings.picks_lock: { eventKey, by, name, at } while a head scout has frozen the
-- pick list's order for alliance selection, else null. settings is already
-- head-scout-only to write and already in the Realtime publication, so the lock
-- reaches every phone live. The lock is a guard in the app, not a security rule:
-- any member can still write pick_entries (the drive coach crosses off picked teams).

alter table public.pick_entries add column if not exists last_action text;
alter table public.settings add column if not exists picks_lock jsonb;
