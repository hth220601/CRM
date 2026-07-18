begin;

-- Keep the report time series aligned with the workspace calendar. Payments are
-- intentionally independent of the order date so cash received in the selected
-- period is counted even when it settles an older order.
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
  v_timezone text;
  v_from_timestamp timestamptz;
  v_to_exclusive_timestamp timestamptz;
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
     or not public.has_permission(p_organization_id, 'reports.read')
     or not public.is_feature_enabled(p_organization_id, 'advanced_reports') then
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

  select os.timezone
    into v_timezone
  from public.organization_settings os
  where os.organization_id = p_organization_id;
  if v_timezone is null then
    raise exception 'organization timezone is not configured';
  end if;
  v_from_timestamp := p_from::timestamp at time zone v_timezone;
  v_to_exclusive_timestamp := (p_to + 1)::timestamp at time zone v_timezone;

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
      (p.received_at at time zone v_timezone)::date,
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
      p.amount * p.exchange_rate,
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
      and p.received_at >= v_from_timestamp
      and p.received_at < v_to_exclusive_timestamp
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
      r.outstanding_amount * o.exchange_rate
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

revoke all on function public.get_sales_report(uuid, date, date, text, uuid, uuid[]) from public, anon;
grant execute on function public.get_sales_report(uuid, date, date, text, uuid, uuid[]) to authenticated;

commit;
