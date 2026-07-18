begin;

create or replace function app_private.normalize_primary_contact()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.is_primary and new.deleted_at is null then
    perform 1
    from public.customers
    where organization_id = new.organization_id
      and id = new.customer_id
    for update;

    if not found then
      raise exception 'contact customer not found';
    end if;

    update public.contacts
    set is_primary = false,
        updated_by = coalesce(auth.uid(), new.updated_by, updated_by)
    where organization_id = new.organization_id
      and customer_id = new.customer_id
      and id <> new.id
      and is_primary
      and deleted_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists contacts_primary_contact_atomic on public.contacts;
create trigger contacts_primary_contact_atomic
  before insert or update on public.contacts
  for each row execute function app_private.normalize_primary_contact();

create or replace function app_private.capture_customer_history()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  change_reason text := nullif(
    btrim(current_setting('app.customer_change_reason', true)),
    ''
  );
  actor_id uuid := coalesce(auth.uid(), new.updated_by);
begin
  if new.status is distinct from old.status then
    insert into public.customer_status_history (
      organization_id,
      customer_id,
      from_status,
      to_status,
      changed_by,
      reason
    )
    values (
      new.organization_id,
      new.id,
      old.status,
      new.status,
      actor_id,
      change_reason
    );
  end if;

  if new.owner_membership_id is distinct from old.owner_membership_id
     or new.team_id is distinct from old.team_id then
    insert into public.customer_assignment_history (
      organization_id,
      customer_id,
      from_membership_id,
      to_membership_id,
      from_team_id,
      to_team_id,
      changed_by,
      reason
    )
    values (
      new.organization_id,
      new.id,
      old.owner_membership_id,
      new.owner_membership_id,
      old.team_id,
      new.team_id,
      actor_id,
      change_reason
    );
  end if;

  return new;
end;
$$;

drop trigger if exists customers_capture_history on public.customers;
create trigger customers_capture_history
  after update of status, owner_membership_id, team_id on public.customers
  for each row execute function app_private.capture_customer_history();

create or replace function public.create_customer_with_relations(
  p_organization_id uuid,
  p_customer jsonb,
  p_tag_ids uuid[] default '{}'::uuid[]
)
returns public.customers
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  customer_row public.customers;
  normalized_tag_ids uuid[];
begin
  select coalesce(array_agg(distinct requested.tag_id), '{}'::uuid[])
    into normalized_tag_ids
  from unnest(coalesce(p_tag_ids, '{}'::uuid[])) requested(tag_id);

  if cardinality(normalized_tag_ids) > 50 then
    raise exception 'a customer may have at most 50 tags';
  end if;
  if exists (
    select 1
    from unnest(normalized_tag_ids) requested(tag_id)
    where not exists (
      select 1
      from public.tags t
      where t.organization_id = p_organization_id
        and t.id = requested.tag_id
        and t.deleted_at is null
    )
  ) then
    raise exception 'tag not found in organization';
  end if;

  customer_row := public.create_customer(p_organization_id, p_customer);

  insert into public.customer_tags (
    organization_id,
    customer_id,
    tag_id,
    created_by
  )
  select
    p_organization_id,
    customer_row.id,
    requested.tag_id,
    auth.uid()
  from unnest(normalized_tag_ids) requested(tag_id);

  return customer_row;
end;
$$;

create or replace function public.update_customer_with_relations(
  p_organization_id uuid,
  p_customer_id uuid,
  p_customer jsonb,
  p_tag_ids uuid[] default '{}'::uuid[],
  p_reason text default null
)
returns public.customers
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  current_row public.customers;
  updated_row public.customers;
  owner_id uuid;
  target_team_id uuid;
  normalized_tag_ids uuid[];
  billing_address_id uuid;
