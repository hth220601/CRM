begin;

create or replace function public.create_customer(
  p_organization_id uuid,
  p_customer jsonb
)
returns public.customers
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  customer_row public.customers;
  owner_id uuid;
  target_team_id uuid;
  customer_code text;
begin
  if p_customer is null or jsonb_typeof(p_customer) <> 'object' then
    raise exception 'p_customer must be a JSON object';
  end if;
  if nullif(btrim(p_customer ->> 'name'), '') is null then
    raise exception 'customer name is required';
  end if;

  owner_id := coalesce(
    nullif(p_customer ->> 'owner_membership_id', '')::uuid,
    app_private.current_membership_id(p_organization_id, auth.uid())
  );
  target_team_id := nullif(p_customer ->> 'team_id', '')::uuid;

  if not public.can_write_scoped_record(
    p_organization_id,
    'customers.write',
    owner_id,
    target_team_id
  ) then
    raise exception 'permission denied';
  end if;

  customer_code := coalesce(
    nullif(btrim(p_customer ->> 'code'), ''),
    public.next_document_number(p_organization_id, 'customer')
  );

  insert into public.customers (
    organization_id,
    code,
    customer_type_id,
    source_id,
    owner_membership_id,
    team_id,
    name,
    short_name,
    trading_name,
    tax_id,
    phone,
    email,
    website,
    industry,
    status,
    estimated_revenue,
    company_size,
    notes_plain,
    country_code,
    province,
    district,
    ward,
    postal_code,
    latitude,
    longitude,
    created_by
  )
  values (
    p_organization_id,
    customer_code,
    nullif(p_customer ->> 'customer_type_id', '')::uuid,
    nullif(p_customer ->> 'source_id', '')::uuid,
    owner_id,
    target_team_id,
    btrim(p_customer ->> 'name'),
    nullif(btrim(p_customer ->> 'short_name'), ''),
    nullif(btrim(p_customer ->> 'trading_name'), ''),
    nullif(btrim(p_customer ->> 'tax_id'), ''),
    nullif(btrim(p_customer ->> 'phone'), ''),
    nullif(lower(btrim(p_customer ->> 'email')), ''),
    nullif(btrim(p_customer ->> 'website'), ''),
    nullif(btrim(p_customer ->> 'industry'), ''),
    coalesce(nullif(btrim(p_customer ->> 'status'), ''), 'prospect'),
    coalesce(nullif(p_customer ->> 'estimated_revenue', '')::numeric, 0),
    nullif(btrim(p_customer ->> 'company_size'), ''),
    nullif(p_customer ->> 'notes', ''),
    coalesce(nullif(upper(btrim(p_customer ->> 'country_code')), ''), 'VN'),
    nullif(btrim(p_customer ->> 'province'), ''),
    nullif(btrim(p_customer ->> 'district'), ''),
    nullif(btrim(p_customer ->> 'ward'), ''),
    nullif(btrim(p_customer ->> 'postal_code'), ''),
    nullif(p_customer ->> 'latitude', '')::numeric,
    nullif(p_customer ->> 'longitude', '')::numeric,
    auth.uid()
  )
  returning * into customer_row;

  if p_customer ? 'billing_address'
     and jsonb_typeof(p_customer -> 'billing_address') = 'object'
     and nullif(btrim(p_customer #>> '{billing_address,line1}'), '') is not null then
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
      created_by
    )
    values (
      p_organization_id,
      customer_row.id,
      'billing',
      'Địa chỉ hóa đơn',
      p_customer #>> '{billing_address,line1}',
      nullif(p_customer #>> '{billing_address,line2}', ''),
      nullif(p_customer #>> '{billing_address,ward}', ''),
      nullif(p_customer #>> '{billing_address,district}', ''),
      nullif(p_customer #>> '{billing_address,province}', ''),
      nullif(p_customer #>> '{billing_address,postal_code}', ''),
      coalesce(nullif(upper(p_customer #>> '{billing_address,country_code}'), ''), 'VN'),
      true,
      auth.uid()
    );
  end if;

  return customer_row;
end;
$$;

create or replace function public.merge_customers(
  p_organization_id uuid,
  p_survivor_customer_id uuid,
  p_merged_customer_id uuid,
  p_field_values jsonb,
  p_reason text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  survivor public.customers;
  merged public.customers;
  operation_id uuid := extensions.gen_random_uuid();
begin
  if p_survivor_customer_id = p_merged_customer_id then
    raise exception 'customers must be different';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'merge reason is required';
  end if;
  if p_field_values is null or jsonb_typeof(p_field_values) <> 'object' then
    raise exception 'p_field_values must be a JSON object';
  end if;

  select * into survivor
  from public.customers
  where organization_id = p_organization_id
    and id = p_survivor_customer_id
    and deleted_at is null
  for update;

  select * into merged
  from public.customers
  where organization_id = p_organization_id
    and id = p_merged_customer_id
    and deleted_at is null
  for update;

  if survivor.id is null or merged.id is null then
    raise exception 'customer not found';
  end if;
  if not public.can_write_customer(p_organization_id, survivor.id)
     or not public.can_write_customer(p_organization_id, merged.id)
     or not public.has_permission(p_organization_id, 'customers.delete') then
    raise exception 'permission denied';
  end if;

  insert into public.customer_merge_operations (
    id,
    organization_id,
    survivor_customer_id,
    merged_customer_id,
    status,
    requested_by,
    reason
  )
  values (
    operation_id,
    p_organization_id,
    survivor.id,
    merged.id,
    'planned',
    auth.uid(),
    p_reason
  );

  insert into public.customer_merge_field_decisions (
    organization_id,
    merge_operation_id,
    field_name,
    selected_source,
    selected_value
  )
  select
    p_organization_id,
    operation_id,
    entry.key,
    'custom',
    entry.value
  from jsonb_each(p_field_values) entry;

  update public.customers
  set name = coalesce(nullif(p_field_values ->> 'name', ''), survivor.name),
      short_name = coalesce(nullif(p_field_values ->> 'short_name', ''), survivor.short_name),
      trading_name = coalesce(nullif(p_field_values ->> 'trading_name', ''), survivor.trading_name),
      tax_id = coalesce(nullif(p_field_values ->> 'tax_id', ''), survivor.tax_id),
      phone = coalesce(nullif(p_field_values ->> 'phone', ''), survivor.phone),
      email = coalesce(nullif(p_field_values ->> 'email', ''), survivor.email),
      website = coalesce(nullif(p_field_values ->> 'website', ''), survivor.website),
      notes_plain = concat_ws(
        E'\n',
        nullif(survivor.notes_plain, ''),
        nullif(merged.notes_plain, '')
      ),
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and id = survivor.id;

  update public.customer_addresses a
  set is_primary = false,
      updated_by = auth.uid()
  where a.organization_id = p_organization_id
    and a.customer_id = merged.id
    and a.is_primary
    and exists (
      select 1
      from public.customer_addresses existing
      where existing.organization_id = a.organization_id
        and existing.customer_id = survivor.id
        and existing.address_type = a.address_type
        and existing.is_primary
        and existing.deleted_at is null
    );

  update public.customer_addresses
  set customer_id = survivor.id,
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and customer_id = merged.id;

  update public.contacts c
  set is_primary = false,
      updated_by = auth.uid()
  where c.organization_id = p_organization_id
    and c.customer_id = merged.id
    and c.is_primary
    and exists (
      select 1
      from public.contacts existing
      where existing.organization_id = c.organization_id
        and existing.customer_id = survivor.id
        and existing.is_primary
        and existing.deleted_at is null
    );

  update public.contacts
  set customer_id = survivor.id,
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and customer_id = merged.id;

  insert into public.customer_tags (
    organization_id, customer_id, tag_id, created_by
  )
  select organization_id, survivor.id, tag_id, auth.uid()
  from public.customer_tags
  where organization_id = p_organization_id
    and customer_id = merged.id
  on conflict (organization_id, customer_id, tag_id) do nothing;

  perform set_config('app.allow_customer_merge_relink', 'on', true);

  update public.opportunities
  set customer_id = survivor.id, updated_by = auth.uid()
  where organization_id = p_organization_id and customer_id = merged.id;
  update public.activities
  set customer_id = survivor.id, updated_by = auth.uid()
  where organization_id = p_organization_id and customer_id = merged.id;
  update public.quotations
  set customer_id = survivor.id, updated_by = auth.uid()
  where organization_id = p_organization_id and customer_id = merged.id;
  update public.orders
  set customer_id = survivor.id, updated_by = auth.uid()
  where organization_id = p_organization_id and customer_id = merged.id;
  update public.receivables
  set customer_id = survivor.id, updated_by = auth.uid()
  where organization_id = p_organization_id and customer_id = merged.id;
  update public.payments
  set customer_id = survivor.id, updated_by = auth.uid()
  where organization_id = p_organization_id
    and customer_id = merged.id;
  update public.support_cases
  set customer_id = survivor.id, updated_by = auth.uid()
  where organization_id = p_organization_id and customer_id = merged.id;
  update public.marketing_touchpoints
  set customer_id = survivor.id, updated_by = auth.uid()
  where organization_id = p_organization_id and customer_id = merged.id;

  update public.customers
  set status = 'merged',
      deleted_at = statement_timestamp(),
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and id = merged.id;

  update public.customer_merge_operations
  set status = 'completed',
      completed_at = statement_timestamp(),
      summary = jsonb_build_object(
        'survivor_customer_id', survivor.id,
        'merged_customer_id', merged.id
      )
  where id = operation_id;

  return operation_id;
end;
$$;

create or replace function public.commit_customer_import(
  p_organization_id uuid,
  p_import_id uuid
)
returns table (
  imported_rows integer,
  failed_rows integer
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  import_row public.imports;
  staged_row public.import_rows;
  created_customer public.customers;
  imported_count integer := 0;
  failed_count integer := 0;
begin
  if not public.has_permission(p_organization_id, 'customers.import') then
    raise exception 'permission denied';
  end if;

  select * into import_row
  from public.imports
  where organization_id = p_organization_id
    and id = p_import_id
    and entity_type = 'customer'
  for update;

  if import_row.id is null then
    raise exception 'customer import not found';
  end if;
  if import_row.status = 'completed' then
    return query select import_row.committed_rows, 0;
    return;
  end if;
  if import_row.status not in ('validated', 'dry_run_complete') then
    raise exception 'import must pass validation and dry run first';
  end if;

  update public.imports
  set status = 'committing',
      updated_at = statement_timestamp()
  where id = import_row.id;

  for staged_row in
    select *
    from public.import_rows r
    where r.organization_id = p_organization_id
      and r.import_id = p_import_id
      and r.status = 'valid'
    order by r.row_number
    for update
  loop
    begin
      created_customer := public.create_customer(
        p_organization_id,
        staged_row.normalized_data
      );

      update public.import_rows
      set status = 'imported',
          imported_entity_id = created_customer.id,
          errors = '[]'::jsonb
      where id = staged_row.id;

      insert into public.import_record_links (
        organization_id,
        import_id,
        import_row_id,
        entity_type,
        entity_id
      )
      values (
        p_organization_id,
        p_import_id,
        staged_row.id,
        'customer',
        created_customer.id
      );

      imported_count := imported_count + 1;
    exception
      when others then
        update public.import_rows
        set status = 'invalid',
            errors = jsonb_build_array(
              jsonb_build_object('code', sqlstate, 'message', sqlerrm)
            )
        where id = staged_row.id;
        failed_count := failed_count + 1;
    end;
  end loop;

  update public.imports
  set status = case when failed_count = 0 then 'completed' else 'failed' end,
      committed_rows = imported_count,
      invalid_rows = invalid_rows + failed_count,
      completed_at = statement_timestamp()
  where id = import_row.id;

  return query select imported_count, failed_count;
end;
$$;

create or replace function public.rollback_customer_import(
  p_organization_id uuid,
  p_import_id uuid,
  p_reason text
)
returns table (
  rolled_back_rows integer,
  blocked boolean,
  detail text
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  import_row public.imports;
  dependent_count integer;
  rollback_count integer;
begin
  if not public.has_permission(p_organization_id, 'customers.import')
     or not public.has_permission(p_organization_id, 'customers.delete') then
    raise exception 'permission denied';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'rollback reason is required';
  end if;

  select * into import_row
  from public.imports
  where organization_id = p_organization_id
    and id = p_import_id
    and entity_type = 'customer'
  for update;

  if import_row.id is null then
    raise exception 'customer import not found';
  end if;
  if import_row.status = 'rolled_back' then
    return query select 0, false, 'already rolled back';
    return;
  end if;

  select count(*)::integer into dependent_count
  from public.import_record_links l
  where l.organization_id = p_organization_id
    and l.import_id = p_import_id
    and l.entity_type = 'customer'
    and (
      l.dependency_count > 0
      or exists (
        select 1 from public.contacts c
        where c.organization_id = l.organization_id
          and c.customer_id = l.entity_id
          and c.deleted_at is null
      )
      or exists (
        select 1 from public.opportunities o
        where o.organization_id = l.organization_id
          and o.customer_id = l.entity_id
          and o.deleted_at is null
      )
      or exists (
        select 1 from public.quotations q
        where q.organization_id = l.organization_id
          and q.customer_id = l.entity_id
          and q.deleted_at is null
      )
      or exists (
        select 1 from public.orders o
        where o.organization_id = l.organization_id
          and o.customer_id = l.entity_id
          and o.deleted_at is null
      )
    );

  if dependent_count > 0 then
    update public.imports
    set status = 'rollback_blocked',
        rollback_reason = p_reason
    where id = import_row.id;
    return query
    select 0, true, dependent_count || ' imported customer(s) have dependent data';
    return;
  end if;

  update public.customers c
  set deleted_at = statement_timestamp(),
      updated_by = auth.uid()
  from public.import_record_links l
  where l.organization_id = p_organization_id
    and l.import_id = p_import_id
    and l.entity_type = 'customer'
    and c.organization_id = l.organization_id
    and c.id = l.entity_id
    and c.deleted_at is null;
  get diagnostics rollback_count = row_count;

  update public.import_rows
  set status = 'rolled_back'
  where organization_id = p_organization_id
    and import_id = p_import_id
    and status = 'imported';

  update public.imports
  set status = 'rolled_back',
      rollback_reason = p_reason,
      rolled_back_at = statement_timestamp(),
      rolled_back_by = auth.uid()
  where id = import_row.id;

  return query select rollback_count, false, 'rollback completed';
end;
$$;

create or replace function public.transition_opportunity_stage(
  p_organization_id uuid,
  p_opportunity_id uuid,
  p_stage_id uuid,
  p_reason text default null
)
returns public.opportunities
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  opportunity_row public.opportunities;
  stage_row public.pipeline_stages;
begin
  select * into opportunity_row
  from public.opportunities
  where organization_id = p_organization_id
    and id = p_opportunity_id
    and deleted_at is null
  for update;

  if opportunity_row.id is null
     or not public.can_write_opportunity(p_organization_id, p_opportunity_id) then
    raise exception 'opportunity not found or permission denied';
  end if;

  select * into stage_row
  from public.pipeline_stages
  where organization_id = p_organization_id
    and id = p_stage_id
    and pipeline_id = opportunity_row.pipeline_id
    and is_active
    and deleted_at is null;

  if stage_row.id is null then
    raise exception 'target stage is invalid for this pipeline';
  end if;
  if opportunity_row.stage_id = stage_row.id then
    return opportunity_row;
  end if;

  update public.opportunity_stage_history
  set exited_at = statement_timestamp()
  where organization_id = p_organization_id
    and opportunity_id = opportunity_row.id
    and exited_at is null;

  insert into public.opportunity_stage_history (
    organization_id,
    opportunity_id,
    from_stage_id,
    to_stage_id,
    changed_by,
    reason
  )
  values (
    p_organization_id,
    opportunity_row.id,
    opportunity_row.stage_id,
    stage_row.id,
    auth.uid(),
    p_reason
  );

  update public.opportunities
  set stage_id = stage_row.id,
      probability = stage_row.probability,
      closed_at = case
        when stage_row.stage_type in ('won', 'lost') then statement_timestamp()
        else null
      end,
      outcome_reason = case
        when stage_row.stage_type in ('won', 'lost') then p_reason
        else outcome_reason
      end,
      updated_by = auth.uid()
  where id = opportunity_row.id
  returning * into opportunity_row;

  return opportunity_row;
end;
$$;

create or replace function public.create_quotation(
  p_organization_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_contact_id uuid default null,
  p_opportunity_id uuid default null,
  p_valid_until date default null,
  p_currency_code text default 'VND',
  p_shipping_amount numeric default 0,
  p_payment_terms text default null,
  p_delivery_terms text default null,
  p_notes text default null
)
returns table (
  quotation_id uuid,
  quotation_version_id uuid,
  quotation_number text,
  grand_total numeric
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  customer_row public.customers;
  quote_id uuid := extensions.gen_random_uuid();
  version_id uuid := extensions.gen_random_uuid();
  quote_number text;
  item_record record;
  product_row public.products;
  version_row public.quotation_versions;
  current_membership_id uuid;
  cost_row public.product_costs;
  brand_name text;
  unit_name text;
  quotation_item_id uuid;
begin
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'at least one quotation item is required';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'a quotation cannot contain more than 500 items';
  end if;
  if coalesce(p_currency_code, '') !~ '^[A-Z]{3}$' then
    raise exception 'invalid currency code';
  end if;
  p_shipping_amount := coalesce(p_shipping_amount, 0);
  if p_shipping_amount < 0 then
    raise exception 'shipping amount cannot be negative';
  end if;

  select * into customer_row
  from public.customers
  where organization_id = p_organization_id
    and id = p_customer_id
    and deleted_at is null;

  if customer_row.id is null
     or not public.can_read_customer(p_organization_id, p_customer_id) then
    raise exception 'customer not found or permission denied';
  end if;

  current_membership_id := app_private.current_membership_id(
    p_organization_id,
    auth.uid()
  );
  if not public.can_write_scoped_record(
    p_organization_id,
    'quotations.write',
    current_membership_id,
    customer_row.team_id
  ) then
    raise exception 'permission denied';
  end if;

  if p_contact_id is not null and not exists (
    select 1 from public.contacts c
    where c.organization_id = p_organization_id
      and c.id = p_contact_id
      and c.customer_id = p_customer_id
      and c.deleted_at is null
  ) then
    raise exception 'contact does not belong to customer';
  end if;

  if p_opportunity_id is not null and not exists (
    select 1 from public.opportunities o
    where o.organization_id = p_organization_id
      and o.id = p_opportunity_id
      and o.customer_id = p_customer_id
      and o.deleted_at is null
  ) then
    raise exception 'opportunity does not belong to customer';
  end if;

  quote_number := public.next_document_number(p_organization_id, 'quotation');

  insert into public.quotations (
    id,
    organization_id,
    number,
    customer_id,
    contact_id,
    opportunity_id,
    owner_membership_id,
    team_id,
    status,
    created_by
  )
  values (
    quote_id,
    p_organization_id,
    quote_number,
    p_customer_id,
    p_contact_id,
    p_opportunity_id,
    current_membership_id,
    customer_row.team_id,
    'draft',
    auth.uid()
  );

  insert into public.quotation_versions (
    id,
    organization_id,
    quotation_id,
    version_number,
    lifecycle_state,
    issue_date,
    valid_until,
    currency_code,
    exchange_rate,
    seller_snapshot,
    customer_snapshot,
    contact_snapshot,
    billing_address_snapshot,
    shipping_address_snapshot,
    shipping_amount,
    payment_terms,
    delivery_terms,
    notes,
    created_by
  )
  select
    version_id,
    p_organization_id,
    quote_id,
    1,
    'draft',
    current_date,
    coalesce(p_valid_until, current_date + 30),
    p_currency_code,
    1,
    jsonb_build_object(
      'organization_id', o.id,
      'name', coalesce(s.legal_name, o.legal_name, o.name),
      'tax_id', s.tax_id,
      'address', s.address,
      'email', s.email,
      'phone', s.phone,
      'logo_path', s.logo_path
    ),
    jsonb_build_object(
      'customer_id', customer_row.id,
      'code', customer_row.code,
      'name', customer_row.name,
      'tax_id', customer_row.tax_id,
      'phone', customer_row.phone,
      'email', customer_row.email
    ),
    coalesce((
      select jsonb_build_object(
        'contact_id', c.id,
        'full_name', c.full_name,
        'job_title', c.job_title,
        'phone', c.phone,
        'email', c.email
      )
      from public.contacts c
      where c.organization_id = p_organization_id
        and c.id = p_contact_id
    ), '{}'::jsonb),
    coalesce((
      select to_jsonb(a) - array[
        'organization_id', 'created_by', 'updated_by',
        'created_at', 'updated_at', 'deleted_at'
      ]
      from public.customer_addresses a
      where a.organization_id = p_organization_id
        and a.customer_id = p_customer_id
        and a.address_type = 'billing'
        and a.is_primary
        and a.deleted_at is null
      limit 1
    ), '{}'::jsonb),
    coalesce((
      select to_jsonb(a) - array[
        'organization_id', 'created_by', 'updated_by',
        'created_at', 'updated_at', 'deleted_at'
      ]
      from public.customer_addresses a
      where a.organization_id = p_organization_id
        and a.customer_id = p_customer_id
        and a.address_type = 'shipping'
        and a.is_primary
        and a.deleted_at is null
      limit 1
    ), '{}'::jsonb),
    p_shipping_amount,
    p_payment_terms,
    p_delivery_terms,
    p_notes,
    auth.uid()
  from public.organizations o
  join public.organization_settings s on s.organization_id = o.id
  where o.id = p_organization_id;

  for item_record in
    select value as payload, ordinality
    from jsonb_array_elements(p_items) with ordinality
  loop
    select * into product_row
    from public.products
    where organization_id = p_organization_id
      and id = nullif(item_record.payload ->> 'product_id', '')::uuid
      and deleted_at is null;

    if product_row.id is null then
      raise exception 'quotation item product is invalid';
    end if;

    select b.name, u.name
      into brand_name, unit_name
    from (select 1) anchor
    left join public.brands b
      on b.organization_id = product_row.organization_id
     and b.id = product_row.brand_id
    left join public.units_of_measure u
      on u.organization_id = product_row.organization_id
     and u.id = product_row.unit_of_measure_id;

    insert into public.quotation_items (
      organization_id,
      quotation_version_id,
      product_id,
      line_number,
      sku_snapshot,
      product_name_snapshot,
      trade_name_snapshot,
      brand_snapshot,
      packaging_snapshot,
      unit_snapshot,
      description_snapshot,
      specification_snapshot,
      quantity,
      list_unit_price,
      unit_price,
      discount_type,
      discount_value,
      vat_rate,
      sort_order,
      created_by
    )
    values (
      p_organization_id,
      version_id,
      product_row.id,
      coalesce(
        nullif(item_record.payload ->> 'line_number', '')::integer,
        item_record.ordinality::integer
      ),
      product_row.sku,
      product_row.name,
      product_row.trade_name,
      brand_name,
      product_row.packaging,
      unit_name,
      product_row.description,
      product_row.specifications,
      coalesce(nullif(item_record.payload ->> 'quantity', '')::numeric, 1),
      product_row.sale_price,
      coalesce(
        nullif(item_record.payload ->> 'unit_price', '')::numeric,
        product_row.sale_price
      ),
      nullif(item_record.payload ->> 'discount_type', ''),
      coalesce(
        nullif(item_record.payload ->> 'discount_value', '')::numeric,
        0
      ),
      coalesce(
        nullif(item_record.payload ->> 'vat_rate', '')::numeric,
        product_row.vat_rate
      ),
      coalesce(
        nullif(item_record.payload ->> 'sort_order', '')::integer,
        item_record.ordinality::integer * 10
      ),
      auth.uid()
    )
    returning id into quotation_item_id;

    select * into cost_row
    from public.product_costs c
    where c.organization_id = p_organization_id
      and c.product_id = product_row.id
      and c.effective_from <= current_date
      and (c.effective_to is null or c.effective_to >= current_date)
    order by c.effective_from desc
    limit 1;

    if cost_row.id is not null then
      insert into public.quotation_item_cost_snapshots (
        organization_id,
        quotation_item_id,
        unit_cost,
        currency_code,
        exchange_rate,
        total_cost,
        margin_amount,
        margin_percentage,
        source,
        created_by
      )
      values (
        p_organization_id,
        quotation_item_id,
        cost_row.amount,
        cost_row.currency_code,
        1,
        round(
          cost_row.amount
            * coalesce(
              nullif(item_record.payload ->> 'quantity', '')::numeric,
              1
            ),
          4
        ),
        (
          select qi.net_amount
          from public.quotation_items qi
          where qi.id = quotation_item_id
        ) - round(
          cost_row.amount
            * coalesce(
              nullif(item_record.payload ->> 'quantity', '')::numeric,
              1
            ),
          4
        ),
        case
          when (
            select qi.net_amount
            from public.quotation_items qi
            where qi.id = quotation_item_id
          ) = 0 then null
          else round(
            (
              (
                select qi.net_amount
                from public.quotation_items qi
                where qi.id = quotation_item_id
              ) - round(
                cost_row.amount
                  * coalesce(
                    nullif(item_record.payload ->> 'quantity', '')::numeric,
                    1
                  ),
                4
              )
            ) / (
              select qi.net_amount
              from public.quotation_items qi
              where qi.id = quotation_item_id
            ) * 100,
            4
          )
        end,
        cost_row.source,
        auth.uid()
      );
    end if;

  end loop;

  version_row := public.finalize_quotation_version(version_id);

  return query
  select quote_id, version_id, quote_number, version_row.grand_total;
end;
$$;

create or replace function public.submit_quotation(
  p_organization_id uuid,
  p_quotation_id uuid,
  p_reason text default null
)
returns public.quotations
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  quote_row public.quotations;
  version_row public.quotation_versions;
  rule_row public.approval_rules;
  first_step integer;
begin
  select * into quote_row
  from public.quotations
  where organization_id = p_organization_id
    and id = p_quotation_id
    and deleted_at is null
  for update;

  if quote_row.id is null
     or not public.can_write_quotation(p_organization_id, p_quotation_id) then
    raise exception 'quotation not found or permission denied';
  end if;
  if quote_row.current_version_id is null then
    raise exception 'quotation has no finalized version';
  end if;

  select * into version_row
  from public.quotation_versions
  where organization_id = p_organization_id
    and id = quote_row.current_version_id
    and lifecycle_state = 'finalized';

  if version_row.id is null then
    raise exception 'current quotation version is not finalized';
  end if;

  select * into rule_row
  from public.approval_rules r
  where r.organization_id = p_organization_id
    and r.is_active
    and r.deleted_at is null
    and (r.currency_code is null or r.currency_code = version_row.currency_code)
    and (r.minimum_total is null or version_row.grand_total >= r.minimum_total)
    and (
      r.minimum_discount_percentage is null
      or exists (
        select 1 from public.quotation_items i
        where i.organization_id = version_row.organization_id
          and i.quotation_version_id = version_row.id
          and i.discount_type = 'percentage'
          and i.discount_value >= r.minimum_discount_percentage
      )
    )
    and (
      r.maximum_margin_percentage is null
      or exists (
        select 1
        from public.quotation_items i
        join public.quotation_item_cost_snapshots c
          on c.organization_id = i.organization_id
         and c.quotation_item_id = i.id
        where i.organization_id = version_row.organization_id
          and i.quotation_version_id = version_row.id
          and c.margin_percentage <= r.maximum_margin_percentage
      )
    )
  order by r.priority desc, r.created_at
  limit 1;

  if rule_row.id is not null then
    select min(s.step_number)
      into first_step
    from public.approval_rule_steps s
    where s.organization_id = p_organization_id
      and s.approval_rule_id = rule_row.id;

    if first_step is null then
      raise exception 'matched approval rule has no approval steps';
    end if;

    if not exists (
      select 1 from public.approval_requests ar
      where ar.organization_id = p_organization_id
        and ar.quotation_version_id = version_row.id
        and ar.status = 'pending'
    ) then
      insert into public.approval_requests (
        organization_id,
        quotation_id,
        quotation_version_id,
        approval_rule_id,
        current_step,
        requested_by,
        reason
      )
      values (
        p_organization_id,
        quote_row.id,
        version_row.id,
        rule_row.id,
        first_step,
        auth.uid(),
        p_reason
      );
    end if;

    perform set_config('app.allow_quote_status_change', 'on', true);

    update public.quotations
    set status = 'pending_approval',
        updated_by = auth.uid()
    where id = quote_row.id
    returning * into quote_row;
  else
    perform set_config('app.allow_quote_status_change', 'on', true);

    update public.quotations
    set status = 'approved',
        updated_by = auth.uid()
    where id = quote_row.id
    returning * into quote_row;
  end if;

  return quote_row;
end;
$$;

create or replace function public.approve_quotation(
  p_organization_id uuid,
  p_approval_request_id uuid,
  p_comment text default null
)
returns public.quotations
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  request_row public.approval_requests;
  quote_row public.quotations;
  step_row public.approval_rule_steps;
  approver_membership_id uuid;
  approval_count integer;
  next_step integer;
begin
  if not public.has_permission(p_organization_id, 'quotations.approve') then
    raise exception 'permission denied';
  end if;

  select * into request_row
  from public.approval_requests
  where organization_id = p_organization_id
    and id = p_approval_request_id
  for update;

  if request_row.id is null then
    raise exception 'approval request not found';
  end if;

  select * into quote_row
  from public.quotations
  where organization_id = p_organization_id
    and id = request_row.quotation_id
  for update;

  if request_row.status = 'approved' then
    return quote_row;
  end if;
  if request_row.status <> 'pending' then
    raise exception 'approval request is not pending';
  end if;

  approver_membership_id := app_private.current_membership_id(
    p_organization_id,
    auth.uid()
  );

  select * into step_row
  from public.approval_rule_steps s
  where s.organization_id = p_organization_id
    and s.approval_rule_id = request_row.approval_rule_id
    and s.step_number = request_row.current_step;

  if step_row.id is null then
    raise exception 'approval step configuration is missing';
  end if;

  if step_row.approver_membership_id is distinct from approver_membership_id
     and (
       step_row.approver_role_id is null
       or not exists (
         select 1 from public.memberships m
         where m.organization_id = p_organization_id
           and m.id = approver_membership_id
           and m.role_id = step_row.approver_role_id
           and m.status = 'active'
       )
     ) then
    raise exception 'caller is not an approver for this step';
  end if;

  insert into public.approval_decisions (
    organization_id,
    approval_request_id,
    step_number,
    approver_membership_id,
    decision,
    comment
  )
  values (
    p_organization_id,
    request_row.id,
    request_row.current_step,
    approver_membership_id,
    'approved',
    p_comment
  )
  on conflict (
    organization_id,
    approval_request_id,
    step_number,
    approver_membership_id
  ) do nothing;

  select count(*)::integer into approval_count
  from public.approval_decisions d
  where d.organization_id = p_organization_id
    and d.approval_request_id = request_row.id
    and d.step_number = request_row.current_step
    and d.decision = 'approved';

  if step_row.id is not null
     and approval_count < step_row.required_approvals then
    return quote_row;
  end if;

  select min(s.step_number) into next_step
  from public.approval_rule_steps s
  where s.organization_id = p_organization_id
    and s.approval_rule_id = request_row.approval_rule_id
    and s.step_number > request_row.current_step;

  if next_step is not null then
    update public.approval_requests
    set current_step = next_step
    where id = request_row.id;
    return quote_row;
  end if;

  update public.approval_requests
  set status = 'approved',
      resolved_at = statement_timestamp()
  where id = request_row.id;

  perform set_config('app.allow_quote_status_change', 'on', true);

  update public.quotations
  set status = 'approved',
      updated_by = auth.uid()
  where id = quote_row.id
  returning * into quote_row;

  return quote_row;
end;
$$;

create or replace function public.reject_quotation(
  p_organization_id uuid,
  p_approval_request_id uuid,
  p_comment text
)
returns public.quotations
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  request_row public.approval_requests;
  quote_row public.quotations;
  step_row public.approval_rule_steps;
  approver_membership_id uuid;
begin
  if not public.has_permission(p_organization_id, 'quotations.approve') then
    raise exception 'permission denied';
  end if;
  if nullif(btrim(p_comment), '') is null then
    raise exception 'rejection comment is required';
  end if;

  select * into request_row
  from public.approval_requests
  where organization_id = p_organization_id
    and id = p_approval_request_id
  for update;

  if request_row.id is null or request_row.status <> 'pending' then
    raise exception 'pending approval request not found';
  end if;

  approver_membership_id := app_private.current_membership_id(
    p_organization_id,
    auth.uid()
  );

  select * into step_row
  from public.approval_rule_steps s
  where s.organization_id = p_organization_id
    and s.approval_rule_id = request_row.approval_rule_id
    and s.step_number = request_row.current_step;

  if step_row.id is null then
    raise exception 'approval step configuration is missing';
  end if;

  if step_row.approver_membership_id is distinct from approver_membership_id
     and (
       step_row.approver_role_id is null
       or not exists (
         select 1
         from public.memberships m
         where m.organization_id = p_organization_id
           and m.id = approver_membership_id
           and m.role_id = step_row.approver_role_id
           and m.status = 'active'
       )
     ) then
    raise exception 'caller is not an approver for this step';
  end if;

  insert into public.approval_decisions (
    organization_id,
    approval_request_id,
    step_number,
    approver_membership_id,
    decision,
    comment
  )
  values (
    p_organization_id,
    request_row.id,
    request_row.current_step,
    approver_membership_id,
    'rejected',
    p_comment
  );

  update public.approval_requests
  set status = 'rejected',
      resolved_at = statement_timestamp(),
      reason = p_comment
  where id = request_row.id;

  perform set_config('app.allow_quote_status_change', 'on', true);

  update public.quotations
  set status = 'draft',
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and id = request_row.quotation_id
  returning * into quote_row;

  return quote_row;
end;
$$;

create or replace function public.convert_quotation_to_order(
  p_organization_id uuid,
  p_quotation_id uuid,
  p_expected_delivery_date date default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  quote_row public.quotations;
  version_row public.quotation_versions;
  existing_order_id uuid;
  created_order_id uuid := extensions.gen_random_uuid();
  order_number text;
begin
  if not public.has_permission(p_organization_id, 'orders.write') then
    raise exception 'permission denied';
  end if;

  select * into quote_row
  from public.quotations
  where organization_id = p_organization_id
    and id = p_quotation_id
    and deleted_at is null
  for update;

  if quote_row.id is null
     or quote_row.status not in ('approved', 'accepted')
     or not public.can_read_quotation(p_organization_id, p_quotation_id) then
    raise exception 'approved quotation not found or permission denied';
  end if;

  select id into existing_order_id
  from public.orders
  where organization_id = p_organization_id
    and source_quotation_version_id = quote_row.current_version_id
    and deleted_at is null
  limit 1;

  if existing_order_id is not null then
    return existing_order_id;
  end if;

  select * into version_row
  from public.quotation_versions
  where organization_id = p_organization_id
    and id = quote_row.current_version_id
    and lifecycle_state = 'finalized';

  if version_row.id is null then
    raise exception 'current quotation version is not finalized';
  end if;

  order_number := public.next_document_number(p_organization_id, 'order');

  insert into public.orders (
    id,
    organization_id,
    number,
    source_quotation_id,
    source_quotation_version_id,
    customer_id,
    contact_id,
    owner_membership_id,
    team_id,
    status,
    order_date,
    expected_delivery_date,
    currency_code,
    exchange_rate,
    seller_snapshot,
    customer_snapshot,
    contact_snapshot,
    billing_address_snapshot,
    shipping_address_snapshot,
    subtotal,
    discount_total,
    shipping_amount,
    tax_total,
    grand_total,
    base_currency_total,
    payment_terms,
    delivery_terms,
    notes,
    created_by
  )
  values (
    created_order_id,
    p_organization_id,
    order_number,
    quote_row.id,
    version_row.id,
    quote_row.customer_id,
    quote_row.contact_id,
    quote_row.owner_membership_id,
    quote_row.team_id,
    'draft',
    current_date,
    p_expected_delivery_date,
    version_row.currency_code,
    version_row.exchange_rate,
    version_row.seller_snapshot,
    version_row.customer_snapshot,
    version_row.contact_snapshot,
    version_row.billing_address_snapshot,
    version_row.shipping_address_snapshot,
    version_row.subtotal,
    version_row.discount_total,
    version_row.shipping_amount,
    version_row.tax_total,
    version_row.grand_total,
    version_row.base_currency_total,
    version_row.payment_terms,
    version_row.delivery_terms,
    version_row.notes,
    auth.uid()
  );

  insert into public.order_items (
    organization_id,
    order_id,
    product_id,
    source_quotation_item_id,
    line_number,
    sku_snapshot,
    product_name_snapshot,
    trade_name_snapshot,
    brand_snapshot,
    packaging_snapshot,
    unit_snapshot,
    description_snapshot,
    specification_snapshot,
    quantity,
    unit_price,
    discount_amount,
    vat_rate,
    net_amount,
    tax_amount,
    gross_amount,
    sort_order,
    created_by
  )
  select
    i.organization_id,
    created_order_id,
    i.product_id,
    i.id,
    i.line_number,
    i.sku_snapshot,
    i.product_name_snapshot,
    i.trade_name_snapshot,
    i.brand_snapshot,
    i.packaging_snapshot,
    i.unit_snapshot,
    i.description_snapshot,
    i.specification_snapshot,
    i.quantity,
    i.unit_price,
    i.discount_amount,
    i.vat_rate,
    i.net_amount,
    i.tax_amount,
    i.gross_amount,
    i.sort_order,
    auth.uid()
  from public.quotation_items i
  where i.organization_id = p_organization_id
    and i.quotation_version_id = version_row.id;

  insert into public.order_item_cost_snapshots (
    organization_id,
    order_item_id,
    unit_cost,
    currency_code,
    exchange_rate,
    total_cost,
    margin_amount,
    margin_percentage,
    created_by
  )
  select
    c.organization_id,
    oi.id,
    c.unit_cost,
    c.currency_code,
    c.exchange_rate,
    c.total_cost,
    c.margin_amount,
    c.margin_percentage,
    auth.uid()
  from public.quotation_item_cost_snapshots c
  join public.order_items oi
    on oi.organization_id = c.organization_id
   and oi.order_id = created_order_id
   and oi.source_quotation_item_id = c.quotation_item_id
  where c.organization_id = p_organization_id;

  return created_order_id;
end;
$$;

create or replace function public.post_payment(
  p_organization_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_currency_code text,
  p_received_at timestamptz,
  p_payment_method text,
  p_reference_number text,
  p_allocations jsonb default '[]'::jsonb,
  p_notes text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  created_payment_id uuid := extensions.gen_random_uuid();
  payment_number text;
  allocation jsonb;
  receivable_row public.receivables;
  allocation_amount numeric;
  allocated_total numeric := 0;
begin
  if not public.has_permission(p_organization_id, 'payments.write') then
    raise exception 'permission denied';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'payment amount must be positive';
  end if;
  if coalesce(p_currency_code, '') !~ '^[A-Z]{3}$' then
    raise exception 'invalid currency code';
  end if;
  if p_allocations is null or jsonb_typeof(p_allocations) <> 'array' then
    raise exception 'p_allocations must be a JSON array';
  end if;
  if jsonb_array_length(p_allocations) > 500 then
    raise exception 'a payment cannot contain more than 500 allocations';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_allocations) item(value)
    group by item.value ->> 'receivable_id'
    having count(*) > 1
  ) then
    raise exception 'a receivable may appear only once per payment';
  end if;
  if not exists (
    select 1 from public.customers c
    where c.organization_id = p_organization_id
      and c.id = p_customer_id
      and c.deleted_at is null
      and public.can_read_customer(c.organization_id, c.id)
  ) then
    raise exception 'customer not found or permission denied';
  end if;

  payment_number := 'PAY-' || to_char(current_date, 'YYYY')
    || '-' || upper(substr(replace(created_payment_id::text, '-', ''), 1, 12));

  insert into public.payments (
    id,
    organization_id,
    payment_number,
    customer_id,
    received_at,
    amount,
    unallocated_amount,
    currency_code,
    exchange_rate,
    payment_method,
    reference_number,
    status,
    notes,
    created_by
  )
  values (
    created_payment_id,
    p_organization_id,
    payment_number,
    p_customer_id,
    coalesce(p_received_at, statement_timestamp()),
    p_amount,
    p_amount,
    p_currency_code,
    1,
    p_payment_method,
    p_reference_number,
    'draft',
    p_notes,
    auth.uid()
  );

  for allocation in select value from jsonb_array_elements(p_allocations)
  loop
    if jsonb_typeof(allocation) <> 'object'
       or nullif(allocation ->> 'receivable_id', '') is null
       or nullif(allocation ->> 'amount', '') is null then
      raise exception 'each allocation requires receivable_id and amount';
    end if;

    allocation_amount := nullif(allocation ->> 'amount', '')::numeric;
    if allocation_amount is null or allocation_amount <= 0 then
      raise exception 'allocation amount must be positive';
    end if;

    select * into receivable_row
    from public.receivables
    where organization_id = p_organization_id
      and id = (allocation ->> 'receivable_id')::uuid
    for update;

    if receivable_row.id is null
       or receivable_row.customer_id <> p_customer_id
       or receivable_row.currency_code <> p_currency_code
       or receivable_row.status not in ('open', 'partially_paid')
       or allocation_amount > receivable_row.outstanding_amount then
      raise exception 'invalid or excessive receivable allocation';
    end if;

    allocated_total := allocated_total + allocation_amount;
    if allocated_total > p_amount then
      raise exception 'allocations exceed payment amount';
    end if;

    insert into public.payment_allocations (
      organization_id,
      payment_id,
      receivable_id,
      amount,
      allocated_by
    )
    values (
      p_organization_id,
      created_payment_id,
      receivable_row.id,
      allocation_amount,
      auth.uid()
    );

    insert into public.reconciliation_events (
      organization_id,
      payment_id,
      receivable_id,
      event_type,
      amount,
      performed_by
    )
    values (
      p_organization_id,
      created_payment_id,
      receivable_row.id,
      'allocated',
      allocation_amount,
      auth.uid()
    );

    update public.receivables
    set outstanding_amount = outstanding_amount - allocation_amount,
        status = case
          when outstanding_amount - allocation_amount = 0 then 'paid'
          else 'partially_paid'
        end,
        updated_by = auth.uid()
    where id = receivable_row.id;

    if receivable_row.payment_schedule_id is not null then
      update public.payment_schedules s
      set status = case
            when exists (
              select 1
              from public.receivables r
              where r.organization_id = s.organization_id
                and r.payment_schedule_id = s.id
                and r.outstanding_amount > 0
            ) then 'partially_paid'
            else 'paid'
          end,
          updated_by = auth.uid()
      where s.organization_id = p_organization_id
        and s.id = receivable_row.payment_schedule_id;
    end if;
  end loop;

  perform set_config('app.allow_payment_post', 'on', true);

  update public.payments
  set unallocated_amount = p_amount - allocated_total,
      status = 'posted',
      posted_at = statement_timestamp(),
      posted_by = auth.uid(),
      updated_by = auth.uid()
  where id = created_payment_id;

  insert into public.reconciliation_events (
    organization_id,
    payment_id,
    event_type,
    amount,
    performed_by
  )
  values (
    p_organization_id,
    created_payment_id,
    'posted',
    p_amount,
    auth.uid()
  );

  update public.orders o
  set payment_status = case
        when not exists (
          select 1 from public.receivables r
          where r.organization_id = o.organization_id
            and r.order_id = o.id
            and r.outstanding_amount > 0
        ) then 'paid'
        when exists (
          select 1 from public.payment_schedules s
          where s.organization_id = o.organization_id
            and s.order_id = o.id
            and s.status in ('partially_paid', 'paid')
        ) then 'partially_paid'
        else o.payment_status
      end,
      updated_by = auth.uid()
  where o.organization_id = p_organization_id
    and exists (
      select 1
      from public.receivables r
      join public.payment_allocations a
        on a.organization_id = r.organization_id
       and a.receivable_id = r.id
      where r.organization_id = o.organization_id
        and r.order_id = o.id
        and a.payment_id = created_payment_id
    );

  return created_payment_id;
end;
$$;

create or replace function public.global_search(
  p_organization_id uuid,
  p_query text,
  p_limit integer default 20
)
returns table (
  entity_type text,
  entity_id uuid,
  title text,
  subtitle text,
  relevance real
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with input as (
    select btrim(p_query) as query, greatest(1, least(coalesce(p_limit, 20), 50)) as row_limit
  ),
  results as (
    select
      'customer'::text as entity_type,
      c.id as entity_id,
      c.name as title,
      concat_ws(' · ', c.code, c.tax_id, c.phone, c.email) as subtitle,
      greatest(
        extensions.similarity(c.name, i.query),
        case when c.search_vector @@ plainto_tsquery('simple', i.query) then 1 else 0 end
      )::real as relevance
    from public.customers c
    cross join input i
    where length(i.query) >= 2
      and c.organization_id = p_organization_id
      and c.deleted_at is null
      and public.can_read_customer(c.organization_id, c.id)
      and (
        c.search_vector @@ plainto_tsquery('simple', i.query)
        or extensions.similarity(c.name, i.query) >= 0.25
        or c.code ilike '%' || i.query || '%'
        or c.tax_id ilike '%' || i.query || '%'
        or c.phone ilike '%' || i.query || '%'
        or c.email ilike '%' || i.query || '%'
      )
    union all
    select
      'contact', c.id, c.full_name,
      concat_ws(' · ', c.job_title, c.phone, c.email),
      greatest(
        extensions.similarity(c.full_name, i.query),
        case when c.search_vector @@ plainto_tsquery('simple', i.query) then 1 else 0 end
      )::real
    from public.contacts c
    cross join input i
    where length(i.query) >= 2
      and c.organization_id = p_organization_id
      and c.deleted_at is null
      and public.can_read_contact(c.organization_id, c.id)
      and (
        c.search_vector @@ plainto_tsquery('simple', i.query)
        or extensions.similarity(c.full_name, i.query) >= 0.25
        or c.phone ilike '%' || i.query || '%'
        or c.email ilike '%' || i.query || '%'
      )
    union all
    select
      'product', p.id, p.name,
      concat_ws(' · ', p.sku, p.trade_name),
      greatest(
        extensions.similarity(p.name, i.query),
        case when p.search_vector @@ plainto_tsquery('simple', i.query) then 1 else 0 end
      )::real
    from public.products p
    cross join input i
    where length(i.query) >= 2
      and p.organization_id = p_organization_id
      and p.deleted_at is null
      and public.has_permission(p.organization_id, 'products.read')
      and (
        p.search_vector @@ plainto_tsquery('simple', i.query)
        or extensions.similarity(p.name, i.query) >= 0.25
        or p.sku ilike '%' || i.query || '%'
      )
    union all
    select
      'opportunity', o.id, o.name, o.code,
      case when o.search_vector @@ plainto_tsquery('simple', i.query) then 1 else 0.5 end::real
    from public.opportunities o
    cross join input i
    where length(i.query) >= 2
      and o.organization_id = p_organization_id
      and o.deleted_at is null
      and public.can_read_opportunity(o.organization_id, o.id)
      and (
        o.search_vector @@ plainto_tsquery('simple', i.query)
        or o.code ilike '%' || i.query || '%'
        or o.name ilike '%' || i.query || '%'
      )
    union all
    select
      'quotation', q.id, q.number, c.name,
      case when q.search_vector @@ plainto_tsquery('simple', i.query) then 1 else 0.5 end::real
    from public.quotations q
    join public.customers c
      on c.organization_id = q.organization_id and c.id = q.customer_id
    cross join input i
    where length(i.query) >= 2
      and q.organization_id = p_organization_id
      and q.deleted_at is null
      and public.can_read_quotation(q.organization_id, q.id)
      and q.number ilike '%' || i.query || '%'
    union all
    select
      'order', o.id, o.number, c.name,
      case when o.search_vector @@ plainto_tsquery('simple', i.query) then 1 else 0.5 end::real
    from public.orders o
    join public.customers c
      on c.organization_id = o.organization_id and c.id = o.customer_id
    cross join input i
    where length(i.query) >= 2
      and o.organization_id = p_organization_id
      and o.deleted_at is null
      and public.can_read_order(o.organization_id, o.id)
      and o.number ilike '%' || i.query || '%'
  )
  select r.entity_type, r.entity_id, r.title, r.subtitle, r.relevance
  from results r
  cross join input i
  order by r.relevance desc, r.title
  limit (select row_limit from input);
$$;

create or replace function public.get_sales_dashboard(
  p_organization_id uuid,
  p_from date,
  p_to date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  result jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid dashboard date range';
  end if;
  if not public.has_permission(p_organization_id, 'reports.read') then
    raise exception 'permission denied';
  end if;

  with visible_orders as (
    select o.*
    from public.orders o
    where o.organization_id = p_organization_id
      and o.deleted_at is null
      and o.order_date between p_from and p_to
      and o.status <> 'cancelled'
      and public.can_read_order(o.organization_id, o.id)
  ),
  visible_quotes as (
    select q.*, v.grand_total
    from public.quotations q
    join public.quotation_versions v
      on v.organization_id = q.organization_id
     and v.id = q.current_version_id
    where q.organization_id = p_organization_id
      and q.deleted_at is null
      and q.created_at >= p_from::timestamptz
      and q.created_at < (p_to + 1)::timestamptz
      and public.can_read_quotation(q.organization_id, q.id)
  ),
  visible_opportunities as (
    select o.*, s.stage_type, s.name as stage_name
    from public.opportunities o
    join public.pipeline_stages s
      on s.organization_id = o.organization_id
     and s.id = o.stage_id
    where o.organization_id = p_organization_id
      and o.deleted_at is null
      and public.can_read_opportunity(o.organization_id, o.id)
  ),
  visible_payments as (
    select p.*
    from public.payments p
    where p.organization_id = p_organization_id
      and p.status = 'posted'
      and p.received_at >= p_from::timestamptz
      and p.received_at < (p_to + 1)::timestamptz
      and public.can_read_customer(p.organization_id, p.customer_id)
  ),
  visible_receivables as (
    select r.*
    from public.receivables r
    where r.organization_id = p_organization_id
      and public.can_read_customer(r.organization_id, r.customer_id)
  ),
  visible_revenue as (
    select e.*
    from public.revenue_recognition_events e
    where e.organization_id = p_organization_id
      and e.recognition_date between p_from and p_to
      and public.can_read_order(e.organization_id, e.order_id)
  ),
  kpis as (
    select jsonb_build_object(
      'order_count', (select count(*) from visible_orders),
      'order_value', (select coalesce(sum(grand_total), 0) from visible_orders),
      'recognized_revenue', (
        select coalesce(
          sum(
            case
              when reversal_of_event_id is null then amount
              else -amount
            end
          ),
          0
        )
        from visible_revenue
      ),
      'cash_received', (select coalesce(sum(amount), 0) from visible_payments),
      'receivable_outstanding', (
        select coalesce(sum(outstanding_amount), 0) from visible_receivables
        where status in ('open', 'partially_paid')
      ),
      'overdue_receivable', (
        select coalesce(sum(outstanding_amount), 0) from visible_receivables
        where status in ('open', 'partially_paid') and due_date < current_date
      ),
      'quotation_value', (select coalesce(sum(grand_total), 0) from visible_quotes),
      'pipeline_value', (
        select coalesce(sum(expected_value), 0) from visible_opportunities
        where stage_type = 'open'
      ),
      'weighted_pipeline_value', (
        select coalesce(sum(weighted_value), 0) from visible_opportunities
        where stage_type = 'open'
      ),
      'conversion_rate', (
        select case
          when count(*) filter (where stage_type in ('won', 'lost')) = 0 then 0
          else round(
            count(*) filter (where stage_type = 'won')::numeric
              / count(*) filter (where stage_type in ('won', 'lost')) * 100,
            2
          )
        end
        from visible_opportunities
      ),
      'new_customers', (
        select count(*)
        from public.customers c
        where c.organization_id = p_organization_id
          and c.deleted_at is null
          and c.created_at >= p_from::timestamptz
          and c.created_at < (p_to + 1)::timestamptz
          and public.can_read_customer(c.organization_id, c.id)
      ),
      'repeat_customers', (
        select count(*)
        from public.customers c
        where c.organization_id = p_organization_id
          and c.deleted_at is null
          and c.first_purchase_at < p_from::timestamptz
          and c.last_purchase_at >= p_from::timestamptz
          and c.last_purchase_at < (p_to + 1)::timestamptz
          and public.can_read_customer(c.organization_id, c.id)
      )
    ) as value
  ),
  sales_series as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'date', day,
          'order_count', order_count,
          'order_value', order_value
        )
        order by day
      ),
      '[]'::jsonb
    ) as value
    from (
      select
        order_date as day,
        count(*) as order_count,
        sum(grand_total) as order_value
      from visible_orders
      group by order_date
    ) daily
  ),
  pipeline_series as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'stage', stage_name,
          'count', opportunity_count,
          'value', pipeline_value,
          'weighted_value', weighted_value
        )
        order by minimum_sort
      ),
      '[]'::jsonb
    ) as value
    from (
      select
        o.stage_name,
        count(*) as opportunity_count,
        sum(o.expected_value) as pipeline_value,
        sum(o.weighted_value) as weighted_value,
        min(s.sort_order) as minimum_sort
      from visible_opportunities o
      join public.pipeline_stages s
        on s.organization_id = o.organization_id
       and s.id = o.stage_id
      group by o.stage_name
    ) stages
  )
  select jsonb_build_object(
    'organization_id', p_organization_id,
    'from', p_from,
    'to', p_to,
    'kpis', k.value,
    'sales_over_time', s.value,
    'pipeline_by_stage', p.value
  )
  into result
  from kpis k
  cross join sales_series s
  cross join pipeline_series p;

  return result;
end;
$$;

create or replace function public.get_sales_report(
  p_organization_id uuid,
  p_from date,
  p_to date,
  p_dimension text default 'month',
  p_owner_membership_id uuid default null,
  p_team_ids uuid[] default null
)
returns table (
  bucket_key text,
  label text,
  orders bigint,
  revenue numeric,
  collected numeric,
  receivable numeric
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  normalized_dimension text := lower(btrim(coalesce(p_dimension, '')));
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid report date range';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'report date range cannot exceed 3660 days';
  end if;
  if normalized_dimension not in (
    'day', 'week', 'month', 'quarter', 'year', 'owner', 'team', 'customer'
  ) then
    raise exception 'unsupported report dimension';
  end if;
  if not public.is_active_member(p_organization_id)
     or not public.has_permission(p_organization_id, 'reports.read') then
    raise exception 'permission denied';
  end if;
  if p_owner_membership_id is not null
     and not exists (
       select 1
       from public.memberships m
       where m.organization_id = p_organization_id
         and m.id = p_owner_membership_id
         and m.status = 'active'
     ) then
    raise exception 'owner filter is invalid for this organization';
  end if;
  if p_team_ids is not null
     and exists (
       select 1
       from unnest(p_team_ids) requested(team_id)
       where requested.team_id is null
          or not exists (
            select 1
            from public.teams t
            where t.organization_id = p_organization_id
              and t.id = requested.team_id
              and t.deleted_at is null
              and t.is_active
          )
     ) then
    raise exception 'team filter is invalid for this organization';
  end if;

  return query
  with facts as (
    select
      o.order_date as event_date,
      o.owner_membership_id,
      coalesce(
        nullif(btrim(owner_profile.display_name), ''),
        o.owner_membership_id::text,
        'unassigned'
      ) as owner_label,
      o.team_id,
      coalesce(t.name, 'unassigned') as team_label,
      o.customer_id,
      c.name as customer_label,
      1::bigint as order_count,
      0::numeric as revenue_amount,
      0::numeric as collected_amount,
      0::numeric as receivable_amount
    from public.orders o
    join public.customers c
      on c.organization_id = o.organization_id
     and c.id = o.customer_id
    left join public.memberships owner_membership
      on owner_membership.organization_id = o.organization_id
     and owner_membership.id = o.owner_membership_id
    left join public.profiles owner_profile
      on owner_profile.id = owner_membership.user_id
    left join public.teams t
      on t.organization_id = o.organization_id
     and t.id = o.team_id
    where o.organization_id = p_organization_id
      and o.order_date between p_from and p_to
      and o.deleted_at is null
      and o.status <> 'cancelled'
      and public.can_read_order(o.organization_id, o.id)

    union all

    select
      e.recognition_date,
      o.owner_membership_id,
      coalesce(
        nullif(btrim(owner_profile.display_name), ''),
        o.owner_membership_id::text,
        'unassigned'
      ),
      o.team_id,
      coalesce(t.name, 'unassigned'),
      o.customer_id,
      c.name,
      0::bigint,
      case
        when e.reversal_of_event_id is null then e.amount
        else -e.amount
      end,
      0::numeric,
      0::numeric
    from public.revenue_recognition_events e
    join public.orders o
      on o.organization_id = e.organization_id
     and o.id = e.order_id
    join public.customers c
      on c.organization_id = o.organization_id
     and c.id = o.customer_id
    left join public.memberships owner_membership
      on owner_membership.organization_id = o.organization_id
     and owner_membership.id = o.owner_membership_id
    left join public.profiles owner_profile
      on owner_profile.id = owner_membership.user_id
    left join public.teams t
      on t.organization_id = o.organization_id
     and t.id = o.team_id
    where e.organization_id = p_organization_id
      and e.recognition_date between p_from and p_to
      and o.deleted_at is null
      and o.status <> 'cancelled'
      and public.can_read_order(o.organization_id, o.id)

    union all

    select
      p.received_at::date,
      c.owner_membership_id,
      coalesce(
        nullif(btrim(owner_profile.display_name), ''),
        c.owner_membership_id::text,
        'unassigned'
      ),
      c.team_id,
      coalesce(t.name, 'unassigned'),
      c.id,
      c.name,
      0::bigint,
      0::numeric,
      p.amount,
      0::numeric
    from public.payments p
    join public.customers c
      on c.organization_id = p.organization_id
     and c.id = p.customer_id
    left join public.memberships owner_membership
      on owner_membership.organization_id = c.organization_id
     and owner_membership.id = c.owner_membership_id
    left join public.profiles owner_profile
      on owner_profile.id = owner_membership.user_id
    left join public.teams t
      on t.organization_id = c.organization_id
     and t.id = c.team_id
    where p.organization_id = p_organization_id
      and p.status = 'posted'
      and p.received_at >= p_from::timestamptz
      and p.received_at < (p_to + 1)::timestamptz
      and c.deleted_at is null
      and public.can_read_customer(c.organization_id, c.id)

    union all

    select
      r.due_date,
      o.owner_membership_id,
      coalesce(
        nullif(btrim(owner_profile.display_name), ''),
        o.owner_membership_id::text,
        'unassigned'
      ),
      o.team_id,
      coalesce(t.name, 'unassigned'),
      c.id,
      c.name,
      0::bigint,
      0::numeric,
      0::numeric,
      r.outstanding_amount
    from public.receivables r
    join public.orders o
      on o.organization_id = r.organization_id
     and o.id = r.order_id
    join public.customers c
      on c.organization_id = r.organization_id
     and c.id = r.customer_id
    left join public.memberships owner_membership
      on owner_membership.organization_id = o.organization_id
     and owner_membership.id = o.owner_membership_id
    left join public.profiles owner_profile
      on owner_profile.id = owner_membership.user_id
    left join public.teams t
      on t.organization_id = o.organization_id
     and t.id = o.team_id
    where r.organization_id = p_organization_id
      and r.due_date between p_from and p_to
      and r.status in ('open', 'partially_paid')
      and o.deleted_at is null
      and public.can_read_order(o.organization_id, o.id)
  ),
  filtered_facts as (
    select *
    from facts f
    where (
        p_owner_membership_id is null
        or f.owner_membership_id = p_owner_membership_id
      )
      and (
        p_team_ids is null
        or cardinality(p_team_ids) = 0
        or f.team_id = any(p_team_ids)
      )
  ),
  dimensioned as (
    select
      case normalized_dimension
        when 'day' then to_char(event_date, 'YYYY-MM-DD')
        when 'week' then to_char(date_trunc('week', event_date), 'YYYY-MM-DD')
        when 'month' then to_char(event_date, 'YYYY-MM')
        when 'quarter' then to_char(event_date, 'YYYY')
          || '-Q' || extract(quarter from event_date)::integer::text
        when 'year' then to_char(event_date, 'YYYY')
        when 'owner' then coalesce(owner_membership_id::text, 'unassigned')
        when 'team' then coalesce(team_id::text, 'unassigned')
        when 'customer' then customer_id::text
      end as resolved_bucket_key,
      case normalized_dimension
        when 'day' then to_char(event_date, 'YYYY-MM-DD')
        when 'week' then to_char(date_trunc('week', event_date), 'YYYY-MM-DD')
        when 'month' then to_char(event_date, 'YYYY-MM')
        when 'quarter' then to_char(event_date, 'YYYY')
          || '-Q' || extract(quarter from event_date)::integer::text
        when 'year' then to_char(event_date, 'YYYY')
        when 'owner' then owner_label
        when 'team' then team_label
        when 'customer' then customer_label
      end as resolved_label,
      order_count,
      revenue_amount,
      collected_amount,
      receivable_amount
    from filtered_facts
  )
  select
    d.resolved_bucket_key,
    min(d.resolved_label),
    sum(d.order_count)::bigint,
    coalesce(sum(d.revenue_amount), 0),
    coalesce(sum(d.collected_amount), 0),
    coalesce(sum(d.receivable_amount), 0)
  from dimensioned d
  group by d.resolved_bucket_key
  order by d.resolved_bucket_key;
end;
$$;

create or replace function public.set_role_permissions(
  p_organization_id uuid,
  p_role_id uuid,
  p_permission_keys text[]
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  role_row public.roles;
  requested_permission_count integer;
  resolved_permission_count integer;
begin
  if not public.has_permission(p_organization_id, 'members.manage') then
    raise exception 'permission denied';
  end if;
  if p_permission_keys is null then
    raise exception 'p_permission_keys is required';
  end if;
  if cardinality(p_permission_keys) > 256 then
    raise exception 'too many permission keys';
  end if;
  if exists (
    select 1
    from unnest(p_permission_keys) requested(permission_key)
    where requested.permission_key is null
       or requested.permission_key = ''
  ) then
    raise exception 'permission keys cannot be null or empty';
  end if;

  select *
    into role_row
  from public.roles r
  where r.organization_id = p_organization_id
    and r.id = p_role_id
    and r.deleted_at is null
  for update;

  if role_row.id is null then
    raise exception 'role not found';
  end if;
  if role_row.key = 'owner' then
    raise exception 'owner role permissions are immutable';
  end if;

  select count(distinct requested.permission_key)::integer
    into requested_permission_count
  from unnest(p_permission_keys) requested(permission_key);

  select count(*)::integer
    into resolved_permission_count
  from public.permissions p
  where p.key = any(p_permission_keys);

  if requested_permission_count <> resolved_permission_count then
    raise exception 'one or more permission keys are invalid';
  end if;

  delete from public.role_permissions rp
  where rp.organization_id = p_organization_id
    and rp.role_id = p_role_id;

  insert into public.role_permissions (
    organization_id,
    role_id,
    permission_id,
    created_by
  )
  select
    p_organization_id,
    p_role_id,
    p.id,
    auth.uid()
  from public.permissions p
  where p.key = any(p_permission_keys)
  order by p.key;
end;
$$;

create or replace function public.update_organization_profile(
  p_organization_id uuid,
  p_payload jsonb
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  organization_row public.organizations;
  settings_row public.organization_settings;
  timezone_value text;
  default_vat_value numeric;
begin
  if not public.has_permission(p_organization_id, 'organization.manage') then
    raise exception 'permission denied';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'p_payload must be a JSON object';
  end if;
  if octet_length(p_payload::text) > 65536 then
    raise exception 'organization profile payload exceeds 64 KiB';
  end if;
  if exists (
    select 1
    from jsonb_object_keys(p_payload) payload_key
    where not (
      payload_key = any(array[
        'name', 'legal_name', 'industry', 'workspace_name', 'primary_color',
        'address', 'tax_id', 'email', 'phone', 'customer_code_prefix',
        'quotation_code_prefix', 'order_code_prefix', 'locale',
        'currency_code', 'timezone', 'default_vat_rate',
        'pdf_template_key', 'email_sender_name'
      ])
    )
  ) then
    raise exception 'organization profile payload contains unsupported fields';
  end if;
  if exists (
    select 1
    from jsonb_each(p_payload) item(key, value)
    where item.key <> 'address'
      and jsonb_typeof(item.value) not in ('string', 'number', 'null')
  ) then
    raise exception 'organization profile scalar fields have invalid types';
  end if;
  if p_payload ? 'name'
     and nullif(btrim(p_payload ->> 'name'), '') is null then
    raise exception 'organization name cannot be empty';
  end if;
  if p_payload ? 'workspace_name'
     and nullif(btrim(p_payload ->> 'workspace_name'), '') is null then
    raise exception 'workspace name cannot be empty';
  end if;
  if p_payload ? 'primary_color'
     and coalesce(p_payload ->> 'primary_color', '') !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'primary color must be a six-digit hexadecimal color';
  end if;
  if p_payload ? 'address'
     and jsonb_typeof(p_payload -> 'address') <> 'object' then
    raise exception 'address must be a JSON object';
  end if;
  if p_payload ? 'currency_code'
     and coalesce(p_payload ->> 'currency_code', '') !~ '^[A-Z]{3}$' then
    raise exception 'currency must be an uppercase ISO-4217 code';
  end if;
  if p_payload ? 'locale'
     and coalesce(p_payload ->> 'locale', '')
       !~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$' then
    raise exception 'locale is invalid';
  end if;
  if p_payload ? 'customer_code_prefix'
     and coalesce(p_payload ->> 'customer_code_prefix', '')
       !~ '^[A-Z][A-Z0-9-]{0,9}$' then
    raise exception 'customer code prefix is invalid';
  end if;
  if p_payload ? 'quotation_code_prefix'
     and coalesce(p_payload ->> 'quotation_code_prefix', '')
       !~ '^[A-Z][A-Z0-9-]{0,9}$' then
    raise exception 'quotation code prefix is invalid';
  end if;
  if p_payload ? 'order_code_prefix'
     and coalesce(p_payload ->> 'order_code_prefix', '')
       !~ '^[A-Z][A-Z0-9-]{0,9}$' then
    raise exception 'order code prefix is invalid';
  end if;
  if p_payload ? 'pdf_template_key'
     and coalesce(p_payload ->> 'pdf_template_key', '')
       !~ '^[a-z][a-z0-9_-]{0,63}$' then
    raise exception 'PDF template key is invalid';
  end if;

  if p_payload ? 'timezone' then
    timezone_value := nullif(btrim(p_payload ->> 'timezone'), '');
    if timezone_value is null
       or not exists (
         select 1
         from pg_catalog.pg_timezone_names tz
         where tz.name = timezone_value
       ) then
      raise exception 'timezone is invalid';
    end if;
  end if;

  if p_payload ? 'default_vat_rate' then
    default_vat_value := nullif(
      btrim(p_payload ->> 'default_vat_rate'),
      ''
    )::numeric;
    if default_vat_value is null
       or default_vat_value < 0
       or default_vat_value > 100 then
      raise exception 'default VAT rate must be between 0 and 100';
    end if;
  end if;

  select *
    into organization_row
  from public.organizations o
  where o.id = p_organization_id
    and o.deleted_at is null
  for update;

  select *
    into settings_row
  from public.organization_settings s
  where s.organization_id = p_organization_id
  for update;

  if organization_row.id is null or settings_row.organization_id is null then
    raise exception 'organization profile is incomplete';
  end if;

  perform set_config('app.allow_org_profile_update', 'on', true);

  update public.organizations
  set name = case
        when p_payload ? 'name' then btrim(p_payload ->> 'name')
        else organization_row.name
      end,
      legal_name = case
        when p_payload ? 'legal_name'
          then nullif(btrim(p_payload ->> 'legal_name'), '')
        else organization_row.legal_name
      end,
      industry = case
        when p_payload ? 'industry'
          then nullif(btrim(p_payload ->> 'industry'), '')
        else organization_row.industry
      end
  where id = p_organization_id;

  update public.organization_settings
  set workspace_name = case
        when p_payload ? 'workspace_name'
          then btrim(p_payload ->> 'workspace_name')
        else settings_row.workspace_name
      end,
      legal_name = case
        when p_payload ? 'legal_name'
          then nullif(btrim(p_payload ->> 'legal_name'), '')
        else settings_row.legal_name
      end,
      primary_color = case
        when p_payload ? 'primary_color'
          then p_payload ->> 'primary_color'
        else settings_row.primary_color
      end,
      address = case
        when p_payload ? 'address' then p_payload -> 'address'
        else settings_row.address
      end,
      tax_id = case
        when p_payload ? 'tax_id' then nullif(btrim(p_payload ->> 'tax_id'), '')
        else settings_row.tax_id
      end,
      email = case
        when p_payload ? 'email'
          then nullif(lower(btrim(p_payload ->> 'email')), '')
        else settings_row.email
      end,
      phone = case
        when p_payload ? 'phone' then nullif(btrim(p_payload ->> 'phone'), '')
        else settings_row.phone
      end,
      customer_code_prefix = case
        when p_payload ? 'customer_code_prefix'
          then p_payload ->> 'customer_code_prefix'
        else settings_row.customer_code_prefix
      end,
      quotation_code_prefix = case
        when p_payload ? 'quotation_code_prefix'
          then p_payload ->> 'quotation_code_prefix'
        else settings_row.quotation_code_prefix
      end,
      order_code_prefix = case
        when p_payload ? 'order_code_prefix'
          then p_payload ->> 'order_code_prefix'
        else settings_row.order_code_prefix
      end,
      locale = case
        when p_payload ? 'locale' then p_payload ->> 'locale'
        else settings_row.locale
      end,
      currency_code = case
        when p_payload ? 'currency_code' then p_payload ->> 'currency_code'
        else settings_row.currency_code
      end,
      timezone = case
        when p_payload ? 'timezone' then timezone_value
        else settings_row.timezone
      end,
      default_vat_rate = case
        when p_payload ? 'default_vat_rate' then default_vat_value
        else settings_row.default_vat_rate
      end,
      pdf_template_key = case
        when p_payload ? 'pdf_template_key'
          then p_payload ->> 'pdf_template_key'
        else settings_row.pdf_template_key
      end,
      email_sender_name = case
        when p_payload ? 'email_sender_name'
          then nullif(btrim(p_payload ->> 'email_sender_name'), '')
        else settings_row.email_sender_name
      end,
      updated_by = auth.uid()
  where organization_id = p_organization_id;

  perform public.write_audit_event(
    p_organization_id,
    'organization_change',
    'organization',
    p_organization_id,
    p_payload,
    null,
    jsonb_build_object('source', 'update_organization_profile')
  );
end;
$$;

create or replace function public.get_platform_tenants(
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  organization_id uuid,
  organization_slug text,
  organization_name text,
  organization_status text,
  organization_created_at timestamptz,
  trial_ends_at timestamptz,
  plan_key text,
  plan_name text,
  subscription_status text,
  active_user_count bigint,
  usage_aggregates jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  effective_limit integer := least(greatest(coalesce(p_limit, 100), 1), 500);
  effective_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not public.is_platform_admin() then
    raise exception 'platform administrator access required';
  end if;
  if effective_offset > 1000000 then
    raise exception 'platform tenant offset is too large';
  end if;

  return query
  select
    o.id,
    o.slug,
    o.name,
    o.status,
    o.created_at,
    o.trial_ends_at,
    current_subscription.plan_key,
    current_subscription.plan_name,
    current_subscription.subscription_status,
    coalesce(member_usage.active_user_count, 0),
    coalesce(meter_usage.usage_aggregates, '{}'::jsonb)
  from public.organizations o
  left join lateral (
    select
      p.key as plan_key,
      p.name as plan_name,
      s.status as subscription_status
    from public.subscriptions s
    join public.plans p on p.id = s.plan_id
    where s.organization_id = o.id
    order by
      case
        when s.status in ('trialing', 'active', 'past_due', 'paused') then 0
        else 1
      end,
      s.updated_at desc,
      s.id
    limit 1
  ) current_subscription on true
  left join lateral (
    select count(*)::bigint as active_user_count
    from public.memberships m
    where m.organization_id = o.id
      and m.status = 'active'
  ) member_usage on true
  left join lateral (
    select jsonb_object_agg(
      current_usage.metric_key,
      current_usage.quantity
      order by current_usage.metric_key
    ) as usage_aggregates
    from (
      select
        u.metric_key,
        sum(u.quantity)::bigint as quantity
      from public.usage_counters u
      where u.organization_id = o.id
        and (
          u.period_end is null
          or u.period_end > statement_timestamp()
        )
      group by u.metric_key
    ) current_usage
  ) meter_usage on true
  where o.deleted_at is null
  order by o.created_at desc, o.id
  limit effective_limit
  offset effective_offset;
end;
$$;

create or replace function public.set_platform_tenant_status(
  p_organization_id uuid,
  p_status text,
  p_reason text
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  organization_row public.organizations;
  normalized_status text := lower(btrim(coalesce(p_status, '')));
  normalized_reason text := nullif(btrim(p_reason), '');
begin
  if not public.is_platform_admin() then
    raise exception 'platform administrator access required';
  end if;
  if normalized_status not in ('active', 'suspended', 'closed') then
    raise exception 'platform status must be active, suspended or closed';
  end if;
  if normalized_reason is null
     or char_length(normalized_reason) < 10
     or char_length(normalized_reason) > 1000 then
    raise exception 'status-change reason must contain 10 to 1000 characters';
  end if;

  select *
    into organization_row
  from public.organizations o
  where o.id = p_organization_id
    and o.deleted_at is null
  for update;

  if organization_row.id is null then
    raise exception 'organization not found';
  end if;
  if organization_row.status = 'closed'
     and normalized_status <> 'closed' then
    raise exception 'closed organizations cannot be reopened';
  end if;
  if normalized_status = 'active'
     and organization_row.status not in ('active', 'suspended') then
    raise exception 'only a suspended organization can be reactivated';
  end if;

  update public.organizations
  set status = normalized_status,
      suspended_at = case
        when normalized_status = 'suspended'
          then coalesce(organization_row.suspended_at, statement_timestamp())
        else null
      end,
      suspension_reason = case
        when normalized_status in ('suspended', 'closed') then normalized_reason
        else null
      end
  where id = p_organization_id;

  insert into public.audit_logs (
    organization_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    old_data,
    new_data,
    metadata
  )
  values (
    p_organization_id,
    auth.uid(),
    'platform_tenant_status_change',
    'organization',
    p_organization_id,
    jsonb_build_object('status', organization_row.status),
    jsonb_build_object('status', normalized_status),
    jsonb_build_object('reason', normalized_reason)
  );
end;
$$;

do $$
declare
  signature text;
begin
  foreach signature in array array[
    'public.create_customer(uuid, jsonb)',
    'public.merge_customers(uuid, uuid, uuid, jsonb, text)',
    'public.commit_customer_import(uuid, uuid)',
    'public.rollback_customer_import(uuid, uuid, text)',
    'public.transition_opportunity_stage(uuid, uuid, uuid, text)',
    'public.create_quotation(uuid, uuid, jsonb, uuid, uuid, date, text, numeric, text, text, text)',
    'public.submit_quotation(uuid, uuid, text)',
    'public.approve_quotation(uuid, uuid, text)',
    'public.reject_quotation(uuid, uuid, text)',
    'public.convert_quotation_to_order(uuid, uuid, date)',
    'public.post_payment(uuid, uuid, numeric, text, timestamptz, text, text, jsonb, text)',
    'public.global_search(uuid, text, integer)',
    'public.get_sales_dashboard(uuid, date, date)',
    'public.get_sales_report(uuid, date, date, text, uuid, uuid[])',
    'public.set_role_permissions(uuid, uuid, text[])',
    'public.update_organization_profile(uuid, jsonb)',
    'public.get_platform_tenants(integer, integer)',
    'public.set_platform_tenant_status(uuid, text, text)'
  ]
  loop
    execute 'revoke all on function ' || signature || ' from public, anon';
    execute 'grant execute on function ' || signature || ' to authenticated';
  end loop;
end;
$$;

commit;
