-- Teams the head scout marked "we already know them" for an event.
-- Run after the earlier migrations. Safe to run twice.
--
-- settings.skip_teams: { eventKey, teams: number[] } or null. Auto-fill leaves these
-- teams for last unless they play with or against 686 soon. Settings is already
-- head-scout-only for writes, so no new policies.

alter table public.settings add column if not exists skip_teams jsonb;
