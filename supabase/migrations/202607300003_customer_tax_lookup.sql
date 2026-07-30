begin;

alter table public.permissions
  drop constraint if exists permissions_key_check;
alter table public.permissions
  add constraint permissions_key_check
  check (
    key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'
  );

insert into public.permissions (key, name, description)
values (
  'customer.tax_lookup.use',
  'Tra cứu mã số thuế',
  'Tra cứu thông tin doanh nghiệp theo mã số thuế từ provider được cấu hình'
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
  on permission.key = 'customer.tax_lookup.use'
where role.deleted_at is null
  and (
    role.key in ('owner', 'admin')
    or exists (
      select 1
      from public.role_permissions existing_grant
      join public.permissions existing_permission
        on existing_permission.id = existing_grant.permission_id
      where existing_grant.organization_id = role.organization_id
        and existing_grant.role_id = role.id
        and existing_permission.key = 'customers.write'
    )
  )
on conflict (organization_id, role_id, permission_id) do nothing;

create or replace function app_private.grant_customer_tax_lookup_with_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1
    from public.permissions permission
    where permission.id = new.permission_id
      and permission.key = 'customers.write'
  ) then
    insert into public.role_permissions (
      organization_id,
      role_id,
      permission_id,
      created_by
    )
    select
      new.organization_id,
      new.role_id,
      permission.id,
      new.created_by
    from public.permissions permission
    where permission.key = 'customer.tax_lookup.use'
    on conflict (organization_id, role_id, permission_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists role_permissions_grant_customer_tax_lookup
  on public.role_permissions;
create trigger role_permissions_grant_customer_tax_lookup
after insert on public.role_permissions
for each row execute function app_private.grant_customer_tax_lookup_with_write();

alter table public.customers
  add column if not exists tax_lookup_provider text,
  add column if not exists tax_lookup_at timestamptz,
  add column if not exists tax_lookup_status text,
  add column if not exists tax_lookup_reference_id text,
  add column if not exists tax_lookup_fields_updated text[] not null
    default '{}'::text[];

alter table public.customers
  drop constraint if exists customers_tax_lookup_status_check;
alter table public.customers
  add constraint customers_tax_lookup_status_check
  check (
    tax_lookup_status is null
    or tax_lookup_status in ('found', 'not_found', 'unavailable')
  );

create table if not exists public.tax_lookup_cache (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  normalized_tax_code text not null
    check (normalized_tax_code ~ '^[0-9]{10}([0-9]{3})?$'),
  provider text not null,
  lookup_status text not null
    check (lookup_status in ('found', 'not_found', 'unavailable')),
  response_data jsonb
    check (response_data is null or jsonb_typeof(response_data) = 'object'),
  reference_id text,
  expires_at timestamptz not null,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, normalized_tax_code, provider)
);

create index if not exists tax_lookup_cache_expiry_idx
  on public.tax_lookup_cache (organization_id, expires_at);

alter table public.tax_lookup_cache enable row level security;

drop policy if exists tax_lookup_cache_read on public.tax_lookup_cache;
create policy tax_lookup_cache_read
  on public.tax_lookup_cache for select to authenticated
  using (
    public.has_permission(organization_id, 'customer.tax_lookup.use')
  );

drop policy if exists tax_lookup_cache_insert on public.tax_lookup_cache;
create policy tax_lookup_cache_insert
  on public.tax_lookup_cache for insert to authenticated
  with check (
    public.has_permission(organization_id, 'customer.tax_lookup.use')
    and created_by = auth.uid()
  );

drop policy if exists tax_lookup_cache_update on public.tax_lookup_cache;
create policy tax_lookup_cache_update
  on public.tax_lookup_cache for update to authenticated
  using (
    public.has_permission(organization_id, 'customer.tax_lookup.use')
  )
  with check (
    public.has_permission(organization_id, 'customer.tax_lookup.use')
  );

grant select, insert, update on public.tax_lookup_cache to authenticated;

create or replace function public.record_customer_tax_lookup(
  p_organization_id uuid,
  p_customer_id uuid,
  p_provider text,
  p_status text,
  p_reference_id text default null,
  p_fields_updated text[] default '{}'::text[]
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_permission(
    p_organization_id,
    'customer.tax_lookup.use'
  ) or not public.can_write_customer(p_organization_id, p_customer_id) then
    raise exception 'permission denied';
  end if;
  if p_status not in ('found', 'not_found', 'unavailable') then
    raise exception 'invalid tax lookup status';
  end if;
  if nullif(btrim(p_provider), '') is null
     or char_length(p_provider) > 80
     or char_length(coalesce(p_reference_id, '')) > 240
     or cardinality(coalesce(p_fields_updated, '{}'::text[])) > 40 then
    raise exception 'invalid tax lookup metadata';
  end if;

  update public.customers
  set tax_lookup_provider = btrim(p_provider),
      tax_lookup_at = statement_timestamp(),
      tax_lookup_status = p_status,
      tax_lookup_reference_id = nullif(btrim(p_reference_id), ''),
      tax_lookup_fields_updated = coalesce(p_fields_updated, '{}'::text[]),
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and id = p_customer_id
    and deleted_at is null;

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
    'tax_lookup',
    'customer',
    p_customer_id,
    jsonb_build_object(
      'tax_lookup_provider', p_provider,
      'tax_lookup_status', p_status,
      'tax_lookup_fields_updated', coalesce(p_fields_updated, '{}'::text[])
    ),
    jsonb_build_object(
      'source', 'record_customer_tax_lookup',
      'reference_id', p_reference_id
    )
  );
end;
$$;

revoke all on function public.record_customer_tax_lookup(
  uuid, uuid, text, text, text, text[]
) from public, anon;
grant execute on function public.record_customer_tax_lookup(
  uuid, uuid, text, text, text, text[]
) to authenticated;

commit;
