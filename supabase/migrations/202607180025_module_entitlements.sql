begin;

insert into public.plan_entitlements (
  plan_id,
  entitlement_key,
  enabled,
  limit_value
)
select
  plan.id,
  entitlement.key,
  entitlement.enabled,
  null
from public.plans plan
join (
  values
    ('free_trial', 'exports', true),
    ('free_trial', 'custom_fields', true),
    ('free_trial', 'advanced_reports', true),
    ('starter', 'exports', true),
    ('starter', 'custom_fields', false),
    ('starter', 'advanced_reports', false),
    ('professional', 'exports', true),
    ('professional', 'custom_fields', true),
    ('professional', 'advanced_reports', true),
    ('enterprise', 'exports', true),
    ('enterprise', 'custom_fields', true),
    ('enterprise', 'advanced_reports', true)
) as entitlement(plan_key, key, enabled)
  on entitlement.plan_key = plan.key
on conflict (plan_id, entitlement_key) do update
set enabled = excluded.enabled,
    limit_value = excluded.limit_value,
    updated_at = statement_timestamp();

create or replace function app_private.seed_organization_feature_flags()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.feature_flags (
    organization_id,
    key,
    enabled,
    created_by,
    updated_by
  )
  select
    new.id,
    feature.key,
    true,
    new.created_by,
    new.created_by
  from (
    values
      ('ai'),
      ('exports'),
      ('custom_fields'),
      ('advanced_reports')
  ) as feature(key)
  on conflict (organization_id, key) do nothing;
  return new;
end;
$$;

drop trigger if exists organizations_seed_feature_flags
  on public.organizations;
create trigger organizations_seed_feature_flags
after insert on public.organizations
for each row execute function app_private.seed_organization_feature_flags();

insert into public.feature_flags (
  organization_id,
  key,
  enabled,
  created_by,
  updated_by
)
select
  organization.id,
  feature.key,
  true,
  organization.created_by,
  organization.created_by
from public.organizations organization
cross join (
  values
    ('ai'),
    ('exports'),
    ('custom_fields'),
    ('advanced_reports')
) as feature(key)
where organization.deleted_at is null
on conflict (organization_id, key) do nothing;

create or replace function public.is_feature_enabled(
  p_organization_id uuid,
  p_feature_key text
)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  normalized_feature_key text := lower(btrim(coalesce(p_feature_key, '')));
  mapped_entitlement_key text;
  mapped_permission_key text;
  feature_enabled boolean := false;
begin
  case normalized_feature_key
    when 'ai' then
      mapped_entitlement_key := 'ai_requests';
      mapped_permission_key := 'ai.use';
    when 'exports' then
      mapped_entitlement_key := 'exports';
      mapped_permission_key := null;
    when 'custom_fields' then
      mapped_entitlement_key := 'custom_fields';
      mapped_permission_key := 'settings.read';
    when 'advanced_reports' then
      mapped_entitlement_key := 'advanced_reports';
      mapped_permission_key := 'reports.read';
    else
      return false;
  end case;

  if not public.is_active_member(p_organization_id) then
    return false;
  end if;
  if normalized_feature_key = 'exports' then
    if not (
      public.has_permission(p_organization_id, 'customers.export')
      or public.has_permission(p_organization_id, 'quotations.export')
      or public.has_permission(p_organization_id, 'reports.export')
    ) then
      return false;
    end if;
  elsif not public.has_permission(
    p_organization_id,
    mapped_permission_key
  ) then
    return false;
  end if;

  select
    coalesce(entitlement.enabled, false)
    and (
      entitlement.limit_value is null
      or entitlement.limit_value > 0
    )
    and coalesce(feature_flag.enabled, true)
  into feature_enabled
  from public.subscriptions subscription
  join public.plans plan
    on plan.id = subscription.plan_id
   and plan.is_active
  left join public.plan_entitlements entitlement
    on entitlement.plan_id = subscription.plan_id
   and entitlement.entitlement_key = mapped_entitlement_key
  left join public.feature_flags feature_flag
    on feature_flag.organization_id = subscription.organization_id
   and feature_flag.key = normalized_feature_key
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

  return coalesce(feature_enabled, false);
end;
$$;

revoke all on function app_private.seed_organization_feature_flags()
  from public, anon, authenticated;
revoke all on function public.is_feature_enabled(uuid, text)
  from public, anon;
grant execute on function public.is_feature_enabled(uuid, text)
  to authenticated;

commit;
