begin;

create or replace function public.revise_quotation(
  p_organization_id uuid,
  p_quotation_id uuid,
  p_items jsonb,
  p_valid_until date default null,
  p_currency_code text default 'VND',
  p_shipping_amount numeric default 0,
  p_payment_terms text default null,
  p_delivery_terms text default null,
  p_notes text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  quote_row public.quotations;
  current_version public.quotation_versions;
  created_version_id uuid := extensions.gen_random_uuid();
  next_version integer;
  item_record record;
  product_row public.products;
  created_item_id uuid;
  cost_row public.product_costs;
  brand_name text;
  unit_name text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 500 then
    raise exception 'quotation revision requires 1-500 items';
  end if;
  if coalesce(p_currency_code, '') !~ '^[A-Z]{3}$'
     or coalesce(p_shipping_amount, 0) < 0 then
    raise exception 'invalid quotation revision totals';
  end if;

  select * into quote_row
  from public.quotations
  where organization_id = p_organization_id
    and id = p_quotation_id
    and deleted_at is null
  for update;

  if quote_row.id is null
     or quote_row.status <> 'draft'
     or not public.can_write_quotation(p_organization_id, p_quotation_id) then
    raise exception 'draft quotation not found or permission denied';
  end if;

  select * into current_version
  from public.quotation_versions
  where organization_id = p_organization_id
    and id = quote_row.current_version_id;
  if current_version.id is null then
    raise exception 'current quotation version not found';
  end if;

  select coalesce(max(version_number), 0) + 1 into next_version
  from public.quotation_versions
  where organization_id = p_organization_id
    and quotation_id = p_quotation_id;

  insert into public.quotation_versions (
    id, organization_id, quotation_id, version_number, lifecycle_state,
    issue_date, valid_until, currency_code, exchange_rate,
    seller_snapshot, customer_snapshot, contact_snapshot,
    billing_address_snapshot, shipping_address_snapshot,
    shipping_amount, payment_terms, delivery_terms, notes, created_by
  )
  values (
    created_version_id, p_organization_id, p_quotation_id, next_version, 'draft',
    current_date, coalesce(p_valid_until, current_date + 30),
    p_currency_code, current_version.exchange_rate,
    current_version.seller_snapshot, current_version.customer_snapshot,
    current_version.contact_snapshot, current_version.billing_address_snapshot,
    current_version.shipping_address_snapshot, coalesce(p_shipping_amount, 0),
    p_payment_terms, p_delivery_terms, p_notes, auth.uid()
  );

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

    select b.name, u.name into brand_name, unit_name
    from (select 1) anchor
    left join public.brands b
      on b.organization_id = product_row.organization_id
     and b.id = product_row.brand_id
    left join public.units_of_measure u
      on u.organization_id = product_row.organization_id
     and u.id = product_row.unit_of_measure_id;

    insert into public.quotation_items (
      organization_id, quotation_version_id, product_id, line_number,
      sku_snapshot, product_name_snapshot, trade_name_snapshot, brand_snapshot,
      packaging_snapshot, unit_snapshot, description_snapshot,
      specification_snapshot, quantity, list_unit_price, unit_price,
      discount_type, discount_value, vat_rate, sort_order, created_by
    )
    values (
      p_organization_id, created_version_id, product_row.id,
      coalesce(nullif(item_record.payload ->> 'line_number', '')::integer,
               item_record.ordinality::integer),
      product_row.sku, product_row.name, product_row.trade_name, brand_name,
      product_row.packaging, unit_name, product_row.description,
      product_row.specifications,
      coalesce(nullif(item_record.payload ->> 'quantity', '')::numeric, 1),
      product_row.sale_price,
      coalesce(nullif(item_record.payload ->> 'unit_price', '')::numeric,
               product_row.sale_price),
      nullif(item_record.payload ->> 'discount_type', ''),
      coalesce(nullif(item_record.payload ->> 'discount_value', '')::numeric, 0),
      coalesce(nullif(item_record.payload ->> 'vat_rate', '')::numeric,
               product_row.vat_rate),
      coalesce(nullif(item_record.payload ->> 'sort_order', '')::integer,
               item_record.ordinality::integer * 10),
      auth.uid()
    )
    returning id into created_item_id;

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
        organization_id, quotation_item_id, unit_cost, currency_code,
        exchange_rate, total_cost, margin_amount, margin_percentage,
        source, created_by
      )
      select
        p_organization_id, created_item_id, cost_row.amount,
        cost_row.currency_code, 1,
        round(cost_row.amount * qi.quantity, 4),
        qi.net_amount - round(cost_row.amount * qi.quantity, 4),
        case when qi.net_amount = 0 then null else round(
          (qi.net_amount - round(cost_row.amount * qi.quantity, 4))
          / qi.net_amount * 100, 4
        ) end,
        cost_row.source, auth.uid()
      from public.quotation_items qi
      where qi.id = created_item_id;
    end if;
  end loop;

  perform public.finalize_quotation_version(created_version_id);
  return created_version_id;
