-- Steakout: the whole database, in one file.
-- Run it once in the Supabase SQL editor (see SETUP.md).
--
-- How sync works
-- - Each synced table mirrors one entry of SYNCED in src/lib/model.ts. Columns are the
--   model's fields in snake_case. Device times are milliseconds since 1970 (bigint).
-- - Devices make the ids, so clients upsert by id (onConflict: 'id'). Saving the same
--   row twice never makes a duplicate.
-- - Newest write wins: a trigger ignores an update whose updated_at is older than the
--   row's. An equal updated_at is the same write arriving twice, so it goes through.
-- - synced_at is server time, stamped on every insert and update. Clients pull rows with
--   synced_at > their cursor. Pull with a few seconds of overlap: now() is when the
--   writing transaction started, so a slow write can commit with a synced_at a little
--   before a row that was already pulled. Pulling a row twice is harmless.
-- - Nothing is hard-deleted. Clients set deleted_at, so deletes sync like any change.
--
-- Who can do what
-- - Everyone signs in through Supabase Auth (Slack, or anonymous plus the team code).
--   Being signed in isn't enough: you also need a row in members that isn't removed.
-- - members is written only by our server (the secret key), never by the app.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.reports (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  match_key text not null,
  team integer not null,
  station text not null check (station in ('red1', 'red2', 'red3', 'blue1', 'blue2', 'blue3')),
  scout_id text not null,
  scout_name text not null,
  device_id text not null,
  game text not null,
  started_at bigint not null,
  taps jsonb not null default '[]'::jsonb,
  fields jsonb not null default '{}'::jsonb,
  no_show boolean not null default false,
  created_at bigint not null,
  submitted_at bigint,
  synced_at timestamptz not null default now()
);

create table public.corrections (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  target_id text not null,
  kind text not null,
  value jsonb,
  note text,
  by_id text not null,
  by_name text not null,
  created_at bigint not null,
  synced_at timestamptz not null default now()
);

create table public.pit_reports (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  team integer not null,
  scout_id text not null,
  scout_name text not null,
  fields jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  synced_at timestamptz not null default now()
);

create table public.photos (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  team integer not null,
  path text,
  scout_id text not null,
  scout_name text not null,
  caption text,
  created_at bigint not null,
  synced_at timestamptz not null default now()
);

create table public.notes (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  kind text not null,
  team integer,
  match_key text,
  report_id text,
  body text not null,
  author_id text not null,
  author_name text not null,
  resolved_at bigint,
  created_at bigint not null,
  synced_at timestamptz not null default now()
);

create table public.assignments (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  match_key text not null,
  station text not null check (station in ('red1', 'red2', 'red3', 'blue1', 'blue2', 'blue3')),
  scout_id text not null,
  set_by text not null,
  synced_at timestamptz not null default now()
);

create table public.prescout_assignments (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  scout_id text not null,
  team integer,
  match_key text,
  synced_at timestamptz not null default now()
);

create table public.checkins (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  scout_id text not null,
  present boolean not null,
  synced_at timestamptz not null default now()
);

create table public.match_videos (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  match_key text not null,
  video_id text not null,
  start_seconds double precision not null,
  source text not null check (source in ('tba', 'manual', 'estimated')),
  set_by text,
  synced_at timestamptz not null default now()
);

create table public.pick_entries (
  id text primary key,
  updated_at bigint not null,
  deleted_at bigint,
  event_key text not null,
  team integer not null,
  -- Fractional index. "C" collation sorts byte by byte, the same order as the
  -- fractional-indexing library and JavaScript string comparison.
  rank text collate "C" not null,
  dnp boolean not null default false,
  picked boolean not null default false,
  updated_by text,
  synced_at timestamptz not null default now()
);

create table public.members (
  id text primary key, -- the Supabase auth user id
  updated_at bigint not null,
  deleted_at bigint,
  name text not null,
  role text not null check (role in ('scout', 'lead')),
  via text not null check (via in ('slack', 'code')),
  avatar_url text,
  removed_at bigint,
  created_at bigint not null,
  synced_at timestamptz not null default now()
);

create table public.settings (
  id text primary key, -- always 'team'
  updated_at bigint not null,
  deleted_at bigint,
  event_key text,
  event_name text,
  updated_by text,
  synced_at timestamptz not null default now()
);

