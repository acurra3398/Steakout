-- Scouting days: who scouts matches, who scouts pits, and who is off, per event day.
-- Run after the earlier migrations (it needs 20261217000500_nexus.sql). Safe to run twice.
--
-- scouting_days       the head scout's plan, one row per person per day (ScoutingDay in
--                     src/lib/model.ts). id: `${event_key}:${day}:${member_id}`.
-- scouting_day_acks   a person's "Got it" on their plan for the day (DayAck). Same id.
--                     Its own table, so a scout acknowledging never overwrites the plan.
-- day_notices         server only: what each person was last told about each day, so
--                     "Send to everyone" only tells people whose plan changed.
--
-- Both synced tables follow the init migration's rules: newest write wins, server time
-- in synced_at, soft deletes, members read everything.

create table if not exists public.scouting_days (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  day text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  member_id text not null,
  role text not null check (role in ('match', 'pit', 'off')),
  note text,
  set_by text not null,
  synced_at timestamptz not null default now()
);

create table if not exists public.scouting_day_acks (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  day text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  member_id text not null,
  role text not null check (role in ('match', 'pit', 'off')),
  seen_at bigint not null,
  synced_at timestamptz not null default now()
);

create table if not exists public.day_notices (
  event_key text not null,
  day text not null,
  member_id text not null,
  signature text not null, -- role, note and start time as last sent
  sent_at bigint not null,
  primary key (event_key, day, member_id)
);

create index if not exists scouting_days_event_synced on public.scouting_days (event_key, synced_at);
create index if not exists scouting_day_acks_event_synced on public.scouting_day_acks (event_key, synced_at);
create index if not exists scouting_days_synced on public.scouting_days (synced_at);
create index if not exists scouting_day_acks_synced on public.scouting_day_acks (synced_at);

-- Same triggers, security and grants as every synced table.
do $$
declare
  t text;
begin
  foreach t in array array['scouting_days', 'scouting_day_acks'] loop
    execute format('drop trigger if exists last_write_wins on public.%I', t);
    execute format('create trigger last_write_wins before update on public.%I for each row execute function public.last_write_wins()', t);
    execute format('drop trigger if exists set_synced_at on public.%I', t);
    execute format('create trigger set_synced_at before insert or update on public.%I for each row execute function public.set_synced_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
    execute format('drop policy if exists "members can read" on public.%I', t);
    execute format(
      'create policy "members can read" on public.%I for select to authenticated using ((select public.is_member()))',
      t
    );
  end loop;
end;
$$;

-- The plan: head scouts only.
drop policy if exists "leads add scouting days" on public.scouting_days;
create policy "leads add scouting days" on public.scouting_days
  for insert to authenticated with check ((select public.is_lead()));
drop policy if exists "leads change scouting days" on public.scouting_days;
create policy "leads change scouting days" on public.scouting_days
  for update to authenticated using ((select public.is_lead())) with check ((select public.is_lead()));

-- "Got it": each member writes only their own.
drop policy if exists "members add their own acks" on public.scouting_day_acks;
create policy "members add their own acks" on public.scouting_day_acks
  for insert to authenticated
  with check ((select public.is_member()) and member_id = (select auth.uid())::text);
drop policy if exists "members change their own acks" on public.scouting_day_acks;
create policy "members change their own acks" on public.scouting_day_acks
  for update to authenticated
  using ((select public.is_member()) and member_id = (select auth.uid())::text)
  with check ((select public.is_member()) and member_id = (select auth.uid())::text);

-- day_notices: the server only.
alter table public.day_notices enable row level security;
revoke all on table public.day_notices from anon, authenticated;
grant select, insert, update, delete on table public.day_notices to service_role;

-- Live updates, so the head scout sees "Got it" as it happens.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'scouting_days'
  ) then
    alter publication supabase_realtime add table public.scouting_days;
  end if;
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'scouting_day_acks'
  ) then
    alter publication supabase_realtime add table public.scouting_day_acks;
  end if;
end;
$$;
alter table public.scouting_days replica identity full;
alter table public.scouting_day_acks replica identity full;

-- ---------------------------------------------------------------------------
-- Claim day notices: for each row, record the new signature and return it, but only
-- when it differs from what that person was last sent (or p_force). One statement,
-- so two taps on "Send" can't both send.
-- p_rows: [{ "event_key", "day", "member_id", "signature" }, ...]
-- ---------------------------------------------------------------------------

create or replace function public.claim_day_notices(p_rows jsonb, p_force boolean)
returns table (event_key text, day text, member_id text)
language sql
set search_path = ''
as $$
  insert into public.day_notices as n (event_key, day, member_id, signature, sent_at)
  select r.event_key, r.day, r.member_id, r.signature, (extract(epoch from clock_timestamp()) * 1000)::bigint
  from jsonb_to_recordset(p_rows) as r (event_key text, day text, member_id text, signature text)
  on conflict on constraint day_notices_pkey do update
    set signature = excluded.signature,
        sent_at = excluded.sent_at
    where p_force or n.signature is distinct from excluded.signature
  returning n.event_key, n.day, n.member_id;
$$;

revoke execute on function public.claim_day_notices(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.claim_day_notices(jsonb, boolean) to service_role;
