-- One event roster, managed by leads. Keep existing event-scoped rows. Safe to run twice.
drop policy if exists "only leads add roster entries" on public.checkins;
drop policy if exists "only leads change roster entries" on public.checkins;
create policy "only leads add roster entries" on public.checkins
  as restrictive for insert to authenticated with check ((select public.is_lead()));
create policy "only leads change roster entries" on public.checkins
  as restrictive for update to authenticated
  using ((select public.is_lead())) with check ((select public.is_lead()));
