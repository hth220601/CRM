begin;

create unique index if not exists sales_targets_dimension_period_unique
  on public.sales_targets (
    organization_id,
    period_type,
    period_start,
    period_end,
    coalesce(membership_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(brand_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(product_category_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  where deleted_at is null and department_id is null;

create or replace function public.get_advanced_report(
  p_organization_id uuid,
  p_from date,
  p_to date,
  p_dimension text default 'month',
  p_filters jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_dimension text := lower(btrim(coalesce(p_dimension, 'month')));
  v_owner_id uuid := nullif(p_filters ->> 'ownerId', '')::uuid;
  v_team_id uuid := nullif(p_filters ->> 'teamId', '')::uuid;
  v_customer_id uuid := nullif(p_filters ->> 'customerId', '')::uuid;
  v_product_id uuid := nullif(p_filters ->> 'productId', '')::uuid;
  v_brand_id uuid := nullif(p_filters ->> 'brandId', '')::uuid;
  v_category_id uuid := nullif(p_filters ->> 'categoryId', '')::uuid;
  v_province text := nullif(btrim(p_filters ->> 'province'), '');
  v_inactive_days integer := least(greatest(coalesce((p_filters ->> 'inactiveDays')::integer, 90), 30), 730);
  v_timezone text;
  v_from_timestamp timestamptz;
  v_to_exclusive_timestamp timestamptz;
  v_result jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid report date range';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'report date range cannot exceed 3660 days';
  end if;
  if v_dimension not in (
    'month', 'quarter', 'year', 'owner', 'team', 'customer',
    'product', 'brand', 'category', 'province'
  ) then
    raise exception 'unsupported report dimension';
  end if;
  if not public.is_active_member(p_organization_id)
     or not public.has_permission(p_organization_id, 'reports.read')
     or not public.is_feature_enabled(p_organization_id, 'advanced_reports') then
    raise exception 'permission denied';
  end if;

  select os.timezone
    into v_timezone
  from public.organization_settings os
  where os.organization_id = p_organization_id;
  if v_timezone is null then
    raise exception 'organization timezone is not configured';
  end if;
  v_from_timestamp := p_from::timestamp at time zone v_timezone;
  v_to_exclusive_timestamp := (p_to + 1)::timestamp at time zone v_timezone;

  with eligible_orders as (
    select
      o.*,
      c.name as customer_name,
      coalesce(c.province, 'Chưa xác định') as province_name,
      coalesce(nullif(btrim(pr.display_name), ''), 'Chưa phân công') as owner_name,
      coalesce(t.name, 'Chưa phân đội') as team_name
    from public.orders o
    join public.customers c
      on c.organization_id = o.organization_id and c.id = o.customer_id
    left join public.memberships m
      on m.organization_id = o.organization_id and m.id = o.owner_membership_id
    left join public.profiles pr on pr.id = m.user_id
    left join public.teams t
      on t.organization_id = o.organization_id and t.id = o.team_id
    where o.organization_id = p_organization_id
      and o.deleted_at is null
      and o.status <> 'cancelled'
      and public.can_read_order(o.organization_id, o.id)
      and (v_owner_id is null or o.owner_membership_id = v_owner_id)
      and (v_team_id is null or o.team_id = v_team_id)
      and (v_customer_id is null or o.customer_id = v_customer_id)
      and (v_province is null or lower(c.province) = lower(v_province))
      and (
        (v_product_id is null and v_brand_id is null and v_category_id is null)
        or exists (
          select 1
          from public.order_items oi
          left join public.products p
            on p.organization_id = oi.organization_id and p.id = oi.product_id
          where oi.organization_id = o.organization_id
            and oi.order_id = o.id
            and (v_product_id is null or oi.product_id = v_product_id)
            and (v_brand_id is null or p.brand_id = v_brand_id)
            and (v_category_id is null or p.category_id = v_category_id)
        )
      )
  ),
  orders_period as (
    select * from eligible_orders where order_date between p_from and p_to
  ),
  order_item_facts as (
    select
      eo.id as order_id,
      eo.order_date,
      oi.product_id,
      coalesce(p.name, oi.product_name_snapshot, 'Khác') as product_name,
      p.brand_id,
      coalesce(b.name, nullif(oi.brand_snapshot, ''), 'Chưa xác định') as brand_name,
      p.category_id,
      coalesce(pc.name, 'Chưa phân loại') as category_name,
      (oi.gross_amount * eo.exchange_rate)::numeric as amount
    from orders_period eo
    join public.order_items oi
      on oi.organization_id = eo.organization_id and oi.order_id = eo.id
    left join public.products p
      on p.organization_id = oi.organization_id and p.id = oi.product_id
    left join public.brands b
      on b.organization_id = p.organization_id and b.id = p.brand_id
    left join public.product_categories pc
      on pc.organization_id = p.organization_id and pc.id = p.category_id
    where (v_product_id is null or oi.product_id = v_product_id)
      and (v_brand_id is null or p.brand_id = v_brand_id)
      and (v_category_id is null or p.category_id = v_category_id)
  ),
  eligible_opportunities as (
    select o.*, ps.name as stage_name, ps.stage_type, ps.color, ps.sort_order
    from public.opportunities o
    join public.pipeline_stages ps
      on ps.organization_id = o.organization_id and ps.id = o.stage_id
    join public.customers c
      on c.organization_id = o.organization_id and c.id = o.customer_id
    where o.organization_id = p_organization_id
      and o.deleted_at is null
      and public.can_read_opportunity(o.organization_id, o.id)
      and (v_owner_id is null or o.owner_membership_id = v_owner_id)
      and (v_team_id is null or o.team_id = v_team_id)
      and (v_customer_id is null or o.customer_id = v_customer_id)
      and (v_province is null or lower(c.province) = lower(v_province))
      and (
        (v_product_id is null and v_brand_id is null and v_category_id is null)
        or exists (
          select 1
          from public.opportunity_products op
          left join public.products p
            on p.organization_id = op.organization_id and p.id = op.product_id
          where op.organization_id = o.organization_id
            and op.opportunity_id = o.id
            and (v_product_id is null or op.product_id = v_product_id)
            and (v_brand_id is null or p.brand_id = v_brand_id)
            and (v_category_id is null or p.category_id = v_category_id)
        )
      )
  ),
  pipeline_period as (
    select *
    from eligible_opportunities
    where stage_type = 'open'
      and coalesce(expected_close_date, created_at::date) between p_from and p_to
  ),
  closed_opportunities as (
    select *
    from eligible_opportunities
    where stage_type in ('won', 'lost')
      and closed_at >= v_from_timestamp
      and closed_at < v_to_exclusive_timestamp
  ),
  quotes_period as (
    select q.id, q.status, v.base_currency_total
    from public.quotations q
    join public.quotation_versions v
      on v.organization_id = q.organization_id and v.id = q.current_version_id
    join public.customers c
      on c.organization_id = q.organization_id and c.id = q.customer_id
    where q.organization_id = p_organization_id
      and q.deleted_at is null
      and v.issue_date between p_from and p_to
      and public.can_read_quotation(q.organization_id, q.id)
      and (v_owner_id is null or q.owner_membership_id = v_owner_id)
      and (v_team_id is null or q.team_id = v_team_id)
      and (v_customer_id is null or q.customer_id = v_customer_id)
      and (v_province is null or lower(c.province) = lower(v_province))
      and (
        (v_product_id is null and v_brand_id is null and v_category_id is null)
        or exists (
          select 1
          from public.quotation_items qi
          left join public.products p
            on p.organization_id = qi.organization_id and p.id = qi.product_id
          where qi.organization_id = q.organization_id
            and qi.quotation_version_id = v.id
            and (v_product_id is null or qi.product_id = v_product_id)
            and (v_brand_id is null or p.brand_id = v_brand_id)
            and (v_category_id is null or p.category_id = v_category_id)
        )
      )
  ),
  activities_period as (
    select
      a.*,
      coalesce(nullif(btrim(pr.display_name), ''), 'Chưa xác định') as owner_name
    from public.activities a
    left join public.memberships m
      on m.organization_id = a.organization_id and m.id = a.owner_membership_id
    left join public.profiles pr on pr.id = m.user_id
    where a.organization_id = p_organization_id
      and a.deleted_at is null
      and public.can_read_activity(a.organization_id, a.id)
      and (coalesce(a.starts_at, a.created_at) at time zone v_timezone)::date between p_from and p_to
      and (v_owner_id is null or a.owner_membership_id = v_owner_id)
      and (v_team_id is null or a.team_id = v_team_id)
      and (v_customer_id is null or a.customer_id = v_customer_id)
  ),
  customer_scope as (
    select c.*
    from public.customers c
    where c.organization_id = p_organization_id
      and c.deleted_at is null
      and public.can_read_customer(c.organization_id, c.id)
      and (v_owner_id is null or c.owner_membership_id = v_owner_id)
      and (v_team_id is null or c.team_id = v_team_id)
      and (v_customer_id is null or c.id = v_customer_id)
      and (v_province is null or lower(c.province) = lower(v_province))
  ),
  non_product_dimensions as (
    select
      case v_dimension
        when 'month' then to_char(o.order_date, 'YYYY-MM')
        when 'quarter' then to_char(o.order_date, 'YYYY') || '-Q' || extract(quarter from o.order_date)::integer
        when 'year' then to_char(o.order_date, 'YYYY')
        when 'owner' then o.owner_membership_id::text
        when 'team' then coalesce(o.team_id::text, 'unassigned')
        when 'customer' then o.customer_id::text
        when 'province' then lower(o.province_name)
      end as bucket_key,
      case v_dimension
        when 'month' then to_char(o.order_date, 'MM/YYYY')
        when 'quarter' then 'Q' || extract(quarter from o.order_date)::integer || '/' || to_char(o.order_date, 'YYYY')
        when 'year' then to_char(o.order_date, 'YYYY')
        when 'owner' then o.owner_name
        when 'team' then o.team_name
        when 'customer' then o.customer_name
        when 'province' then o.province_name
      end as label,
      count(*)::bigint as orders,
      coalesce(sum(o.base_currency_total), 0)::numeric as amount
    from orders_period o
    where v_dimension not in ('product', 'brand', 'category')
    group by 1, 2
  ),
  product_dimensions as (
    select
      case v_dimension
        when 'product' then coalesce(f.product_id::text, f.product_name)
        when 'brand' then coalesce(f.brand_id::text, lower(f.brand_name))
        when 'category' then coalesce(f.category_id::text, lower(f.category_name))
      end as bucket_key,
      case v_dimension
        when 'product' then f.product_name
        when 'brand' then f.brand_name
        when 'category' then f.category_name
      end as label,
      count(distinct f.order_id)::bigint as orders,
      coalesce(sum(f.amount), 0)::numeric as amount
    from order_item_facts f
    where v_dimension in ('product', 'brand', 'category')
    group by 1, 2
  ),
  repeat_customers as (
    select customer_id
    from orders_period
    group by customer_id
    having count(*) >= 2
  ),
  aging as (
    select
      case
        when r.due_date > p_to then 'not_due'
        when p_to - r.due_date <= 30 then 'days_1_30'
        when p_to - r.due_date <= 60 then 'days_31_60'
        when p_to - r.due_date <= 90 then 'days_61_90'
        else 'days_90_plus'
      end as bucket,
      sum(r.outstanding_amount * eo.exchange_rate)::numeric as amount,
      count(*)::bigint as invoices
    from public.receivables r
    join eligible_orders eo
      on eo.organization_id = r.organization_id and eo.id = r.order_id
    where r.organization_id = p_organization_id
      and r.status in ('open', 'partially_paid')
    group by 1
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'orders', (select count(*) from orders_period),
      'orderValue', coalesce((select sum(base_currency_total) from orders_period), 0),
      'recognizedRevenue', coalesce((
        select sum(case when e.reversal_of_event_id is null then e.amount else -e.amount end)
        from public.revenue_recognition_events e
        join eligible_orders eo on eo.organization_id = e.organization_id and eo.id = e.order_id
        where e.recognition_date between p_from and p_to
      ), 0),
      'collected', coalesce((
        select sum(p.amount * p.exchange_rate)
        from public.payments p
        where p.organization_id = p_organization_id
          and p.status = 'posted'
          and p.received_at >= v_from_timestamp
          and p.received_at < v_to_exclusive_timestamp
          and exists (select 1 from customer_scope cs where cs.id = p.customer_id)
          and (
            (v_product_id is null and v_brand_id is null and v_category_id is null)
            or exists (select 1 from eligible_orders eo where eo.customer_id = p.customer_id)
          )
      ), 0),
      'receivable', coalesce((select sum(amount) from aging), 0),
      'pipeline', coalesce((select sum(expected_value) from pipeline_period), 0),
      'weightedForecast', coalesce((select sum(weighted_value) from pipeline_period), 0),
      'conversionRate', coalesce((
        select round(100.0 * count(*) filter (where stage_type = 'won') / nullif(count(*), 0), 2)
        from closed_opportunities
      ), 0),
      'quoteAcceptanceRate', coalesce((
        select round(100.0 * count(*) filter (where status = 'accepted') /
          nullif(count(*) filter (where status in ('accepted', 'rejected', 'expired')), 0), 2)
        from quotes_period
      ), 0),
      'newCustomers', (select count(*) from customer_scope where (created_at at time zone v_timezone)::date between p_from and p_to),
      'repeatCustomers', (select count(*) from repeat_customers),
      'inactiveCustomers', (select count(*) from customer_scope where status <> 'inactive' and coalesce(last_interaction_at, last_purchase_at, created_at) < (p_to - v_inactive_days)::timestamptz),
      'completedActivities', (select count(*) from activities_period where status = 'completed'),
      'overdueActivities', (select count(*) from activities_period where status in ('open', 'in_progress') and due_at < statement_timestamp())
    ),
    'dimensionRows', coalesce((
      select jsonb_agg(jsonb_build_object('key', d.bucket_key, 'label', d.label, 'orders', d.orders, 'amount', d.amount) order by d.amount desc)
      from (
        select * from non_product_dimensions
        union all
        select * from product_dimensions
      ) d
    ), '[]'::jsonb),
    'pipeline', coalesce((
      select jsonb_agg(jsonb_build_object('label', x.stage_name, 'count', x.item_count, 'amount', x.amount, 'weighted', x.weighted, 'color', x.color) order by x.sort_order)
      from (
        select stage_name, min(color) as color, min(sort_order) as sort_order, count(*)::bigint as item_count,
          sum(expected_value)::numeric as amount, sum(weighted_value)::numeric as weighted
        from pipeline_period group by stage_id, stage_name
      ) x
    ), '[]'::jsonb),
    'lostReasons', coalesce((
      select jsonb_agg(jsonb_build_object('label', x.reason, 'count', x.item_count, 'amount', x.amount) order by x.item_count desc, x.amount desc)
      from (
        select coalesce(nullif(btrim(outcome_reason), ''), 'Không nêu lý do') as reason,
          count(*)::bigint as item_count, sum(expected_value)::numeric as amount
        from closed_opportunities where stage_type = 'lost'
        group by 1 limit 12
      ) x
    ), '[]'::jsonb),
    'activities', coalesce((
      select jsonb_agg(jsonb_build_object('label', x.owner_name, 'completed', x.completed, 'open', x.open_count, 'overdue', x.overdue) order by x.completed desc, x.open_count desc)
      from (
        select owner_name,
          count(*) filter (where status = 'completed')::bigint as completed,
          count(*) filter (where status in ('open', 'in_progress'))::bigint as open_count,
          count(*) filter (where status in ('open', 'in_progress') and due_at < statement_timestamp())::bigint as overdue
        from activities_period group by owner_membership_id, owner_name limit 20
      ) x
    ), '[]'::jsonb),
    'receivables', coalesce((
      select jsonb_agg(jsonb_build_object('key', bucket, 'amount', amount, 'count', invoices) order by
        case bucket when 'not_due' then 0 when 'days_1_30' then 1 when 'days_31_60' then 2 when 'days_61_90' then 3 else 4 end)
      from aging
    ), '[]'::jsonb)
  ) into v_result;

  return coalesce(v_result, '{}'::jsonb);
end;
$$;

create or replace function public.get_sales_target_performance(
  p_organization_id uuid,
  p_from date,
  p_to date
)
returns table (
  id uuid,
  target_type text,
  target_id uuid,
  target_name text,
  period_type text,
  period_start date,
  period_end date,
  target_amount numeric,
  currency_code text,
  actual_amount numeric,
  forecast_amount numeric,
  achievement_percentage numeric,
  remaining_amount numeric
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid report date range';
  end if;
  if not public.is_active_member(p_organization_id)
     or not public.has_permission(p_organization_id, 'reports.read')
     or not public.is_feature_enabled(p_organization_id, 'advanced_reports') then
    raise exception 'permission denied';
  end if;

  return query
  with targets as (
    select
      st.*,
      case
        when st.membership_id is not null then 'employee'
        when st.team_id is not null then 'team'
        when st.product_id is not null then 'product'
        when st.brand_id is not null then 'brand'
        else 'category'
      end as resolved_type,
      coalesce(st.membership_id, st.team_id, st.product_id, st.brand_id, st.product_category_id) as resolved_id,
      coalesce(nullif(btrim(pr.display_name), ''), tm.name, p.name, b.name, pc.name, 'Không xác định') as resolved_name
    from public.sales_targets st
    left join public.memberships m
      on m.organization_id = st.organization_id and m.id = st.membership_id
    left join public.profiles pr on pr.id = m.user_id
    left join public.teams tm
      on tm.organization_id = st.organization_id and tm.id = st.team_id
    left join public.products p
      on p.organization_id = st.organization_id and p.id = st.product_id
    left join public.brands b
      on b.organization_id = st.organization_id and b.id = st.brand_id
    left join public.product_categories pc
      on pc.organization_id = st.organization_id and pc.id = st.product_category_id
    where st.organization_id = p_organization_id
      and st.deleted_at is null
      and st.department_id is null
      and st.period_start <= p_to
      and st.period_end >= p_from
  ),
  performance as (
    select
      t.*,
      case
        when t.resolved_type in ('employee', 'team') then coalesce((
          select sum(o.base_currency_total)
          from public.orders o
          where o.organization_id = t.organization_id
            and o.deleted_at is null and o.status <> 'cancelled'
            and o.order_date between t.period_start and t.period_end
            and public.can_read_order(o.organization_id, o.id)
            and (t.resolved_type <> 'employee' or o.owner_membership_id = t.membership_id)
            and (t.resolved_type <> 'team' or o.team_id = t.team_id)
        ), 0)
        else coalesce((
          select sum(oi.gross_amount * o.exchange_rate)
          from public.orders o
          join public.order_items oi
            on oi.organization_id = o.organization_id and oi.order_id = o.id
          left join public.products px
            on px.organization_id = oi.organization_id and px.id = oi.product_id
          where o.organization_id = t.organization_id
            and o.deleted_at is null and o.status <> 'cancelled'
            and o.order_date between t.period_start and t.period_end
            and public.can_read_order(o.organization_id, o.id)
            and (t.resolved_type <> 'product' or oi.product_id = t.product_id)
            and (t.resolved_type <> 'brand' or px.brand_id = t.brand_id)
            and (t.resolved_type <> 'category' or px.category_id = t.product_category_id)
        ), 0)
      end::numeric as actual_value,
      case
        when t.resolved_type in ('employee', 'team') then coalesce((
          select sum(o.weighted_value)
          from public.opportunities o
          join public.pipeline_stages ps
            on ps.organization_id = o.organization_id and ps.id = o.stage_id
          where o.organization_id = t.organization_id
            and o.deleted_at is null and ps.stage_type = 'open'
            and o.expected_close_date between t.period_start and t.period_end
            and public.can_read_opportunity(o.organization_id, o.id)
            and (t.resolved_type <> 'employee' or o.owner_membership_id = t.membership_id)
            and (t.resolved_type <> 'team' or o.team_id = t.team_id)
        ), 0)
        else coalesce((
          select sum(coalesce(op.estimated_unit_price, 0) * op.quantity * o.probability / 100)
          from public.opportunities o
          join public.pipeline_stages ps
            on ps.organization_id = o.organization_id and ps.id = o.stage_id
          join public.opportunity_products op
            on op.organization_id = o.organization_id and op.opportunity_id = o.id
          left join public.products px
            on px.organization_id = op.organization_id and px.id = op.product_id
          where o.organization_id = t.organization_id
            and o.deleted_at is null and ps.stage_type = 'open'
            and o.expected_close_date between t.period_start and t.period_end
            and public.can_read_opportunity(o.organization_id, o.id)
            and (t.resolved_type <> 'product' or op.product_id = t.product_id)
            and (t.resolved_type <> 'brand' or px.brand_id = t.brand_id)
            and (t.resolved_type <> 'category' or px.category_id = t.product_category_id)
        ), 0)
      end::numeric as pipeline_value
    from targets t
  )
  select
    p.id,
    p.resolved_type,
    p.resolved_id,
    p.resolved_name,
    p.period_type,
    p.period_start,
    p.period_end,
    p.target_amount,
    p.currency_code,
    p.actual_value,
    p.actual_value + p.pipeline_value,
    case when p.target_amount = 0 then 0 else round(p.actual_value * 100 / p.target_amount, 2) end,
    greatest(p.target_amount - p.actual_value, 0)
  from performance p
  order by p.period_start desc, p.resolved_type, p.resolved_name;
end;
$$;

revoke all on function public.get_advanced_report(uuid, date, date, text, jsonb) from public, anon;
grant execute on function public.get_advanced_report(uuid, date, date, text, jsonb) to authenticated;
revoke all on function public.get_sales_target_performance(uuid, date, date) from public, anon;
grant execute on function public.get_sales_target_performance(uuid, date, date) to authenticated;

commit;
