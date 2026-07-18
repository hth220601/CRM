begin;

create or replace function app_private.entitlement_limit(
  p_organization_id uuid,
  p_metric_key text
)
returns bigint
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  entitlement_enabled boolean;
  plan_limit bigint;
  organization_limit bigint;
begin
  select
    entitlement.enabled,
    entitlement.limit_value
  into entitlement_enabled, plan_limit
  from public.subscriptions subscription
  join public.plans plan
    on plan.id = subscription.plan_id
   and plan.is_active
  left join public.plan_entitlements entitlement
    on entitlement.plan_id = subscription.plan_id
   and entitlement.entitlement_key = p_metric_key
  where subscription.organization_id = p_organization_id
    and subscription.status in ('trialing', 'active', 'past_due')
    and (
      subscription.status <> 'trialing'
      or (
        subscription.trial_ends_at is not null
        and subscription.trial_ends_at > statement_timestamp()
      )
    )
    and (
      subscription.current_period_end is null
      or subscription.current_period_end > statement_timestamp()
    )
  order by subscription.updated_at desc, subscription.id
  limit 1;

  if not found then
    -- Organization creation inserts its first owner before the initial
    -- subscription in the same transaction.
    if exists (
      select 1
      from public.subscriptions subscription
      where subscription.organization_id = p_organization_id
    ) then
      return 0;
    end if;
    return -1;
  end if;

  select usage_limit.hard_limit
  into organization_limit
  from public.usage_limits usage_limit
  where usage_limit.organization_id = p_organization_id
    and usage_limit.metric_key = p_metric_key;

  if found then
    return coalesce(organization_limit, -1);
  end if;
  if not coalesce(entitlement_enabled, false) then
    return 0;
  end if;
  return coalesce(plan_limit, -1);
end;
$$;

create or replace function app_private.enforce_usage_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  metric_key text;
  tenant_id uuid;
  current_quantity bigint := 0;
  quantity_delta bigint := 0;
  hard_limit bigint;
  old_is_counted boolean := false;
  new_is_counted boolean := false;
begin
  if app_private.is_privileged_backend() then
    return new;
  end if;

  tenant_id := new.organization_id;

  case tg_table_name
    when 'memberships' then
      metric_key := 'users';
      new_is_counted := new.status = 'active';
      if tg_op = 'UPDATE' then
        old_is_counted := old.status = 'active';
      end if;
      quantity_delta :=
        new_is_counted::integer - old_is_counted::integer;
    when 'customers' then
      metric_key := 'customers';
      new_is_counted := new.deleted_at is null;
      if tg_op = 'UPDATE' then
        old_is_counted := old.deleted_at is null;
      end if;
      quantity_delta :=
        new_is_counted::integer - old_is_counted::integer;
    when 'attachments' then
      metric_key := 'storage_bytes';
      new_is_counted := new.status in ('pending', 'available', 'quarantined');
      if tg_op = 'UPDATE' then
        old_is_counted :=
          old.status in ('pending', 'available', 'quarantined');
      end if;
      quantity_delta :=
        case when new_is_counted then new.size_bytes else 0 end
        - case when old_is_counted then old.size_bytes else 0 end;
    when 'ai_runs' then
      metric_key := 'ai_requests';
      quantity_delta := 1;
    else
      return new;
  end case;

  if quantity_delta <= 0 then
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(tenant_id::text || ':' || metric_key, 0)
  );
  hard_limit := app_private.entitlement_limit(
    tenant_id,
    metric_key
  );
  if hard_limit < 0 then
    return new;
  end if;

  case metric_key
    when 'users' then
      select count(*)::bigint
      into current_quantity
      from public.memberships membership
      where membership.organization_id = tenant_id
        and membership.status = 'active';
    when 'customers' then
      select count(*)::bigint
      into current_quantity
      from public.customers customer
      where customer.organization_id = tenant_id
        and customer.deleted_at is null;
    when 'storage_bytes' then
      select coalesce(sum(attachment.size_bytes), 0)::bigint
      into current_quantity
      from public.attachments attachment
      where attachment.organization_id = tenant_id
        and attachment.status in ('pending', 'available', 'quarantined');
    when 'ai_requests' then
      select count(*)::bigint
      into current_quantity
      from public.ai_runs run
      where run.organization_id = tenant_id
        and run.started_at >= date_trunc('month', statement_timestamp())
        and run.started_at < date_trunc(
          'month',
          statement_timestamp()
        ) + interval '1 month';
  end case;

  if current_quantity + quantity_delta > hard_limit then
    raise exception 'usage limit exceeded for metric %', metric_key
      using errcode = 'P0001',
            hint = 'Upgrade the plan or reduce current usage.';
  end if;
  return new;
end;
$$;

