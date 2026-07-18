begin;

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
    else
      return false;
  end case;

  if not public.is_active_member(p_organization_id)
     or not public.has_permission(p_organization_id, mapped_permission_key) then
    return false;
  end if;

  select
    coalesce(pe.enabled, false)
    and (pe.limit_value is null or pe.limit_value > 0)
    and coalesce(ff.enabled, true)
    into feature_enabled
  from public.subscriptions s
  join public.plans p
    on p.id = s.plan_id
   and p.is_active
  left join public.plan_entitlements pe
    on pe.plan_id = s.plan_id
   and pe.entitlement_key = mapped_entitlement_key
  left join public.feature_flags ff
    on ff.organization_id = s.organization_id
   and ff.key = normalized_feature_key
  where s.organization_id = p_organization_id
    and s.status in ('trialing', 'active', 'past_due')
    and (
      s.status <> 'trialing'
      or (
        s.trial_ends_at is not null
        and s.trial_ends_at > statement_timestamp()
      )
    )
    and (
      s.current_period_end is null
      or s.current_period_end > statement_timestamp()
    )
  order by s.updated_at desc, s.id
  limit 1;

  return coalesce(feature_enabled, false);
end;
$$;

revoke all on function public.is_feature_enabled(uuid, text)
  from public, anon;
grant execute on function public.is_feature_enabled(uuid, text)
  to authenticated;

commit;