-- The team code's hash. One row at most. No app can read it: RLS is on and there are
-- no policies, and the app's roles have no grants. Only the server's secret key can.
create table public.team_secrets (
  id boolean primary key default true check (id),
  team_code_hash text not null,
  team_code_salt text not null,
  updated_at bigint not null
);

-- ---------------------------------------------------------------------------
-- Indexes: pulls are "this event, changed since my cursor"
-- ---------------------------------------------------------------------------

create index reports_event_synced on public.reports (event_key, synced_at);
create index reports_event_team on public.reports (event_key, team);
create index reports_event_match on public.reports (event_key, match_key);
create index corrections_event_synced on public.corrections (event_key, synced_at);
create index corrections_target on public.corrections (target_id);
create index pit_reports_event_synced on public.pit_reports (event_key, synced_at);
create index pit_reports_event_team on public.pit_reports (event_key, team);
create index photos_event_synced on public.photos (event_key, synced_at);
create index photos_event_team on public.photos (event_key, team);
create index notes_event_synced on public.notes (event_key, synced_at);
create index notes_event_team on public.notes (event_key, team);
create index assignments_event_synced on public.assignments (event_key, synced_at);
create index assignments_event_match on public.assignments (event_key, match_key);
create index prescout_assignments_event_synced on public.prescout_assignments (event_key, synced_at);
create index checkins_event_synced on public.checkins (event_key, synced_at);
create index match_videos_event_synced on public.match_videos (event_key, synced_at);
create index pick_entries_event_synced on public.pick_entries (event_key, synced_at);
-- Every table also gets an index on synced_at alone, for pulls across all events
-- (members and settings have no event). See the loop below.

-- ---------------------------------------------------------------------------
-- Triggers: server time and newest write wins
-- ---------------------------------------------------------------------------

-- Stamps synced_at with the server's clock on every insert and update. A value sent
-- by a client is ignored.
create function public.set_synced_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.synced_at := now();
  return new;
end;
$$;

-- Skips an update that is older than the row already saved. Returning null tells
-- Postgres to leave the row alone, so an upsert of stale data quietly does nothing.
create function public.last_write_wins()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.updated_at < old.updated_at then
    return null;
  end if;
  return new;
end;
$$;

-- The same setup for every synced table: triggers, the synced_at index, row-level
-- security, and grants. The app's role (authenticated) may read, insert and update.
-- It may never delete: deletes are soft. anon (no sign-in) gets nothing.
do $$
declare
  t text;
begin
  foreach t in array array[
    'reports', 'corrections', 'pit_reports', 'photos', 'notes', 'assignments',
    'prescout_assignments', 'checkins', 'match_videos', 'pick_entries', 'members', 'settings'
  ] loop
    execute format('create trigger last_write_wins before update on public.%I for each row execute function public.last_write_wins()', t);
    execute format('create trigger set_synced_at before insert or update on public.%I for each row execute function public.set_synced_at()', t);
    execute format('create index %I on public.%I (synced_at)', t || '_synced', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end;
$$;

-- members is written only by the server, so the app can only read it.
revoke insert, update on table public.members from authenticated;

alter table public.team_secrets enable row level security;
revoke all on table public.team_secrets from anon, authenticated;
grant select, insert, update, delete on table public.team_secrets to service_role;

-- ---------------------------------------------------------------------------
-- Who is on the team
-- ---------------------------------------------------------------------------

-- True when the signed-in user is a current member. security definer lets it read
-- members without going through members' own policies (which call this function).
create function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.id = auth.uid()::text
      and m.removed_at is null
  );
$$;

-- True when the signed-in user is a current head scout.
create function public.is_lead()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.id = auth.uid()::text
      and m.removed_at is null
      and m.role = 'lead'
  );
$$;

revoke execute on function public.is_member() from public, anon;
revoke execute on function public.is_lead() from public, anon;
grant execute on function public.is_member() to authenticated, service_role;
grant execute on function public.is_lead() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row-level security
-- Policies wrap function calls in (select ...) so Postgres runs them once per query
-- instead of once per row. There are no delete policies on purpose.
-- ---------------------------------------------------------------------------

-- Reading: every current member can read every synced table. Signed-in people who
-- aren't on the team (or were removed) see nothing.
do $$
declare
  t text;
