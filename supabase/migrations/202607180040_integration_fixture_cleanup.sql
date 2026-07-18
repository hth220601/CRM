begin;

create or replace function public.purge_integration_test_tenant(
  p_organization_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  tenant_slug text;
  tenant_user_ids uuid[];
  tenant_table record;
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;

  select organization.slug
    into tenant_slug
  from public.organizations organization
  where organization.id = p_organization_id
  for update;

  if tenant_slug is null then
    return;
  end if;
  if tenant_slug !~ '^(domain|rls)-[0-9]+-[0-9a-f]{8}-[ab]$' then
    raise exception 'only integration test tenants may be purged';
  end if;

  select coalesce(array_agg(membership.user_id), '{}'::uuid[])
    into tenant_user_ids
  from public.memberships membership
  where membership.organization_id = p_organization_id;

  if exists (
    select 1
    from auth.users app_user
    where app_user.id = any(tenant_user_ids)
      and app_user.email not like '%@example.invalid'
  ) then
    raise exception 'integration tenant contains a non-test user';
  end if;

  perform set_config('session_replication_role', 'replica', true);
  for tenant_table in
    select distinct column_info.table_schema, column_info.table_name
    from information_schema.columns column_info
    join information_schema.tables table_info
      on table_info.table_schema = column_info.table_schema
     and table_info.table_name = column_info.table_name
    where column_info.table_schema = 'public'
      and column_info.column_name = 'organization_id'
      and column_info.table_name <> 'organizations'
      and table_info.table_type = 'BASE TABLE'
    order by column_info.table_name
  loop
    execute format(
      'delete from %I.%I where organization_id = $1',
      tenant_table.table_schema,
      tenant_table.table_name
    ) using p_organization_id;
  end loop;

  delete from public.organizations
  where id = p_organization_id;
  perform set_config('session_replication_role', 'origin', true);
end;
$$;

revoke all on function public.purge_integration_test_tenant(uuid)
  from public, anon, authenticated;
grant execute on function public.purge_integration_test_tenant(uuid)
  to service_role;

commit;