create or replace function app_private.refresh_usage_counter(
  p_organization_id uuid,
  p_metric_key text
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  quantity_value bigint;
  period_start_value timestamptz;
  period_end_value timestamptz;
begin
  if p_metric_key = 'users' then
    select count(*)::bigint
    into quantity_value
    from public.memberships membership
    where membership.organization_id = p_organization_id
      and membership.status = 'active';
    period_start_value := '1970-01-01 00:00:00+00'::timestamptz;
    period_end_value := null;
  elsif p_metric_key = 'customers' then
    select count(*)::bigint
    into quantity_value
    from public.customers customer
    where customer.organization_id = p_organization_id
      and customer.deleted_at is null;
    period_start_value := '1970-01-01 00:00:00+00'::timestamptz;
    period_end_value := null;
  elsif p_metric_key = 'storage_bytes' then
    select coalesce(sum(attachment.size_bytes), 0)::bigint
    into quantity_value
    from public.attachments attachment
    where attachment.organization_id = p_organization_id
      and attachment.status in ('pending', 'available', 'quarantined');
    period_start_value := '1970-01-01 00:00:00+00'::timestamptz;
    period_end_value := null;
  elsif p_metric_key = 'ai_requests' then
    period_start_value := date_trunc('month', statement_timestamp());
    period_end_value := period_start_value + interval '1 month';
    select count(*)::bigint
    into quantity_value
    from public.ai_runs run
    where run.organization_id = p_organization_id
      and run.started_at >= period_start_value
      and run.started_at < period_end_value;
  else
    raise exception 'unsupported usage metric';
  end if;

  insert into public.usage_counters (
    organization_id,
    metric_key,
    period_start,
    period_end,
    quantity
  )
  values (
    p_organization_id,
    p_metric_key,
    period_start_value,
    period_end_value,
    quantity_value
  )
  on conflict (organization_id, metric_key, period_start) do update
  set period_end = excluded.period_end,
      quantity = excluded.quantity,
      updated_at = statement_timestamp();
end;
$$;

create or replace function app_private.refresh_usage_from_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  tenant_id uuid := case
    when tg_op = 'DELETE' then old.organization_id
    else new.organization_id
  end;
  metric_key text;
begin
  metric_key := case tg_table_name
    when 'memberships' then 'users'
    when 'customers' then 'customers'
    when 'attachments' then 'storage_bytes'
    when 'ai_runs' then 'ai_requests'
  end;
  if metric_key is not null then
    perform app_private.refresh_usage_counter(
      tenant_id,
      metric_key
    );
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists memberships_enforce_usage on public.memberships;
create trigger memberships_enforce_usage
before insert or update of status on public.memberships
for each row execute function app_private.enforce_usage_limit();

drop trigger if exists customers_enforce_usage on public.customers;
create trigger customers_enforce_usage
before insert or update of deleted_at on public.customers
for each row execute function app_private.enforce_usage_limit();

drop trigger if exists attachments_enforce_usage on public.attachments;
create trigger attachments_enforce_usage
before insert or update of status, size_bytes on public.attachments
for each row execute function app_private.enforce_usage_limit();

drop trigger if exists ai_runs_enforce_usage on public.ai_runs;
create trigger ai_runs_enforce_usage
before insert on public.ai_runs
for each row execute function app_private.enforce_usage_limit();

drop trigger if exists memberships_refresh_usage on public.memberships;
create trigger memberships_refresh_usage
after insert or update of status or delete on public.memberships
for each row execute function app_private.refresh_usage_from_trigger();

drop trigger if exists customers_refresh_usage on public.customers;
create trigger customers_refresh_usage
after insert or update of deleted_at or delete on public.customers
for each row execute function app_private.refresh_usage_from_trigger();

drop trigger if exists attachments_refresh_usage on public.attachments;
create trigger attachments_refresh_usage
after insert or update of status, size_bytes or delete on public.attachments
for each row execute function app_private.refresh_usage_from_trigger();

drop trigger if exists ai_runs_refresh_usage on public.ai_runs;
create trigger ai_runs_refresh_usage
after insert or delete on public.ai_runs
for each row execute function app_private.refresh_usage_from_trigger();

do $$
declare
  organization_row record;
begin
  for organization_row in
    select organization.id
    from public.organizations organization
    where organization.deleted_at is null
  loop
    perform app_private.refresh_usage_counter(
      organization_row.id,
      'users'
    );
    perform app_private.refresh_usage_counter(
      organization_row.id,
      'customers'
    );
    perform app_private.refresh_usage_counter(
      organization_row.id,
      'storage_bytes'
    );
    perform app_private.refresh_usage_counter(
      organization_row.id,
      'ai_requests'
    );
  end loop;
end;
$$;

revoke all on function app_private.entitlement_limit(uuid, text)
  from public, anon, authenticated;
revoke all on function app_private.enforce_usage_limit()
  from public, anon, authenticated;
revoke all on function app_private.refresh_usage_counter(uuid, text)
  from public, anon, authenticated;
revoke all on function app_private.refresh_usage_from_trigger()
  from public, anon, authenticated;

commit;
