begin;

create or replace function app_private.is_organization_owner(
  p_organization_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.memberships membership
    join public.roles role
      on role.organization_id = membership.organization_id
     and role.id = membership.role_id
     and role.key = 'owner'
     and role.deleted_at is null
    join public.organizations organization
      on organization.id = membership.organization_id
     and organization.status in ('trial', 'active', 'past_due')
     and organization.deleted_at is null
    where membership.organization_id = p_organization_id
      and membership.user_id = p_user_id
      and membership.status = 'active'
  );
$$;

create or replace function app_private.guard_membership_privilege_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  old_role_key text;
  new_role_key text;
  remaining_active_owners integer;
  organization_creator uuid;
begin
  if app_private.is_privileged_backend() then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.organization_id is distinct from old.organization_id
       or new.user_id is distinct from old.user_id
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at
       or new.created_by is distinct from old.created_by then
      raise exception 'membership identity fields are immutable';
    end if;

    select role.key
    into old_role_key
    from public.roles role
    where role.organization_id = old.organization_id
      and role.id = old.role_id
      and role.deleted_at is null;
  end if;

  select role.key
  into new_role_key
  from public.roles role
  where role.organization_id = new.organization_id
    and role.id = new.role_id
    and role.deleted_at is null;

  if new_role_key is null then
    raise exception 'membership role is invalid for this organization';
  end if;

  if new_role_key = 'owner'
     and (new.status <> 'active' or new.data_scope <> 'all') then
    raise exception 'owner memberships must remain active with all data scope';
  end if;

  if tg_op = 'INSERT' and new_role_key = 'owner' then
    perform 1
    from public.organizations organization
    where organization.id = new.organization_id
    for update;

    if exists (
      select 1
      from public.memberships membership
      where membership.organization_id = new.organization_id
    ) then
      if not app_private.is_organization_owner(new.organization_id) then
        raise exception 'only an organization owner can assign owner access';
      end if;
    else
      select organization.created_by
      into organization_creator
      from public.organizations organization
      where organization.id = new.organization_id;
      if organization_creator is distinct from auth.uid()
         or new.user_id is distinct from auth.uid() then
        raise exception 'initial owner must be the organization creator';
      end if;
    end if;
  end if;

  if tg_op = 'UPDATE'
     and (
       old_role_key = 'owner'
       or new_role_key = 'owner'
     )
     and not app_private.is_organization_owner(new.organization_id) then
    raise exception 'only an organization owner can change owner access';
  end if;

  if tg_op = 'UPDATE'
     and old.user_id = auth.uid()
     and new.status <> 'active' then
    raise exception 'a member cannot suspend their current session';
  end if;

  if tg_op = 'UPDATE'
     and old_role_key = 'owner'
     and (
       new_role_key <> 'owner'
       or new.status <> 'active'
     ) then
    perform 1
    from public.organizations organization
    where organization.id = new.organization_id
    for update;

    select count(*)::integer
    into remaining_active_owners
    from public.memberships membership
    join public.roles role
      on role.organization_id = membership.organization_id
     and role.id = membership.role_id
     and role.key = 'owner'
     and role.deleted_at is null
    where membership.organization_id = old.organization_id
      and membership.status = 'active'
      and membership.id <> old.id;

    if remaining_active_owners < 1 then
      raise exception 'organization must retain at least one active owner';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists memberships_privilege_guard on public.memberships;
create trigger memberships_privilege_guard
before insert or update on public.memberships
for each row execute function app_private.guard_membership_privilege_change();

create or replace function app_private.guard_billing_permission_assignment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  permission_key text;
  organization_creator uuid;
begin
  if app_private.is_privileged_backend() then
    return new;
  end if;

  select permission.key
  into permission_key
  from public.permissions permission
  where permission.id = new.permission_id;

  if permission_key = 'billing.manage'
     and not app_private.is_organization_owner(new.organization_id) then
    select organization.created_by
    into organization_creator
    from public.organizations organization
    where organization.id = new.organization_id;

    if organization_creator is distinct from auth.uid()
       or exists (
         select 1
         from public.memberships membership
         where membership.organization_id = new.organization_id
       ) then
      raise exception 'only an organization owner can grant billing management';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists role_permissions_billing_guard
  on public.role_permissions;
create trigger role_permissions_billing_guard
before insert or update on public.role_permissions
for each row
execute function app_private.guard_billing_permission_assignment();

create or replace function public.update_membership_access(
  p_organization_id uuid,
  p_membership_id uuid,
  p_role_id uuid,
  p_data_scope text,
  p_status text
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  target_membership public.memberships;
begin
  if not public.has_permission(p_organization_id, 'members.manage') then
    raise exception 'permission denied';
  end if;
  if p_data_scope not in ('own', 'team', 'all')
     or p_status not in ('active', 'suspended') then
    raise exception 'membership access values are invalid';
  end if;
  if not exists (
    select 1
    from public.roles role
    where role.organization_id = p_organization_id
      and role.id = p_role_id
      and role.deleted_at is null
  ) then
    raise exception 'role not found';
  end if;

  select *
  into target_membership
  from public.memberships membership
  where membership.organization_id = p_organization_id
    and membership.id = p_membership_id
  for update;

  if target_membership.id is null then
    raise exception 'membership not found';
  end if;

  update public.memberships
  set role_id = p_role_id,
      data_scope = p_data_scope,
      status = p_status,
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and id = p_membership_id;
end;
$$;

revoke insert, update, delete on table public.memberships
  from authenticated;

revoke all on function app_private.is_organization_owner(uuid, uuid)
  from public, anon, authenticated;
revoke all on function app_private.guard_membership_privilege_change()
  from public, anon, authenticated;
revoke all on function app_private.guard_billing_permission_assignment()
  from public, anon, authenticated;

revoke all on function public.update_membership_access(
  uuid, uuid, uuid, text, text
) from public, anon;
grant execute on function public.update_membership_access(
  uuid, uuid, uuid, text, text
) to authenticated;

commit;