begin
  foreach t in array array[
    'reports', 'corrections', 'pit_reports', 'photos', 'notes', 'assignments',
    'prescout_assignments', 'checkins', 'match_videos', 'pick_entries', 'members', 'settings'
  ] loop
    execute format(
      'create policy "members can read" on public.%I for select to authenticated using ((select public.is_member()))',
      t
    );
  end loop;
end;
$$;

-- reports: a scout uploads their own reports. A head scout can upload anyone's,
-- because they scan other scouts' QR codes and push those reports for them.
create policy "scouts add their own reports, leads add any"
  on public.reports for insert to authenticated
  with check (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  );

create policy "scouts change their own reports, leads change any"
  on public.reports for update to authenticated
  using (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  )
  with check (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  );

-- Head-scout tables: corrections, scouting assignments, pre-scouting assignments,
-- match video times, and team settings. Only a head scout can add or change them.
create policy "leads add corrections" on public.corrections
  for insert to authenticated with check ((select public.is_lead()));
create policy "leads change corrections" on public.corrections
  for update to authenticated using ((select public.is_lead())) with check ((select public.is_lead()));

create policy "leads add assignments" on public.assignments
  for insert to authenticated with check ((select public.is_lead()));
create policy "leads change assignments" on public.assignments
  for update to authenticated using ((select public.is_lead())) with check ((select public.is_lead()));

create policy "leads add prescout assignments" on public.prescout_assignments
  for insert to authenticated with check ((select public.is_lead()));
create policy "leads change prescout assignments" on public.prescout_assignments
  for update to authenticated using ((select public.is_lead())) with check ((select public.is_lead()));

create policy "leads add match videos" on public.match_videos
  for insert to authenticated with check ((select public.is_lead()));
create policy "leads change match videos" on public.match_videos
  for update to authenticated using ((select public.is_lead())) with check ((select public.is_lead()));

create policy "leads add settings" on public.settings
  for insert to authenticated with check ((select public.is_lead()));
create policy "leads change settings" on public.settings
  for update to authenticated using ((select public.is_lead())) with check ((select public.is_lead()));

-- pit_reports and photos: a member adds and changes their own (scout_id is them).
-- A head scout can add or change anyone's.
create policy "members add their own pit reports, leads add any"
  on public.pit_reports for insert to authenticated
  with check (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  );
create policy "members change their own pit reports, leads change any"
  on public.pit_reports for update to authenticated
  using (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  )
  with check (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  );

create policy "members add their own photos, leads add any"
  on public.photos for insert to authenticated
  with check (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  );
create policy "members change their own photos, leads change any"
  on public.photos for update to authenticated
  using (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  )
  with check (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  );

-- notes: a member writes notes as themselves (author_id is them) and edits only their
-- own. A head scout can edit any note, for example to mark a reported mistake resolved.
create policy "members add their own notes, leads add any"
  on public.notes for insert to authenticated
  with check (
    (select public.is_member())
    and (author_id = (select auth.uid())::text or (select public.is_lead()))
  );
create policy "members change their own notes, leads change any"
  on public.notes for update to authenticated
  using (
    (select public.is_member())
    and (author_id = (select auth.uid())::text or (select public.is_lead()))
  )
  with check (
    (select public.is_member())
    and (author_id = (select auth.uid())::text or (select public.is_lead()))
  );

-- checkins: a scout checks themselves in or out. A head scout can check in anyone.
create policy "members check themselves in, leads check in anyone"
  on public.checkins for insert to authenticated
  with check (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  );
create policy "members change their own check-in, leads change any"
  on public.checkins for update to authenticated
  using (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  )
  with check (
    (select public.is_member())
    and (scout_id = (select auth.uid())::text or (select public.is_lead()))
  );

-- pick_entries: the pick list is shared and live. Any member can add or change a row:
-- the drive coach crosses off a picked team, a pit lead marks do-not-pick.
create policy "members add pick list rows" on public.pick_entries
  for insert to authenticated with check ((select public.is_member()));
create policy "members change pick list rows" on public.pick_entries
  for update to authenticated using ((select public.is_member())) with check ((select public.is_member()));

-- members: read-only for the app (the shared read policy above). The server adds and
-- changes members with the secret key, through the two functions below.
-- settings: covered above with the head-scout tables.

