begin;

alter table public.billing_webhook_events
  add column provider_event_created_at timestamptz,
  add column lease_until timestamptz;

alter table public.subscriptions
  add column last_provider_event_created_at timestamptz,
  add column last_provider_event_id text;

create or replace function app_private.guard_subscription_event_order()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if old.last_provider_event_created_at is null then
    return new;
  end if;
  if new.last_provider_event_created_at is null then
    new.last_provider_event_created_at := old.last_provider_event_created_at;
    new.last_provider_event_id := old.last_provider_event_id;
    return new;
  end if;
  if (
    new.last_provider_event_created_at,
    coalesce(new.last_provider_event_id, '')
  ) <= (
    old.last_provider_event_created_at,
    coalesce(old.last_provider_event_id, '')
  ) then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists subscriptions_event_order_guard
  on public.subscriptions;
create trigger subscriptions_event_order_guard
before update on public.subscriptions
for each row execute function app_private.guard_subscription_event_order();

create or replace function public.claim_billing_webhook_event(
  p_event_id text,
  p_event_type text,
  p_payload_hash text,
  p_provider_event_created_at timestamptz
)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  existing_event public.billing_webhook_events;
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;
  if p_event_id is null
     or p_event_id !~ '^evt_[A-Za-z0-9]+$'
     or p_event_type is null
     or p_event_type !~ '^[a-z][a-z0-9_.]{1,127}$'
     or p_payload_hash !~ '^[0-9a-f]{64}$'
     or p_provider_event_created_at is null
     or p_provider_event_created_at > statement_timestamp() + interval '10 minutes'
     or p_provider_event_created_at < statement_timestamp() - interval '2 years' then
    raise exception 'invalid billing webhook envelope';
  end if;

  select *
    into existing_event
  from public.billing_webhook_events
  where id = p_event_id
  for update;

  if existing_event.id is null then
    insert into public.billing_webhook_events (
      id,
      provider,
      event_type,
      payload_hash,
      provider_event_created_at,
      lease_until
    )
    values (
      p_event_id,
      'stripe',
      p_event_type,
      p_payload_hash,
      p_provider_event_created_at,
      statement_timestamp() + interval '5 minutes'
    );
    return true;
  end if;

  if existing_event.payload_hash <> p_payload_hash
     or existing_event.event_type <> p_event_type
     or existing_event.provider_event_created_at
        is distinct from p_provider_event_created_at then
    raise exception 'billing webhook event identity mismatch';
  end if;
  if existing_event.status = 'processed' then
    return false;
  end if;
  if existing_event.status = 'processing'
     and existing_event.lease_until > statement_timestamp() then
    return false;
  end if;

  update public.billing_webhook_events
  set status = 'processing',
      attempts = attempts + 1,
      lease_until = statement_timestamp() + interval '5 minutes',
      last_error = null,
      updated_at = statement_timestamp()
  where id = p_event_id;
  return true;
end;
$$;

create or replace function public.complete_billing_webhook_event(
  p_event_id text,
  p_succeeded boolean,
  p_organization_id uuid default null,
  p_error text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;

  update public.billing_webhook_events
  set organization_id = coalesce(p_organization_id, organization_id),
      status = case when p_succeeded then 'processed' else 'failed' end,
      processed_at = case
        when p_succeeded then statement_timestamp()
        else null
      end,
      lease_until = null,
      last_error = case
        when p_succeeded then null
        else left(coalesce(nullif(btrim(p_error), ''), 'processing_failed'), 500)
      end,
      updated_at = statement_timestamp()
  where id = p_event_id;

  if not found then
    raise exception 'billing webhook event not found';
  end if;
end;
$$;

revoke all on function public.claim_billing_webhook_event(
  text, text, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.claim_billing_webhook_event(
  text, text, text, timestamptz
) to service_role;

drop function if exists public.claim_billing_webhook_event(text, text, text);

revoke all on function app_private.guard_subscription_event_order()
  from public, anon, authenticated;

commit;