begin
  if p_customer is null or jsonb_typeof(p_customer) <> 'object' then
    raise exception 'p_customer must be a JSON object';
  end if;
  if nullif(btrim(p_customer ->> 'name'), '') is null then
    raise exception 'customer name is required';
  end if;
  if coalesce(p_customer ->> 'status', '') not in (
    'prospect',
    'active',
    'inactive'
  ) then
    raise exception 'invalid customer status';
  end if;
  if length(coalesce(p_reason, '')) > 500 then
    raise exception 'change reason is too long';
  end if;

  select *
    into current_row
  from public.customers
  where organization_id = p_organization_id
    and id = p_customer_id
    and deleted_at is null
  for update;

  if current_row.id is null
     or not public.can_write_customer(p_organization_id, p_customer_id) then
    raise exception 'customer not found or permission denied';
  end if;

  owner_id := coalesce(
    nullif(p_customer ->> 'owner_membership_id', '')::uuid,
    current_row.owner_membership_id,
    app_private.current_membership_id(p_organization_id, auth.uid())
  );
  target_team_id := nullif(p_customer ->> 'team_id', '')::uuid;

  if not public.can_write_scoped_record(
    p_organization_id,
    'customers.write',
    owner_id,
    target_team_id
  ) then
    raise exception 'target assignment is outside the caller scope';
  end if;

  select coalesce(array_agg(distinct requested.tag_id), '{}'::uuid[])
    into normalized_tag_ids
  from unnest(coalesce(p_tag_ids, '{}'::uuid[])) requested(tag_id);

  if cardinality(normalized_tag_ids) > 50 then
    raise exception 'a customer may have at most 50 tags';
  end if;
  if exists (
    select 1
    from unnest(normalized_tag_ids) requested(tag_id)
    where not exists (
      select 1
      from public.tags t
      where t.organization_id = p_organization_id
        and t.id = requested.tag_id
        and t.deleted_at is null
    )
  ) then
    raise exception 'tag not found in organization';
  end if;

  perform set_config(
    'app.customer_change_reason',
    left(coalesce(p_reason, ''), 500),
    true
  );

  update public.customers
  set customer_type_id = nullif(p_customer ->> 'customer_type_id', '')::uuid,
      source_id = nullif(p_customer ->> 'source_id', '')::uuid,
      owner_membership_id = owner_id,
      team_id = target_team_id,
      name = btrim(p_customer ->> 'name'),
      short_name = nullif(btrim(p_customer ->> 'short_name'), ''),
      trading_name = nullif(btrim(p_customer ->> 'trading_name'), ''),
      tax_id = nullif(btrim(p_customer ->> 'tax_id'), ''),
      phone = nullif(btrim(p_customer ->> 'phone'), ''),
      email = nullif(lower(btrim(p_customer ->> 'email')), ''),
      website = nullif(btrim(p_customer ->> 'website'), ''),
      industry = nullif(btrim(p_customer ->> 'industry'), ''),
      status = p_customer ->> 'status',
      estimated_revenue = coalesce(
        nullif(p_customer ->> 'estimated_revenue', '')::numeric,
        0
      ),
      company_size = nullif(btrim(p_customer ->> 'company_size'), ''),
      notes_plain = nullif(p_customer ->> 'notes', ''),
      country_code = coalesce(
        nullif(upper(btrim(p_customer ->> 'country_code')), ''),
        'VN'
      ),
      province = nullif(btrim(p_customer ->> 'province'), ''),
      district = nullif(btrim(p_customer ->> 'district'), ''),
      ward = nullif(btrim(p_customer ->> 'ward'), ''),
      postal_code = nullif(btrim(p_customer ->> 'postal_code'), ''),
      latitude = nullif(p_customer ->> 'latitude', '')::numeric,
      longitude = nullif(p_customer ->> 'longitude', '')::numeric,
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and id = p_customer_id
  returning * into updated_row;

  if p_customer ? 'billing_address'
     and jsonb_typeof(p_customer -> 'billing_address') = 'object'
     and nullif(
       btrim(p_customer #>> '{billing_address,line1}'),
       ''
     ) is not null then
    select id
      into billing_address_id
    from public.customer_addresses
    where organization_id = p_organization_id
      and customer_id = p_customer_id
      and address_type = 'billing'
      and is_primary
      and deleted_at is null
    for update;

    if billing_address_id is null then
      insert into public.customer_addresses (
        organization_id,
        customer_id,
        address_type,
        label,
        line1,
        line2,
        ward,
        district,
        province,
        postal_code,
        country_code,
        is_primary,
        created_by,
        updated_by
      )
      values (
        p_organization_id,
        p_customer_id,
        'billing',
        'Billing address',
        btrim(p_customer #>> '{billing_address,line1}'),
        nullif(btrim(p_customer #>> '{billing_address,line2}'), ''),
        nullif(btrim(p_customer #>> '{billing_address,ward}'), ''),
        nullif(btrim(p_customer #>> '{billing_address,district}'), ''),
        nullif(btrim(p_customer #>> '{billing_address,province}'), ''),
        nullif(btrim(p_customer #>> '{billing_address,postal_code}'), ''),
        coalesce(
          nullif(
            upper(btrim(p_customer #>> '{billing_address,country_code}')),
            ''
          ),
          'VN'
        ),
        true,
        auth.uid(),
        auth.uid()
      );
    else
      update public.customer_addresses
      set line1 = btrim(p_customer #>> '{billing_address,line1}'),
          line2 = nullif(
            btrim(p_customer #>> '{billing_address,line2}'),
            ''
          ),
          ward = nullif(btrim(p_customer #>> '{billing_address,ward}'), ''),
          district = nullif(
            btrim(p_customer #>> '{billing_address,district}'),
            ''
          ),
          province = nullif(
            btrim(p_customer #>> '{billing_address,province}'),
            ''
          ),
          postal_code = nullif(
            btrim(p_customer #>> '{billing_address,postal_code}'),
            ''
          ),
          country_code = coalesce(
            nullif(
              upper(btrim(p_customer #>> '{billing_address,country_code}')),
              ''
            ),
            'VN'
          ),
          updated_by = auth.uid()
      where organization_id = p_organization_id
        and id = billing_address_id;
    end if;
  end if;

  delete from public.customer_tags
  where organization_id = p_organization_id
    and customer_id = p_customer_id
    and not (tag_id = any(normalized_tag_ids));

  insert into public.customer_tags (
    organization_id,
    customer_id,
    tag_id,
    created_by
  )
  select
    p_organization_id,
    p_customer_id,
    requested.tag_id,
    auth.uid()
  from unnest(normalized_tag_ids) requested(tag_id)
  on conflict (organization_id, customer_id, tag_id) do nothing;

  return updated_row;
end;
$$;

create or replace function public.set_contact_tags(
  p_organization_id uuid,
  p_contact_id uuid,
  p_tag_ids uuid[] default '{}'::uuid[]
)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  normalized_tag_ids uuid[];
begin
  if not public.can_write_contact(p_organization_id, p_contact_id) then
    raise exception 'contact not found or permission denied';
  end if;

  select coalesce(array_agg(distinct requested.tag_id), '{}'::uuid[])
    into normalized_tag_ids
  from unnest(coalesce(p_tag_ids, '{}'::uuid[])) requested(tag_id);

  if cardinality(normalized_tag_ids) > 50 then
    raise exception 'a contact may have at most 50 tags';
  end if;
  if exists (
    select 1
    from unnest(normalized_tag_ids) requested(tag_id)
    where not exists (
      select 1
      from public.tags t
      where t.organization_id = p_organization_id
        and t.id = requested.tag_id
        and t.deleted_at is null
    )
  ) then
    raise exception 'tag not found in organization';
  end if;

  delete from public.contact_tags
  where organization_id = p_organization_id
    and contact_id = p_contact_id
    and not (tag_id = any(normalized_tag_ids));

  insert into public.contact_tags (
    organization_id,
    contact_id,
    tag_id,
    created_by
  )
  select
    p_organization_id,
    p_contact_id,
    requested.tag_id,
    auth.uid()
  from unnest(normalized_tag_ids) requested(tag_id)
  on conflict (organization_id, contact_id, tag_id) do nothing;

  return cardinality(normalized_tag_ids);
end;
$$;

revoke all on function public.create_customer_with_relations(
  uuid,
  jsonb,
  uuid[]
) from public, anon;
grant execute on function public.create_customer_with_relations(
  uuid,
  jsonb,
  uuid[]
) to authenticated;

revoke all on function public.update_customer_with_relations(
  uuid,
  uuid,
  jsonb,
  uuid[],
  text
) from public, anon;
grant execute on function public.update_customer_with_relations(
  uuid,
  uuid,
  jsonb,
  uuid[],
  text
) to authenticated;

revoke all on function public.set_contact_tags(
  uuid,
  uuid,
  uuid[]
) from public, anon;
grant execute on function public.set_contact_tags(
  uuid,
  uuid,
  uuid[]
) to authenticated;

commit;