end;
$$;

create or replace function public.record_order_delivery(
  p_organization_id uuid,
  p_order_id uuid,
  p_items jsonb,
  p_planned_date date default null,
  p_carrier text default null,
  p_tracking_number text default null,
  p_recipient_name text default null,
  p_notes text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  order_row public.orders;
  item_payload jsonb;
  item_row public.order_items;
  delivery_id uuid := extensions.gen_random_uuid();
  delivery_number text;
  delivery_quantity numeric;
  all_delivered boolean;
begin
  if not public.has_permission(p_organization_id, 'deliveries.write') then
    raise exception 'permission denied';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 500 then
    raise exception 'delivery requires 1-500 items';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) x(value)
    group by x.value ->> 'order_item_id' having count(*) > 1
  ) then
    raise exception 'delivery item may appear only once';
  end if;

  select * into order_row
  from public.orders
  where organization_id = p_organization_id
    and id = p_order_id
    and deleted_at is null
  for update;
  if order_row.id is null
     or order_row.status not in ('confirmed', 'processing', 'partially_delivered')
     or not public.can_read_order(p_organization_id, p_order_id) then
    raise exception 'order is not available for delivery';
  end if;

  if order_row.status = 'confirmed' then
    update public.orders
    set status = 'processing', updated_by = auth.uid()
    where id = order_row.id;
  end if;

  delivery_number := 'DEL-' || to_char(current_date, 'YYYY')
    || '-' || upper(substr(replace(delivery_id::text, '-', ''), 1, 12));
  insert into public.deliveries (
    id, organization_id, order_id, delivery_number, status, planned_date,
    shipped_at, delivered_at, carrier, tracking_number,
    shipping_address_snapshot, recipient_name, notes, created_by, updated_by
  )
  values (
    delivery_id, p_organization_id, p_order_id, delivery_number, 'delivered',
    p_planned_date, statement_timestamp(), statement_timestamp(),
    nullif(btrim(p_carrier), ''), nullif(btrim(p_tracking_number), ''),
    order_row.shipping_address_snapshot, nullif(btrim(p_recipient_name), ''),
    nullif(btrim(p_notes), ''), auth.uid(), auth.uid()
  );

  perform set_config('app.allow_delivery_quantity_update', 'on', true);

  for item_payload in select value from jsonb_array_elements(p_items)
  loop
    delivery_quantity := nullif(item_payload ->> 'quantity', '')::numeric;
    if delivery_quantity is null or delivery_quantity <= 0 then
      raise exception 'delivery quantity must be positive';
    end if;
    select * into item_row
    from public.order_items
    where organization_id = p_organization_id
      and order_id = p_order_id
      and id = (item_payload ->> 'order_item_id')::uuid
    for update;
    if item_row.id is null
       or item_row.delivered_quantity + delivery_quantity > item_row.quantity then
      raise exception 'invalid or excessive delivery quantity';
    end if;

    insert into public.delivery_items (
      organization_id, delivery_id, order_item_id, quantity,
      lot_number, expiry_date
    )
    values (
      p_organization_id, delivery_id, item_row.id, delivery_quantity,
      nullif(item_payload ->> 'lot_number', ''),
      nullif(item_payload ->> 'expiry_date', '')::date
    );
    update public.order_items
    set delivered_quantity = delivered_quantity + delivery_quantity
    where id = item_row.id;
  end loop;

  select bool_and(delivered_quantity = quantity) into all_delivered
  from public.order_items
  where organization_id = p_organization_id and order_id = p_order_id;

  -- Order delivery state is derived exclusively from the locked quantities
  -- above. The order guard rejects this lifecycle transition unless this
  -- transaction-local capability is set by this atomic RPC.
  perform set_config('app.allow_order_delivery_transition', 'on', true);

  update public.orders
  set status = case when all_delivered then 'delivered'
                    else 'partially_delivered' end,
      delivery_status = case when all_delivered then 'delivered'
                             else 'partially_delivered' end,
      updated_by = auth.uid()
  where id = p_order_id;
  return delivery_id;
end;
$$;

