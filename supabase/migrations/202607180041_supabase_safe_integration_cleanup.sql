begin;

create or replace function app_private.guard_quotation_version()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if coalesce(current_setting('app.integration_cleanup', true), '') = 'on'
     and app_private.is_privileged_backend() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if old.finalized_at is not null then
      raise exception 'finalized quotation versions are immutable';
    end if;
    return old;
  end if;

  if old.finalized_at is not null then
    if current_setting('app.allow_quote_supersede', true) = 'on'
       and (to_jsonb(new) - array['lifecycle_state', 'superseded_at'])
         = (to_jsonb(old) - array['lifecycle_state', 'superseded_at'])
       and old.lifecycle_state = 'finalized'
       and new.lifecycle_state = 'superseded'
       and new.superseded_at is not null then
      return new;
    end if;
    raise exception 'finalized quotation versions are immutable';
  end if;

  if new.organization_id is distinct from old.organization_id
     or new.quotation_id is distinct from old.quotation_id
     or new.version_number is distinct from old.version_number then
    raise exception 'quotation version identity is immutable';
  end if;
  return new;
end;
$$;

create or replace function app_private.guard_order()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  payment_status_is_trusted boolean := coalesce(
    current_setting('app.allow_payment_post', true),
    ''
  ) = 'on';
  delivery_status_is_trusted boolean := coalesce(
    current_setting('app.allow_order_delivery_transition', true),
    ''
  ) = 'on';
begin
  if coalesce(current_setting('app.integration_cleanup', true), '') = 'on'
     and app_private.is_privileged_backend() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'confirmed orders cannot be deleted';
    end if;
    return old;
  end if;

  if new.payment_status is distinct from old.payment_status
     and not payment_status_is_trusted then
    raise exception 'order payment status requires the payment posting RPC';
  end if;
  if new.delivery_status is distinct from old.delivery_status
     and not delivery_status_is_trusted then
    raise exception 'order delivery status requires the delivery RPC';
  end if;

  if old.status <> 'draft'
     and not (
       coalesce(
         current_setting('app.allow_customer_merge_relink', true),
         ''
       ) = 'on'
       and (to_jsonb(new) - array[
         'customer_id', 'updated_by', 'updated_at'
       ]) = (to_jsonb(old) - array[
         'customer_id', 'updated_by', 'updated_at'
       ])
     )
     and (to_jsonb(new) - array[
       'status', 'payment_status', 'delivery_status',
       'expected_delivery_date', 'confirmed_at', 'confirmed_by',
       'cancelled_at', 'updated_by', 'updated_at'
     ]) <> (to_jsonb(old) - array[
       'status', 'payment_status', 'delivery_status',
       'expected_delivery_date', 'confirmed_at', 'confirmed_by',
       'cancelled_at', 'updated_by', 'updated_at'
     ]) then
    raise exception 'commercial fields of a confirmed order are immutable';
  end if;

  if new.status is distinct from old.status
     and not (
       (old.status = 'draft' and new.status in ('confirmed', 'cancelled'))
       or (old.status = 'confirmed' and new.status in ('processing', 'cancelled'))
       or (
         old.status = 'processing'
         and new.status in ('partially_delivered', 'delivered', 'cancelled')
       )
       or (
         old.status = 'partially_delivered'
         and new.status in ('delivered', 'cancelled')
       )
       or (old.status = 'delivered' and new.status = 'completed')
     ) then
    raise exception 'invalid order status transition';
  end if;

  if new.status is distinct from old.status
     and new.status in ('partially_delivered', 'delivered')
     and not delivery_status_is_trusted then
    raise exception 'delivery order transitions require the delivery RPC';
  end if;

  if new.status is not distinct from old.status then
    if row(new.confirmed_at, new.confirmed_by, new.cancelled_at)
       is distinct from
       row(old.confirmed_at, old.confirmed_by, old.cancelled_at) then
      raise exception 'order lifecycle timestamps are system managed';
    end if;
  else
    if new.status = 'confirmed' then
      new.confirmed_at := statement_timestamp();
      new.confirmed_by := auth.uid();
    else
      new.confirmed_at := old.confirmed_at;
      new.confirmed_by := old.confirmed_by;
    end if;

    if new.status = 'cancelled' then
      new.cancelled_at := statement_timestamp();
      new.payment_status := 'cancelled';
      new.delivery_status := 'cancelled';
    else
      new.cancelled_at := old.cancelled_at;
    end if;
  end if;
  return new;
end;
$$;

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
  table_count integer;
  pass_number integer;
  deleted_this_table bigint;
  deleted_this_pass bigint;
  remaining_rows bigint := 0;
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

  perform set_config('app.integration_cleanup', 'on', true);
  perform set_config('app.audit_disabled', 'on', true);

  update public.quotations
  set status = 'draft'
  where organization_id = p_organization_id
    and status <> 'draft';

  update public.quotations
  set current_version_id = null
  where organization_id = p_organization_id
    and current_version_id is not null;

  update public.quotation_versions
  set lifecycle_state = 'draft',
      finalized_at = null,
      finalized_by = null,
      superseded_at = null
  where organization_id = p_organization_id
    and lifecycle_state <> 'draft';

  update public.orders
  set status = 'draft',
      confirmed_at = null,
      confirmed_by = null,
      cancelled_at = null
  where organization_id = p_organization_id
    and status <> 'draft';

  select count(*)::integer
    into table_count
  from information_schema.tables table_info
  where table_info.table_schema = 'public'
    and table_info.table_type = 'BASE TABLE'
    and table_info.table_name <> 'organizations'
    and exists (
      select 1
      from information_schema.columns column_info
      where column_info.table_schema = table_info.table_schema
        and column_info.table_name = table_info.table_name
        and column_info.column_name = 'organization_id'
    );

  for pass_number in 1..(table_count + 1) loop
    deleted_this_pass := 0;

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
      begin
        execute format(
          'delete from %I.%I where organization_id = $1',
          tenant_table.table_schema,
          tenant_table.table_name
        ) using p_organization_id;
        get diagnostics deleted_this_table = row_count;
        deleted_this_pass := deleted_this_pass + deleted_this_table;
      exception
        when foreign_key_violation then
          null;
      end;
    end loop;

    exit when deleted_this_pass = 0;
  end loop;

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
  loop
    execute format(
      'select count(*) from %I.%I where organization_id = $1',
      tenant_table.table_schema,
      tenant_table.table_name
    ) into deleted_this_table using p_organization_id;
    remaining_rows := remaining_rows + deleted_this_table;
  end loop;

  if remaining_rows > 0 then
    raise exception 'integration cleanup left % tenant rows', remaining_rows;
  end if;

  delete from public.organizations
  where id = p_organization_id;

  perform set_config('app.integration_cleanup', 'off', true);
  perform set_config('app.audit_disabled', 'off', true);
end;
$$;

revoke all on function app_private.guard_quotation_version()
  from public, anon, authenticated;
revoke all on function app_private.guard_order()
  from public, anon, authenticated;
revoke all on function public.purge_integration_test_tenant(uuid)
  from public, anon, authenticated;
grant execute on function public.purge_integration_test_tenant(uuid)
  to service_role;

commit;
