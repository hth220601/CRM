begin;

insert into public.permissions (key, name, description)
values
  (
    'customer.duplicate.view',
    'Xem khách hàng có khả năng trùng',
    'Xem và đối soát các hồ sơ khách hàng có khả năng trùng'
  ),
  (
    'customer.duplicate.override',
    'Tạo khách hàng trùng có phê duyệt',
    'Cho phép tạo khách hàng trùng MST khi có lý do và audit đầy đủ'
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
  on (
    permission.key = 'customer.duplicate.view'
    and exists (
      select 1
      from public.role_permissions existing_grant
      join public.permissions existing_permission
        on existing_permission.id = existing_grant.permission_id
      where existing_grant.organization_id = role.organization_id
        and existing_grant.role_id = role.id
        and existing_permission.key = 'customers.read'
    )
  ) or (
    permission.key = 'customer.duplicate.override'
    and role.key in ('owner', 'admin')
  )
where role.deleted_at is null
on conflict (organization_id, role_id, permission_id) do nothing;

alter table public.customers
  add column if not exists duplicate_reference_id uuid,
  add column if not exists duplicate_override_reason text,
  add column if not exists duplicate_override_by uuid
    references auth.users(id) on delete restrict,
  add column if not exists duplicate_override_at timestamptz;

alter table public.customers
  drop constraint if exists customers_duplicate_reference_fk;
alter table public.customers
  add constraint customers_duplicate_reference_fk
  foreign key (organization_id, duplicate_reference_id)
  references public.customers(organization_id, id) on delete restrict;

alter table public.customers
  drop constraint if exists customers_duplicate_override_complete_check;
alter table public.customers
  add constraint customers_duplicate_override_complete_check
  check (
    (
      duplicate_reference_id is null
      and duplicate_override_reason is null
      and duplicate_override_by is null
      and duplicate_override_at is null
    )
    or (
      duplicate_reference_id is not null
      and char_length(btrim(duplicate_override_reason)) between 3 and 500
      and duplicate_override_by is not null
      and duplicate_override_at is not null
    )
  );

drop index if exists public.customers_tax_code_active_unique;
create unique index customers_tax_code_active_unique
  on public.customers (organization_id, normalized_tax_code)
  where deleted_at is null
    and normalized_tax_code <> ''
    and duplicate_override_at is null;

create or replace function app_private.normalize_customer_tax_code()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  normalized_input text;
  tax_digits text;
  subject text := 'business';
  tax_code_required boolean := true;
  approved_override boolean := coalesce(
    current_setting('app.allow_customer_duplicate_override', true),
    ''
  ) = 'on';
begin
  if new.customer_type_id is not null then
    select customer_type.tax_code_subject
      into subject
    from public.customer_types customer_type
    where customer_type.organization_id = new.organization_id
      and customer_type.id = new.customer_type_id
      and customer_type.deleted_at is null;
    subject := coalesce(subject, 'business');
  end if;

  select
    case
      when subject = 'individual'
        then settings.require_tax_code_for_individual_customer
      else settings.require_tax_code_for_business_customer
    end
    into tax_code_required
  from public.organization_settings settings
  where settings.organization_id = new.organization_id;
  tax_code_required := coalesce(tax_code_required, subject <> 'individual');

  normalized_input := nullif(
    btrim(
      translate(
        coalesce(new.tax_id, ''),
        '‐‑‒–—−﹣－',
        '---------'
      )
    ),
    ''
  );

  if normalized_input is null then
    if tax_code_required and not approved_override then
      raise exception using
        errcode = '23514',
        message = 'Vui lòng nhập mã số thuế của khách hàng.';
    end if;
    new.tax_id := null;
    return new;
  end if;

  if normalized_input ~ '[^0-9[:space:].-]' then
    raise exception using
      errcode = '23514',
      message = 'Mã số thuế chứa ký tự không hợp lệ.';
  end if;

  tax_digits := regexp_replace(normalized_input, '[^0-9]+', '', 'g');
  if length(tax_digits) not in (10, 13) then
    raise exception using
      errcode = '23514',
      message = 'Mã số thuế phải gồm 10 chữ số hoặc 13 chữ số đối với đơn vị phụ thuộc.';
  end if;

  new.tax_id := case
    when length(tax_digits) = 13
      then left(tax_digits, 10) || '-' || right(tax_digits, 3)
    else tax_digits
  end;
  return new;
end;
$$;

create or replace function public.create_customer_with_duplicate_override(
  p_organization_id uuid,
  p_customer jsonb,
  p_tag_ids uuid[],
  p_duplicate_reference_id uuid,
  p_reason text
)
returns public.customers
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  customer_row public.customers;
  original_tax_id text;
  normalized_tax_id text;
  reference_tax_id text;
  staged_customer jsonb;
begin
  if not public.has_permission(
    p_organization_id,
    'customer.duplicate.override'
  ) then
    raise exception using errcode = '42501', message = 'permission denied';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception using errcode = '23514', message = 'duplicate override reason is required';
  end if;

  original_tax_id := nullif(btrim(p_customer ->> 'tax_id'), '');
  normalized_tax_id := regexp_replace(coalesce(original_tax_id, ''), '[^0-9]+', '', 'g');
  select customer.normalized_tax_code
    into reference_tax_id
  from public.customers customer
  where customer.organization_id = p_organization_id
    and customer.id = p_duplicate_reference_id
    and customer.deleted_at is null
  for share;

  if reference_tax_id is null
     or reference_tax_id = ''
     or reference_tax_id <> normalized_tax_id then
    raise exception using errcode = '23514', message = 'duplicate reference does not match tax code';
  end if;

  perform set_config('app.allow_customer_duplicate_override', 'on', true);
  staged_customer := p_customer || jsonb_build_object('tax_id', null);
  customer_row := public.create_customer_with_relations(
    p_organization_id,
    staged_customer,
    coalesce(p_tag_ids, '{}'::uuid[])
  );

  update public.customers
  set duplicate_reference_id = p_duplicate_reference_id,
      duplicate_override_reason = btrim(p_reason),
      duplicate_override_by = auth.uid(),
      duplicate_override_at = statement_timestamp(),
      tax_id = original_tax_id,
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and id = customer_row.id
  returning * into customer_row;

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
    'duplicate_override',
    'customer',
    customer_row.id,
    jsonb_build_object(
      'duplicate_reference_id', p_duplicate_reference_id,
      'normalized_tax_code', customer_row.normalized_tax_code
    ),
    jsonb_build_object(
      'source', 'create_customer_with_duplicate_override',
      'override_reason', btrim(p_reason)
    )
  );

  return customer_row;
end;
$$;

revoke all on function public.create_customer_with_duplicate_override(
  uuid, jsonb, uuid[], uuid, text
) from public, anon;
grant execute on function public.create_customer_with_duplicate_override(
  uuid, jsonb, uuid[], uuid, text
) to authenticated;

commit;
