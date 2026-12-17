-- Video receipts: any member can paste a YouTube link for a match that has no video yet.
--
-- The init migration lets only leads add or change match videos. At an event the person
-- who finds the stream link is often a scout, so members may now add a row as
-- themselves (set_by = their id, source 'manual'). Because sync pushes with an upsert,
-- a member's paste for a match that already has a video takes the update path, and
-- members may only update a row they set themselves, so they can retry or fix their own
-- link but never replace a TBA video or one a lead set.

drop policy if exists "members add a match video" on public.match_videos;
create policy "members add a match video" on public.match_videos
  for insert to authenticated
  with check (
    (select public.is_member())
    and set_by = (select auth.uid())::text
    and source = 'manual'
  );

drop policy if exists "members change their own match video" on public.match_videos;
create policy "members change their own match video" on public.match_videos
  for update to authenticated
  using (
    (select public.is_member())
    and set_by = (select auth.uid())::text
    and source = 'manual'
  )
  with check (
    (select public.is_member())
    and set_by = (select auth.uid())::text
    and source = 'manual'
  );
