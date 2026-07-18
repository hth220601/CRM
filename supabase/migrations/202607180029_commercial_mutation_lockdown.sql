begin;

create or replace function app_private.guard_order_item()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  target_order_id uuid;
  target_organization_id uuid;
  order_status text;
begin
  if tg_op = 'DELETE' then
    target_order_id := old.order_id;
    target_organization_id := old.organization_id;
  else
    target_order_id := new.order_id;
    target_organization_id := new.organization_id;
  end if;

  select o.status into order_status
  from public.orders o
  where o.id = target_order_id
    and o.organization_id = target_organization_id
  for share;

  if coalesce(order_status, 'missing') <> 'draft' then
    if tg_op = 'UPDATE'
       and current_setting('app.allow_delivery_quantity_update', true) = 'on'
       and (to_jsonb(new) - 'delivered_quantity')
         = (to_jsonb(old) - 'delivered_quantity') then
      return new;
    end if;
    raise exception 'commercial fields of a confirmed order are immutable';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function app_private.guard_order()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  payment_status_is_trusted boolean := coalesce(
    current_setting('app.allow_payment_post', true),
    ''
  ) = 'on';
  delivery_status_is_trusted boolean := coalesce(
    current_setting('app.allow_order_delivery_transition', true),
    ''
  ) = 'on';
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'confirmed orders cannot be deleted';
    end if;
    return old;
  end if;

  -- These two projections are maintained by the atomic payment and delivery
  -- RPCs. They are never caller-editable, including while an order is draft.
  if new.payment_status is distinct from old.payment_status
     and not payment_status_is_trusted then
    raise exception 'order payment status requires the payment posting RPC';
  end if;
  if new.delivery_status is distinct from old.delivery_status
     and not delivery_status_is_trusted then
    raise exception 'order delivery status requires the delivery RPC';
  end if;

  if old.status <> 'draft'
     and not (
       coalesce(
         current_setting('app.allow_customer_merge_relink', true),
         ''
       ) = 'on'
       and (to_jsonb(new) - array[
         'customer_id', 'updated_by', 'updated_at'
       ]) = (to_jsonb(old) - array[
         'customer_id', 'updated_by', 'updated_at'
       ])
     )
     and (to_jsonb(new) - array[
       'status', 'payment_status', 'delivery_status',
       'expected_delivery_date', 'confirmed_at', 'confirmed_by',
       'cancelled_at', 'updated_by', 'updated_at'
     ]) <> (to_jsonb(old) - array[
       'status', 'payment_status', 'delivery_status',
       'expected_delivery_date', 'confirmed_at', 'confirmed_by',
       'cancelled_at', 'updated_by', 'updated_at'
     ]) then
    raise exception 'commercial fields of a confirmed order are immutable';
  end if;

  if new.status is distinct from old.status
     and not (
       (old.status = 'draft' and new.status in ('confirmed', 'cancelled'))
       or (old.status = 'confirmed' and new.status in ('processing', 'cancelled'))
       or (
         old.status = 'processing'
         and new.status in ('partially_delivered', 'delivered', 'cancelled')
       )
       or (
         old.status = 'partially_delivered'
         and new.status in ('delivered', 'cancelled')
       )
       or (old.status = 'delivered' and new.status = 'completed')
     ) then
    raise exception 'invalid order status transition';
  end if;

  if new.status is distinct from old.status
     and new.status in ('partially_delivered', 'delivered')
     and not delivery_status_is_trusted then
    raise exception 'delivery order transitions require the delivery RPC';
  end if;

  if new.status is not distinct from old.status then
    if row(new.confirmed_at, new.confirmed_by, new.cancelled_at)
       is distinct from
       row(old.confirmed_at, old.confirmed_by, old.cancelled_at) then
      raise exception 'order lifecycle timestamps are system managed';
    end if;
  else
    if new.status = 'confirmed' then
      new.confirmed_at := statement_timestamp();
      new.confirmed_by := auth.uid();
    else
      new.confirmed_at := old.confirmed_at;
      new.confirmed_by := old.confirmed_by;
    end if;

    if new.status = 'cancelled' then
      new.cancelled_at := statement_timestamp();
      -- Cancellation is a lifecycle transition handled by this guard, not a
      -- client-authored projection update.
      new.payment_status := 'cancelled';
      new.delivery_status := 'cancelled';
    else
      new.cancelled_at := old.cancelled_at;
    end if;
  end if;
  return new;
