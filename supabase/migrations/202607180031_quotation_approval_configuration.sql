begin;

create or replace function public.upsert_quotation_approval_rule(
  p_organization_id uuid,
  p_rule_id uuid,
  p_payload jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_rule_id uuid := p_rule_id;
  v_is_new boolean := p_rule_id is null;
  v_name text;
  v_minimum_discount numeric(7,4);
  v_maximum_margin numeric(9,4);
  v_minimum_total numeric(20,4);
  v_currency_code text;
  v_priority integer;
  v_is_active boolean;
  v_steps jsonb;
  v_step record;
  v_approver_type text;
  v_approver_id uuid;
  v_required_approvals integer;
  v_available_approvers integer;
begin
  if not public.has_permission(p_organization_id, 'settings.manage') then
    raise exception 'permission denied';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'approval rule payload must be an object';
  end if;
  if octet_length(p_payload::text) > 65536 then
    raise exception 'approval rule payload exceeds 64 KiB';
  end if;
  if exists (
    select 1
    from jsonb_object_keys(p_payload) payload_key
    where not (payload_key = any(array[
      'name',
      'minimum_discount_percentage',
      'maximum_margin_percentage',
      'minimum_total',
      'currency_code',
      'priority',
      'is_active',
      'steps'
    ]))
  ) then
    raise exception 'approval rule payload contains unsupported fields';
  end if;

  perform 1
  from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'organization not found';
  end if;

  v_name := nullif(btrim(p_payload->>'name'), '');
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 160 then
    raise exception 'approval rule name must contain 2 to 160 characters';
  end if;

  begin
    v_minimum_discount := nullif(btrim(p_payload->>'minimum_discount_percentage'), '')::numeric;
    v_maximum_margin := nullif(btrim(p_payload->>'maximum_margin_percentage'), '')::numeric;
    v_minimum_total := nullif(btrim(p_payload->>'minimum_total'), '')::numeric;
    v_priority := coalesce(nullif(btrim(p_payload->>'priority'), '')::integer, 0);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'approval rule thresholds must be valid numbers';
  end;

  if v_minimum_discount is not null
     and (v_minimum_discount < 0 or v_minimum_discount > 100) then
    raise exception 'minimum discount percentage must be between 0 and 100';
  end if;
  if v_maximum_margin is not null
     and (v_maximum_margin < -1000 or v_maximum_margin > 1000) then
    raise exception 'maximum margin percentage must be between -1000 and 1000';
  end if;
  if v_minimum_total is not null and v_minimum_total < 0 then
    raise exception 'minimum total must not be negative';
  end if;
  if v_priority < -10000 or v_priority > 10000 then
    raise exception 'priority must be between -10000 and 10000';
  end if;

  v_currency_code := upper(nullif(btrim(p_payload->>'currency_code'), ''));
  if v_currency_code is not null and v_currency_code !~ '^[A-Z]{3}$' then
    raise exception 'currency code must contain exactly three letters';
  end if;

  if p_payload ? 'is_active' then
    if jsonb_typeof(p_payload->'is_active') <> 'boolean' then
      raise exception 'is_active must be a boolean';
    end if;
    v_is_active := (p_payload->>'is_active')::boolean;
  else
    v_is_active := true;
  end if;

  v_steps := p_payload->'steps';
  if v_steps is null
     or jsonb_typeof(v_steps) <> 'array'
     or jsonb_array_length(v_steps) < 1
     or jsonb_array_length(v_steps) > 10 then
    raise exception 'an approval rule must contain between 1 and 10 steps';
  end if;

  if v_rule_id is not null then
    perform 1
    from public.approval_rules
    where organization_id = p_organization_id
      and id = v_rule_id
      and deleted_at is null
    for update;
    if not found then
      raise exception 'approval rule not found';
    end if;

    perform 1
    from public.approval_requests
    where organization_id = p_organization_id
      and approval_rule_id = v_rule_id
      and status = 'pending'
    for update;
    if found then
      raise exception 'approval rule cannot be changed while requests are pending';
    end if;
  end if;

  for v_step in
    select value, ordinality::integer as step_number
    from jsonb_array_elements(v_steps) with ordinality
  loop
    if jsonb_typeof(v_step.value) <> 'object' then
      raise exception 'approval step must be an object';
    end if;
    if exists (
      select 1
      from jsonb_object_keys(v_step.value) step_key
      where not (step_key = any(array[
        'approver_type',
        'approver_id',
        'required_approvals'
      ]))
    ) then
      raise exception 'approval step contains unsupported fields';
    end if;
    v_approver_type := v_step.value->>'approver_type';
    if v_approver_type not in ('role', 'membership') then
      raise exception 'approval step approver_type is invalid';
    end if;
    begin
      v_approver_id := (v_step.value->>'approver_id')::uuid;
      v_required_approvals := coalesce(
        nullif(btrim(v_step.value->>'required_approvals'), '')::integer,
        1
      );
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'approval step contains an invalid approver or approval count';
    end;
    if v_required_approvals < 1 or v_required_approvals > 50 then
      raise exception 'required approvals must be between 1 and 50';
    end if;

    if v_approver_type = 'role' then
      if not exists (
        select 1
        from public.roles r
        join public.role_permissions rp
          on rp.organization_id = r.organization_id
         and rp.role_id = r.id
        join public.permissions p on p.id = rp.permission_id
        where r.organization_id = p_organization_id
          and r.id = v_approver_id
          and r.deleted_at is null
          and p.key = 'quotations.approve'
      ) then
        raise exception 'approver role is missing or cannot approve quotations';
      end if;

      select count(*)::integer into v_available_approvers
      from public.memberships m
      where m.organization_id = p_organization_id
        and m.role_id = v_approver_id
        and m.status = 'active';

      if v_required_approvals > v_available_approvers then
        raise exception 'required approvals exceed active approvers in the selected role';
      end if;
    else
      if v_required_approvals <> 1 then
        raise exception 'a specific member step requires exactly one approval';
      end if;
      if not exists (
        select 1
        from public.memberships m
        join public.roles r
          on r.organization_id = m.organization_id
         and r.id = m.role_id
         and r.deleted_at is null
        join public.role_permissions rp
          on rp.organization_id = m.organization_id
         and rp.role_id = m.role_id
        join public.permissions p on p.id = rp.permission_id
        where m.organization_id = p_organization_id
          and m.id = v_approver_id
          and m.status = 'active'
          and p.key = 'quotations.approve'
      ) then
        raise exception 'approver membership is missing or cannot approve quotations';
      end if;
    end if;
  end loop;

  if v_rule_id is null then
    insert into public.approval_rules (
      organization_id,
      name,
      minimum_discount_percentage,
      maximum_margin_percentage,
      minimum_total,
      currency_code,
      priority,
      is_active,
      created_by,
      updated_by
    )
    values (
      p_organization_id,
      v_name,
      v_minimum_discount,
      v_maximum_margin,
      v_minimum_total,
      v_currency_code,
      v_priority,
      v_is_active,
      auth.uid(),
      auth.uid()
    )
    returning id into v_rule_id;
  else
    update public.approval_rules
    set name = v_name,
        minimum_discount_percentage = v_minimum_discount,
        maximum_margin_percentage = v_maximum_margin,
        minimum_total = v_minimum_total,
        currency_code = v_currency_code,
        priority = v_priority,
        is_active = v_is_active,
        updated_by = auth.uid(),
        updated_at = statement_timestamp()
    where organization_id = p_organization_id
      and id = v_rule_id;

    delete from public.approval_rule_steps
    where organization_id = p_organization_id
      and approval_rule_id = v_rule_id;
  end if;

  insert into public.approval_rule_steps (
    organization_id,
    approval_rule_id,
    step_number,
    approver_role_id,
    approver_membership_id,
    required_approvals
  )
  select
    p_organization_id,
    v_rule_id,
    ordinality::integer,
    case when value->>'approver_type' = 'role'
      then (value->>'approver_id')::uuid else null end,
    case when value->>'approver_type' = 'membership'
      then (value->>'approver_id')::uuid else null end,
    coalesce(nullif(btrim(value->>'required_approvals'), '')::smallint, 1)
  from jsonb_array_elements(v_steps) with ordinality;

  perform public.write_audit_event(
    p_organization_id,
    'settings_change',
    'approval_rule',
    v_rule_id,
    jsonb_build_object(
      'operation', case when v_is_new then 'create' else 'update' end,
      'name', v_name,
      'minimum_discount_percentage', v_minimum_discount,
      'maximum_margin_percentage', v_maximum_margin,
      'minimum_total', v_minimum_total,
      'currency_code', v_currency_code,
      'priority', v_priority,
      'is_active', v_is_active,
      'step_count', jsonb_array_length(v_steps)
    ),
    null,
    jsonb_build_object('source', 'approval_configuration_rpc')
  );

  return v_rule_id;
end;
$$;

create or replace function public.set_quotation_approval_rule_status(
  p_organization_id uuid,
  p_rule_id uuid,
  p_is_active boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_permission(p_organization_id, 'settings.manage') then
    raise exception 'permission denied';
  end if;
  if p_is_active is null then
    raise exception 'rule status is required';
  end if;

  perform 1
  from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'organization not found';
  end if;

  perform 1
  from public.approval_rules
  where organization_id = p_organization_id
    and id = p_rule_id
    and deleted_at is null
  for update;
  if not found then
    raise exception 'approval rule not found';
  end if;

  if exists (
    select 1
    from public.approval_requests
    where organization_id = p_organization_id
      and approval_rule_id = p_rule_id
      and status = 'pending'
  ) then
    raise exception 'approval rule cannot be changed while requests are pending';
  end if;

  update public.approval_rules
  set is_active = p_is_active,
      updated_by = auth.uid(),
      updated_at = statement_timestamp()
  where organization_id = p_organization_id
    and id = p_rule_id;

  perform public.write_audit_event(
    p_organization_id,
    'settings_change',
    'approval_rule',
    p_rule_id,
    jsonb_build_object('is_active', p_is_active),
    null,
    jsonb_build_object('source', 'approval_configuration_rpc')
  );
end;
$$;

-- Serialize rule selection in submit_quotation with configuration changes.
-- This prevents a quote from matching old thresholds while receiving new steps.
alter function public.submit_quotation(uuid, uuid, text)
  set schema app_private;

create function public.submit_quotation(
  p_organization_id uuid,
  p_quotation_id uuid,
  p_reason text default null
)
returns public.quotations
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_permission(p_organization_id, 'quotations.write') then
    raise exception 'permission denied';
  end if;

  perform 1
  from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'organization not found';
  end if;

  if not public.can_write_quotation(p_organization_id, p_quotation_id) then
    raise exception 'quotation not found or permission denied';
  end if;
  if not exists (
    select 1
    from public.quotations q
    where q.organization_id = p_organization_id
      and q.id = p_quotation_id
      and q.deleted_at is null
      and q.status = 'draft'
  ) then
    raise exception 'only a draft quotation can be submitted';
  end if;

  return app_private.submit_quotation(
    p_organization_id,
    p_quotation_id,
    p_reason
  );
end;
$$;

-- Configuration is intentionally read through existing tenant RLS, but every
-- mutation must pass the validated, tenant-bound RPCs above.
revoke insert, update, delete on public.approval_rules from anon, authenticated;
revoke insert, update, delete on public.approval_rule_steps from anon, authenticated;
grant select on public.approval_rules to authenticated;
grant select on public.approval_rule_steps to authenticated;

revoke all on function public.upsert_quotation_approval_rule(uuid, uuid, jsonb)
  from public, anon;
revoke all on function public.set_quotation_approval_rule_status(uuid, uuid, boolean)
  from public, anon;
revoke all on function app_private.submit_quotation(
  uuid, uuid, text
) from public, anon, authenticated;
revoke all on function public.submit_quotation(uuid, uuid, text)
  from public, anon;
grant execute on function public.upsert_quotation_approval_rule(uuid, uuid, jsonb)
  to authenticated;
grant execute on function public.set_quotation_approval_rule_status(uuid, uuid, boolean)
  to authenticated;
grant execute on function public.submit_quotation(uuid, uuid, text)
  to authenticated;

commit;