-- ---------------------------------------------------------------------------
-- Server-only member functions
-- Called by our API routes with the secret key. The app can't call them.
-- Both take the same lock, so joins and role changes happen one at a time.
-- ---------------------------------------------------------------------------

-- Adds someone to the team, or refreshes their name and picture if they're already on it.
-- The very first person to join becomes head scout, so a new team can get started.
-- A removed member stays removed: the row comes back with removed_at set and the
-- server turns them away. Their role never changes here.
create function public.join_member(p_id text, p_name text, p_via text, p_avatar_url text default null)
returns public.members
language plpgsql
set search_path = ''
as $$
declare
  now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  m public.members;
begin
  perform pg_advisory_xact_lock(686);

  select * into m from public.members where id = p_id;
  if found then
    if m.removed_at is not null then
      return m;
    end if;
    update public.members
      set name = p_name,
          avatar_url = coalesce(p_avatar_url, avatar_url),
          updated_at = greatest(now_ms, updated_at + 1)
      where id = p_id
      returning * into m;
    return m;
  end if;

  insert into public.members (id, updated_at, name, role, via, avatar_url, removed_at, created_at)
  values (
    p_id,
    now_ms,
    p_name,
    case when exists (select 1 from public.members) then 'scout' else 'lead' end,
    p_via,
    p_avatar_url,
    null,
    now_ms
  )
  returning * into m;
  return m;
end;
$$;

-- Changes someone's role, name, or removed state. Null means "leave as is".
-- The team must always keep at least one current head scout, so the last one can't
-- demote or remove themselves.
create function public.update_member(
  p_id text,
  p_role text default null,
  p_removed boolean default null,
  p_name text default null
)
returns public.members
language plpgsql
set search_path = ''
as $$
declare
  now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  m public.members;
begin
  perform pg_advisory_xact_lock(686);

  update public.members
    set role = coalesce(p_role, role),
        removed_at = case
          when p_removed is null then removed_at
          when p_removed then coalesce(removed_at, now_ms)
          else null
        end,
        name = coalesce(p_name, name),
        updated_at = greatest(now_ms, updated_at + 1)
    where id = p_id
    returning * into m;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.members where role = 'lead' and removed_at is null) then
    raise exception 'last_lead' using errcode = 'P0001';
  end if;

  return m;
end;
$$;

revoke execute on function public.join_member(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.update_member(text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.join_member(text, text, text, text) to service_role;
grant execute on function public.update_member(text, text, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- Realtime
-- These tables push changes live. Realtime only sends a change to someone whose
-- select policy lets them read the row, so non-members get nothing.
--
-- Supabase's docs say RLS itself doesn't need replica identity full; it's for getting
-- the whole old row on updates. We turn it on anyway: these tables are small, and
-- with the default setting Postgres can leave big unchanged values (taps, fields,
-- note bodies) out of the change it streams. Even so, treat a Realtime event as a
-- nudge to pull by synced_at rather than as the full row.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table
  public.pick_entries,
  public.notes,
  public.assignments,
  public.checkins,
  public.settings,
  public.match_videos,
  public.reports,
  public.corrections,
  public.members;

alter table public.pick_entries replica identity full;
alter table public.notes replica identity full;
alter table public.assignments replica identity full;
alter table public.checkins replica identity full;
alter table public.settings replica identity full;
alter table public.match_videos replica identity full;
alter table public.reports replica identity full;
alter table public.corrections replica identity full;
alter table public.members replica identity full;

-- ---------------------------------------------------------------------------
-- Storage: robot photos
-- A private bucket. Phones shrink photos to about 200 KB before uploading; the 2 MB
-- cap leaves room for a phone that can't shrink well, and stops huge uploads.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

-- Members can see every team photo.
create policy "members can view team photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select public.is_member()));

-- Members can upload photos.
create policy "members can upload team photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (select public.is_member()));

-- Members can replace a photo they uploaded themselves, so a phone can retry an
-- upload with upsert. Nobody can replace someone else's photo or delete photos.
create policy "members can replace their own photos"
  on storage.objects for update to authenticated
  using (bucket_id = 'photos' and owner_id = (select auth.uid())::text and (select public.is_member()))
  with check (bucket_id = 'photos' and owner_id = (select auth.uid())::text and (select public.is_member()));