end;
$$;

drop policy if exists order_items_order_insert on public.order_items;
drop policy if exists order_items_order_update on public.order_items;
drop policy if exists order_status_history_order_insert on public.order_status_history;
drop policy if exists order_status_history_order_update on public.order_status_history;
drop policy if exists deliveries_order_insert on public.deliveries;
drop policy if exists deliveries_order_update on public.deliveries;
drop policy if exists delivery_items_insert on public.delivery_items;
drop policy if exists payment_schedules_order_insert on public.payment_schedules;
drop policy if exists payment_schedules_order_update on public.payment_schedules;
drop policy if exists receivables_order_insert on public.receivables;
drop policy if exists receivables_order_update on public.receivables;

drop policy if exists approval_requests_quotation_insert on public.approval_requests;
drop policy if exists approval_decisions_insert on public.approval_decisions;
drop policy if exists quotation_send_history_quotation_insert
  on public.quotation_send_history;
drop policy if exists quotation_acceptance_events_quotation_insert
  on public.quotation_acceptance_events;

-- All commercial detail, finance posting, approval and immutable history rows
-- are written through SECURITY DEFINER domain RPCs/triggers. RLS remains the
-- read boundary; explicit privilege revocation adds defense in depth and keeps
-- future permissive policies from accidentally restoring direct mutations.
revoke insert, update, delete on table
  public.quotation_versions,
  public.quotation_items,
  public.quotation_item_cost_snapshots,
  public.approval_requests,
  public.approval_decisions,
  public.quotation_send_history,
  public.quotation_acceptance_events,
  public.order_items,
  public.order_item_cost_snapshots,
  public.order_status_history,
  public.deliveries,
  public.delivery_items,
  public.payment_schedules,
  public.receivables,
  public.payments,
  public.payment_allocations,
  public.reconciliation_events,
  public.revenue_recognition_events
from authenticated;

create or replace function public.record_quotation_send(
  p_organization_id uuid,
  p_quotation_id uuid,
  p_quotation_version_id uuid,
  p_channel text,
  p_recipient text default null,
  p_provider_message_id text default null,
  p_status text default 'sent',
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare created_id uuid;
begin
  if not public.has_permission(p_organization_id, 'quotations.export')
     or not public.is_feature_enabled(p_organization_id, 'exports') then
    raise exception 'quotation export is not entitled';
  end if;
  if not public.can_read_quotation(p_organization_id, p_quotation_id) then
    raise exception 'quotation not found or permission denied';
  end if;
  if p_channel not in ('email', 'download', 'link')
     or p_status not in ('queued', 'sent', 'delivered', 'failed', 'downloaded')
     or p_metadata is null
     or jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'invalid quotation send event';
  end if;
  if not exists (
    select 1 from public.quotation_versions v
    where v.organization_id = p_organization_id
      and v.quotation_id = p_quotation_id
      and v.id = p_quotation_version_id
  ) then
    raise exception 'quotation version does not belong to quotation';
  end if;

  insert into public.quotation_send_history (
    organization_id, quotation_id, quotation_version_id, channel,
    recipient, provider_message_id, status, sent_by, metadata
  )
  values (
    p_organization_id, p_quotation_id, p_quotation_version_id, p_channel,
    nullif(btrim(p_recipient), ''), nullif(btrim(p_provider_message_id), ''),
    p_status, auth.uid(), p_metadata
  )
  returning id into created_id;
  return created_id;
end;
$$;

revoke all on function public.record_quotation_send(
  uuid, uuid, uuid, text, text, text, text, jsonb
) from public, anon;
grant execute on function public.record_quotation_send(
  uuid, uuid, uuid, text, text, text, text, jsonb
) to authenticated;

commit;
