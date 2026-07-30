begin;

insert into public.permissions (key, name, description)
values (
  'customer.quick_action.use',
  'Dùng thao tác nhanh khách hàng',
  'Mở biểu mẫu có ngữ cảnh từ Customer Workspace'
)
on conflict (key) do update
set name = excluded.name,
    description = excluded.description;

insert into public.role_permissions (
  organization_id,
  role_id,
  permission_id,
  created_by
)
select
  role.organization_id,
  role.id,
  permission.id,
  role.created_by
from public.roles role
join public.permissions permission
  on permission.key = 'customer.quick_action.use'
where role.deleted_at is null
  and exists (
    select 1
    from public.role_permissions read_grant
    join public.permissions read_permission
      on read_permission.id = read_grant.permission_id
    where read_grant.organization_id = role.organization_id
      and read_grant.role_id = role.id
      and read_permission.key = 'customers.read'
  )
  and exists (
    select 1
    from public.role_permissions write_grant
    join public.permissions write_permission
      on write_permission.id = write_grant.permission_id
    where write_grant.organization_id = role.organization_id
      and write_grant.role_id = role.id
      and write_permission.key in (
        'contacts.write',
        'opportunities.write',
        'quotations.write',
        'activities.write',
        'customers.write',
        'files.write'
      )
  )
on conflict (organization_id, role_id, permission_id) do nothing;

create or replace function public.record_customer_quick_action(
  p_organization_id uuid,
  p_customer_id uuid,
  p_entity_type text,
  p_entity_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  valid_relation boolean := false;
begin
  if not public.has_permission(
    p_organization_id,
    'customer.quick_action.use'
  ) or not public.can_read_customer(p_organization_id, p_customer_id) then
    raise exception using errcode = '42501', message = 'permission denied';
  end if;

  valid_relation := case p_entity_type
    when 'contact' then exists (
      select 1 from public.contacts entity
      where entity.organization_id = p_organization_id
        and entity.id = p_entity_id
        and entity.customer_id = p_customer_id
        and entity.deleted_at is null
    )
    when 'opportunity' then exists (
      select 1 from public.opportunities entity
      where entity.organization_id = p_organization_id
        and entity.id = p_entity_id
        and entity.customer_id = p_customer_id
        and entity.deleted_at is null
    )
    when 'quotation' then exists (
      select 1 from public.quotations entity
      where entity.organization_id = p_organization_id
        and entity.id = p_entity_id
        and entity.customer_id = p_customer_id
        and entity.deleted_at is null
    )
    when 'activity' then exists (
      select 1 from public.activities entity
      where entity.organization_id = p_organization_id
        and entity.id = p_entity_id
        and entity.customer_id = p_customer_id
        and entity.deleted_at is null
    )
    else false
  end;

  if not valid_relation then
    raise exception using errcode = '23514', message = 'invalid customer quick action relation';
  end if;

  insert into public.audit_logs (
    organization_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    new_data,
    metadata
  )
  values (
    p_organization_id,
    auth.uid(),
    'quick_create',
    p_entity_type,
    p_entity_id,
    jsonb_build_object('customer_id', p_customer_id),
    jsonb_build_object('source', 'customer_workspace')
  );
end;
$$;

revoke all on function public.record_customer_quick_action(
  uuid, uuid, text, uuid
) from public, anon;
grant execute on function public.record_customer_quick_action(
  uuid, uuid, text, uuid
) to authenticated;

commit;
