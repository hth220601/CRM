begin;

-- Subscription state and effective quotas are provider/platform-owned data.
-- A tenant owner may start Checkout or open the Billing Portal, but their
-- authenticated JWT must never be able to grant itself another plan or remove
-- hard limits directly through PostgREST.
revoke insert, update, delete on table public.subscriptions
  from authenticated;
revoke insert, update, delete on table public.usage_limits
  from authenticated;
revoke insert, update, delete on table public.usage_counters
  from authenticated;

grant select, insert, update, delete on table public.subscriptions
  to service_role;
grant select, insert, update, delete on table public.usage_limits
  to service_role;
grant select, insert, update, delete on table public.usage_counters
  to service_role;

drop policy if exists subscriptions_update on public.subscriptions;
drop policy if exists usage_limits_insert on public.usage_limits;
drop policy if exists usage_limits_update on public.usage_limits;
drop policy if exists usage_counters_insert on public.usage_counters;
drop policy if exists usage_counters_update on public.usage_counters;

commit;
