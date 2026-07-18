begin;

drop policy if exists saved_views_owner_insert on public.saved_views;
create policy saved_views_owner_insert
  on public.saved_views for insert to authenticated
  with check (
    owner_user_id = auth.uid()
    and public.is_active_member(organization_id)
    and (
      not is_shared
      or public.has_permission(organization_id, 'reports.share')
    )
  );

drop policy if exists saved_views_owner_update on public.saved_views;
create policy saved_views_owner_update
  on public.saved_views for update to authenticated
  using (
    owner_user_id = auth.uid()
    and public.is_active_member(organization_id)
  )
  with check (
    owner_user_id = auth.uid()
    and public.is_active_member(organization_id)
    and (
      not is_shared
      or public.has_permission(organization_id, 'reports.share')
    )
  );

commit;
