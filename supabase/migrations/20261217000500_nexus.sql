-- FRC Nexus queuing and shift alerts.
-- Run after the earlier migrations. Safe to run twice.
--
-- settings gets three nullable columns, the head scout's alert settings
-- (Settings in src/lib/model.ts). Null means the default, so old rows still work:
--   nexus_alerts        null = on
--   nexus_event_key     null = the same as event_key
--   nexus_heads_up_min  null = 15 minutes before a shift's first match
--
-- Four tables only the server writes, with the secret key:
--   nexus_state         the newest Nexus status per event (webhook or polling),
--                       so a repeated or out-of-order webhook never wins
--   notifications_sent  one row per alert sent. Unique on (event, scout, match, kind):
--                       the server inserts with "on conflict do nothing returning"
--                       and only sends when a row came back, so the webhook, polling
--                       and repeats never send the same alert twice
--   push_subscriptions  Web Push endpoints, one per phone
--   slack_users         a member's Slack user id, for optional Slack DMs
-- Members can read notifications_sent. Nobody but the server can read the others:
-- push endpoints and Slack ids stay off phones.

alter table public.settings add column if not exists nexus_alerts boolean;
alter table public.settings add column if not exists nexus_event_key text;
alter table public.settings add column if not exists nexus_heads_up_min integer;

-- ---------------------------------------------------------------------------

create table if not exists public.nexus_state (
  event_key text primary key, -- Nexus's event key
  data_as_of bigint not null, -- Nexus dataAsOfTime (ms)
  status jsonb not null,      -- the raw live status
  source text not null check (source in ('poll', 'webhook')),
  webhook_at bigint,          -- when the last webhook arrived (server ms), even an old one
  updated_at bigint not null
);

create table if not exists public.notifications_sent (
  event_key text not null,    -- TBA event key
  scout_id text not null,
  match_key text not null,    -- for shift alerts, the shift's first match
  kind text not null,         -- 'shift'
  sent_at bigint not null,
  channels text[] not null default '{}', -- where it went: 'push', 'slack'
  primary key (event_key, scout_id, match_key, kind)
);
create index if not exists notifications_sent_event_time on public.notifications_sent (event_key, sent_at desc);

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  member_id text not null references public.members (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at bigint not null,
  updated_at bigint not null
);
create index if not exists push_subscriptions_member on public.push_subscriptions (member_id);

create table if not exists public.slack_users (
  member_id text primary key references public.members (id) on delete cascade,
  slack_user_id text not null,
  updated_at bigint not null
);

-- ---------------------------------------------------------------------------
-- Security: row-level security on, the app's roles get nothing, except that
-- members can read notifications_sent.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['nexus_state', 'notifications_sent', 'push_subscriptions', 'slack_users'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end;
$$;

grant select on table public.notifications_sent to authenticated;
drop policy if exists "members can read" on public.notifications_sent;
create policy "members can read" on public.notifications_sent
  for select to authenticated using ((select public.is_member()));

-- ---------------------------------------------------------------------------
-- Keep the newest status. Returns true when p_as_of is newer than what's stored
-- (and stores it). A webhook's arrival time is recorded either way.
-- ---------------------------------------------------------------------------

create or replace function public.nexus_accept(p_event_key text, p_as_of bigint, p_status jsonb, p_source text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  accepted boolean;
begin
  insert into public.nexus_state as s (event_key, data_as_of, status, source, webhook_at, updated_at)
  values (
    p_event_key,
    p_as_of,
    p_status,
    p_source,
    case when p_source = 'webhook' then now_ms end,
    now_ms
  )
  on conflict (event_key) do update
    set data_as_of = excluded.data_as_of,
        status = excluded.status,
        source = excluded.source,
        webhook_at = coalesce(excluded.webhook_at, s.webhook_at),
        updated_at = excluded.updated_at
    where excluded.data_as_of > s.data_as_of
  returning true into accepted;

  if accepted is null and p_source = 'webhook' then
    update public.nexus_state set webhook_at = now_ms where event_key = p_event_key;
  end if;

  return coalesce(accepted, false);
end;
$$;

revoke execute on function public.nexus_accept(text, bigint, jsonb, text) from public, anon, authenticated;
grant execute on function public.nexus_accept(text, bigint, jsonb, text) to service_role;
