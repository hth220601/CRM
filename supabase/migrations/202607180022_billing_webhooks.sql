begin;

alter table app_private.rate_limit_policies
  drop constraint rate_limit_policies_bucket_check;
alter table app_private.rate_limit_policies
  add constraint rate_limit_policies_bucket_check
  check (
    bucket in ('auth', 'import', 'search', 'ai', 'export', 'billing')
  );

insert into app_private.rate_limit_policies (
  bucket,
  maximum_requests,
  window_seconds
)
values ('billing', 8, 60)
on conflict (bucket) do update
set maximum_requests = excluded.maximum_requests,
    window_seconds = excluded.window_seconds,
    updated_at = statement_timestamp();

create table public.billing_webhook_events (
  id text primary key,
  provider text not null check (provider = 'stripe'),
  organization_id uuid references public.organizations(id) on delete restrict,
  event_type text not null,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'processing'
    check (status in ('processing', 'processed', 'failed')),
  attempts integer not null default 1 check (attempts > 0),
  last_error text,
  received_at timestamptz not null default statement_timestamp(),
  processed_at timestamptz,
  updated_at timestamptz not null default statement_timestamp()
);

create index billing_webhook_events_status_idx
  on public.billing_webhook_events (status, received_at);

alter table public.billing_webhook_events enable row level security;
revoke all on table public.billing_webhook_events from public, anon, authenticated;
grant select, insert, update on table public.billing_webhook_events
  to service_role;

create or replace function public.claim_billing_webhook_event(
  p_event_id text,
  p_event_type text,
  p_payload_hash text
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
     or p_payload_hash !~ '^[0-9a-f]{64}$' then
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
      payload_hash
    )
    values (
      p_event_id,
      'stripe',
      p_event_type,
      p_payload_hash
    );
    return true;
  end if;

  if existing_event.payload_hash <> p_payload_hash
     or existing_event.event_type <> p_event_type then
    raise exception 'billing webhook event identity mismatch';
  end if;
  if existing_event.status in ('processing', 'processed') then
    return false;
  end if;

  update public.billing_webhook_events
  set status = 'processing',
      attempts = attempts + 1,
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
  set organization_id = coalesce(
        p_organization_id,
        organization_id
      ),
      status = case when p_succeeded then 'processed' else 'failed' end,
      processed_at = case
        when p_succeeded then statement_timestamp()
        else null
      end,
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

revoke all on function public.claim_billing_webhook_event(text, text, text)
  from public, anon, authenticated;
grant execute on function public.claim_billing_webhook_event(text, text, text)
  to service_role;

revoke all on function public.complete_billing_webhook_event(
  text, boolean, uuid, text
) from public, anon, authenticated;
grant execute on function public.complete_billing_webhook_event(
  text, boolean, uuid, text
) to service_role;

commit;
