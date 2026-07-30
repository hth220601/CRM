begin;

create or replace function public.update_customer_tax_policy(
  p_organization_id uuid,
  p_require_business boolean,
  p_require_individual boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  before_policy jsonb;
  after_policy jsonb;
begin
  if not public.has_permission(p_organization_id, 'organization.manage') then
    raise exception 'permission denied';
  end if;

  select jsonb_build_object(
    'require_tax_code_for_business_customer',
    settings.require_tax_code_for_business_customer,
    'require_tax_code_for_individual_customer',
    settings.require_tax_code_for_individual_customer
  )
    into before_policy
  from public.organization_settings settings
  where settings.organization_id = p_organization_id
  for update;

  if before_policy is null then
    raise exception 'organization settings not found';
  end if;

  update public.organization_settings
  set require_tax_code_for_business_customer = coalesce(
        p_require_business,
        true
      ),
      require_tax_code_for_individual_customer = coalesce(
        p_require_individual,
        false
      ),
      updated_by = auth.uid()
  where organization_id = p_organization_id;

  after_policy := jsonb_build_object(
    'require_tax_code_for_business_customer',
    coalesce(p_require_business, true),
    'require_tax_code_for_individual_customer',
    coalesce(p_require_individual, false)
  );

  perform public.write_audit_event(
    p_organization_id,
    'organization_change',
    'organization_settings',
    p_organization_id,
    jsonb_build_object(
      'before', before_policy,
      'after', after_policy
    ),
    null,
    jsonb_build_object('source', 'update_customer_tax_policy')
  );
end;
$$;

revoke all on function public.update_customer_tax_policy(uuid, boolean, boolean)
  from public, anon;
grant execute on function public.update_customer_tax_policy(uuid, boolean, boolean)
  to authenticated;

commit;