create or replace function public.create_payment_schedule_receivable(
  p_organization_id uuid,
  p_order_id uuid,
  p_due_date date,
  p_amount numeric,
  p_description text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  order_row public.orders;
  schedule_id uuid := extensions.gen_random_uuid();
  next_installment integer;
  scheduled_total numeric;
begin
  if not public.has_permission(p_organization_id, 'payments.write') then
    raise exception 'permission denied';
  end if;
  if p_due_date is null or p_amount is null or p_amount <= 0 then
    raise exception 'invalid payment schedule';
  end if;

  select * into order_row
  from public.orders
  where organization_id = p_organization_id
    and id = p_order_id
    and deleted_at is null
  for update;
  if order_row.id is null
     or order_row.status = 'cancelled'
     or not public.can_read_order(p_organization_id, p_order_id) then
    raise exception 'order not found or permission denied';
  end if;

  select coalesce(sum(amount), 0), coalesce(max(installment_number), 0) + 1
  into scheduled_total, next_installment
  from public.payment_schedules
  where organization_id = p_organization_id
    and order_id = p_order_id
    and status <> 'cancelled';
  if scheduled_total + p_amount > order_row.grand_total then
    raise exception 'payment schedules exceed order total';
  end if;

  insert into public.payment_schedules (
    id, organization_id, order_id, installment_number, description,
    due_date, amount, currency_code, created_by, updated_by
  )
  values (
    schedule_id, p_organization_id, p_order_id, next_installment,
    nullif(btrim(p_description), ''), p_due_date, p_amount,
    order_row.currency_code, auth.uid(), auth.uid()
  );
  insert into public.receivables (
    organization_id, order_id, payment_schedule_id, customer_id,
    due_date, original_amount, outstanding_amount, currency_code,
    created_by, updated_by
  )
  values (
    p_organization_id, p_order_id, schedule_id, order_row.customer_id,
    p_due_date, p_amount, p_amount, order_row.currency_code,
    auth.uid(), auth.uid()
  );
  return schedule_id;
end;
$$;

create or replace function public.mark_quotation_sent(
  p_organization_id uuid,
  p_quotation_id uuid
)
returns public.quotations
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare quote_row public.quotations;
begin
  select * into quote_row from public.quotations
  where organization_id = p_organization_id and id = p_quotation_id
    and deleted_at is null for update;
  if quote_row.id is null or quote_row.status <> 'approved'
     or not public.can_write_quotation(p_organization_id, p_quotation_id) then
    raise exception 'approved quotation not found or permission denied';
  end if;
  perform set_config('app.allow_quote_status_change', 'on', true);
  update public.quotations
  set status = 'sent', updated_by = auth.uid()
  where id = quote_row.id returning * into quote_row;
  return quote_row;
end;
$$;

create or replace function public.record_quotation_response(
  p_organization_id uuid,
  p_quotation_id uuid,
  p_event_type text,
  p_actor_name text default null,
  p_actor_email text default null
)
returns public.quotations
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare quote_row public.quotations;
begin
  if p_event_type not in ('viewed', 'accepted', 'rejected') then
    raise exception 'invalid quotation response';
  end if;
  select * into quote_row from public.quotations
  where organization_id = p_organization_id and id = p_quotation_id
    and deleted_at is null for update;
  if quote_row.id is null
     or quote_row.status not in ('sent', 'viewed')
     or not public.can_write_quotation(p_organization_id, p_quotation_id) then
    raise exception 'sent quotation not found or permission denied';
  end if;
  insert into public.quotation_acceptance_events (
    organization_id, quotation_id, quotation_version_id, event_type,
    actor_name, actor_email
  ) values (
    p_organization_id, quote_row.id, quote_row.current_version_id,
    p_event_type, nullif(btrim(p_actor_name), ''),
    nullif(lower(btrim(p_actor_email)), '')
  );
  perform set_config('app.allow_quote_status_change', 'on', true);
  update public.quotations
  set status = p_event_type,
      accepted_at = case when p_event_type = 'accepted'
                         then statement_timestamp() else accepted_at end,
      rejected_at = case when p_event_type = 'rejected'
                         then statement_timestamp() else rejected_at end,
      updated_by = auth.uid()
  where id = quote_row.id returning * into quote_row;
  return quote_row;
end;
$$;

revoke all on function public.revise_quotation(
  uuid, uuid, jsonb, date, text, numeric, text, text, text
) from public, anon;
revoke all on function public.record_order_delivery(
  uuid, uuid, jsonb, date, text, text, text, text
) from public, anon;
revoke all on function public.create_payment_schedule_receivable(
  uuid, uuid, date, numeric, text
) from public, anon;
revoke all on function public.mark_quotation_sent(uuid, uuid) from public, anon;
revoke all on function public.record_quotation_response(
  uuid, uuid, text, text, text
) from public, anon;

grant execute on function public.revise_quotation(
  uuid, uuid, jsonb, date, text, numeric, text, text, text
) to authenticated;
grant execute on function public.record_order_delivery(
  uuid, uuid, jsonb, date, text, text, text, text
) to authenticated;
grant execute on function public.create_payment_schedule_receivable(
  uuid, uuid, date, numeric, text
) to authenticated;
grant execute on function public.mark_quotation_sent(uuid, uuid) to authenticated;
grant execute on function public.record_quotation_response(
  uuid, uuid, text, text, text
) to authenticated;

commit;
