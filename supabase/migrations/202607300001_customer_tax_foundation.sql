begin;

alter table public.organization_settings
  add column if not exists require_tax_code_for_business_customer boolean
    not null default true,
  add column if not exists require_tax_code_for_individual_customer boolean
    not null default false;

alter table public.customer_types
  add column if not exists tax_code_subject text not null default 'business';

alter table public.customer_types
  drop constraint if exists customer_types_tax_code_subject_check;
alter table public.customer_types
  add constraint customer_types_tax_code_subject_check
  check (tax_code_subject in ('business', 'individual'));

insert into public.customer_types (
  organization_id,
  key,
  name,
  sort_order,
  tax_code_subject,
  created_by
)
select
  organization.id,
  'individual',
  'Cá nhân',
  120,
  'individual',
  organization.created_by
from public.organizations organization
where organization.deleted_at is null
on conflict (organization_id, key) do update
set tax_code_subject = excluded.tax_code_subject;

create or replace function app_private.seed_individual_customer_type()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.customer_types (
    organization_id,
    key,
    name,
    sort_order,
    tax_code_subject,
    created_by
  )
  values (
    new.id,
    'individual',
    'Cá nhân',
    120,
    'individual',
    new.created_by
  )
  on conflict (organization_id, key) do nothing;
  return new;
end;
$$;

drop trigger if exists organizations_seed_individual_customer_type
  on public.organizations;
create trigger organizations_seed_individual_customer_type
after insert on public.organizations
for each row execute function app_private.seed_individual_customer_type();

alter table public.customers
  add column if not exists normalized_tax_code text generated always as (
    regexp_replace(coalesce(tax_id, ''), '[^0-9]+', '', 'g')
  ) stored,
  add column if not exists primary_tax_code text generated always as (
    case
      when length(regexp_replace(coalesce(tax_id, ''), '[^0-9]+', '', 'g'))
        in (10, 13)
      then left(
        regexp_replace(coalesce(tax_id, ''), '[^0-9]+', '', 'g'),
        10
      )
      else null
    end
  ) stored,
  add column if not exists branch_tax_suffix text generated always as (
    case
      when length(regexp_replace(coalesce(tax_id, ''), '[^0-9]+', '', 'g')) = 13
      then right(
        regexp_replace(coalesce(tax_id, ''), '[^0-9]+', '', 'g'),
        3
      )
      else null
    end
  ) stored,
  add column if not exists tax_code_type text generated always as (
    case
      when coalesce(tax_id, '') = '' then null
      when length(regexp_replace(coalesce(tax_id, ''), '[^0-9]+', '', 'g')) = 10
        then 'primary'
      when length(regexp_replace(coalesce(tax_id, ''), '[^0-9]+', '', 'g')) = 13
        then 'branch'
      else 'invalid'
    end
  ) stored;

create index if not exists customers_tax_code_lookup_idx
  on public.customers (organization_id, normalized_tax_code)
  where deleted_at is null and normalized_tax_code <> '';

create index if not exists customers_primary_tax_code_idx
  on public.customers (organization_id, primary_tax_code)
  where deleted_at is null and primary_tax_code is not null;

create unique index if not exists customers_tax_code_active_unique
  on public.customers (organization_id, normalized_tax_code)
  where deleted_at is null and normalized_tax_code <> '';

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
        '--------'
      )
    ),
    ''
  );

  if normalized_input is null then
    if tax_code_required then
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

drop trigger if exists customers_normalize_tax_code on public.customers;
create trigger customers_normalize_tax_code
before insert or update of tax_id, customer_type_id, organization_id
on public.customers
for each row execute function app_private.normalize_customer_tax_code();

comment on column public.organization_settings.require_tax_code_for_business_customer
  is 'Requires a valid tax code for customer types classified as business.';
comment on column public.organization_settings.require_tax_code_for_individual_customer
  is 'Requires a valid tax code for customer types classified as individual.';
comment on column public.customer_types.tax_code_subject
  is 'Selects the organization tax-code policy applied to this customer type.';
comment on column public.customers.normalized_tax_code
  is 'Digits-only tax code used for tenant-scoped lookup and uniqueness.';

commit;
