begin;

create or replace function public.approve_quotation(
  p_organization_id uuid,
  p_approval_request_id uuid,
  p_comment text default null
)
returns public.quotations
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  request_row public.approval_requests;
  quote_row public.quotations;
  step_row public.approval_rule_steps;
  caller_membership_id uuid;
  approval_count integer;
  next_step integer;
begin
  if not public.has_permission(p_organization_id, 'quotations.approve') then
    raise exception 'permission denied';
  end if;

  select * into request_row
  from public.approval_requests request
  where request.organization_id = p_organization_id
    and request.id = p_approval_request_id
  for update;

  if request_row.id is null then
    raise exception 'approval request not found';
  end if;

  select * into quote_row
  from public.quotations quotation
  where quotation.organization_id = p_organization_id
    and quotation.id = request_row.quotation_id
  for update;

  if request_row.status = 'approved' then
    return quote_row;
  end if;
  if request_row.status <> 'pending' then
    raise exception 'approval request is not pending';
  end if;

  caller_membership_id := app_private.current_membership_id(
    p_organization_id,
    auth.uid()
  );

  select * into step_row
  from public.approval_rule_steps step
  where step.organization_id = p_organization_id
    and step.approval_rule_id = request_row.approval_rule_id
    and step.step_number = request_row.current_step;

  if step_row.id is null then
    raise exception 'approval step configuration is missing';
  end if;

  if step_row.approver_membership_id is distinct from caller_membership_id
     and (
       step_row.approver_role_id is null
       or not exists (
         select 1 from public.memberships membership
         where membership.organization_id = p_organization_id
           and membership.id = caller_membership_id
           and membership.role_id = step_row.approver_role_id
           and membership.status = 'active'
       )
     ) then
    raise exception 'caller is not an approver for this step';
  end if;

  insert into public.approval_decisions (
    organization_id,
    approval_request_id,
    step_number,
    approver_membership_id,
    decision,
    comment
  )
  values (
    p_organization_id,
    request_row.id,
    request_row.current_step,
    caller_membership_id,
    'approved',
    p_comment
  )
  on conflict (
    organization_id,
    approval_request_id,
    step_number,
    approver_membership_id
  ) do nothing;

  select count(*)::integer into approval_count
  from public.approval_decisions decision
  where decision.organization_id = p_organization_id
    and decision.approval_request_id = request_row.id
    and decision.step_number = request_row.current_step
    and decision.decision = 'approved';

  if approval_count < step_row.required_approvals then
    return quote_row;
  end if;

  select min(step.step_number) into next_step
  from public.approval_rule_steps step
  where step.organization_id = p_organization_id
    and step.approval_rule_id = request_row.approval_rule_id
    and step.step_number > request_row.current_step;

  if next_step is not null then
    update public.approval_requests
    set current_step = next_step
    where id = request_row.id;
    return quote_row;
  end if;

  update public.approval_requests
  set status = 'approved',
      resolved_at = statement_timestamp()
  where id = request_row.id;

  perform set_config('app.allow_quote_status_change', 'on', true);

  update public.quotations
  set status = 'approved',
      updated_by = auth.uid()
  where id = quote_row.id
  returning * into quote_row;

  return quote_row;
end;
$$;

create or replace function public.reject_quotation(
  p_organization_id uuid,
  p_approval_request_id uuid,
  p_comment text
)
returns public.quotations
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  request_row public.approval_requests;
  quote_row public.quotations;
  step_row public.approval_rule_steps;
  caller_membership_id uuid;
begin
  if not public.has_permission(p_organization_id, 'quotations.approve') then
    raise exception 'permission denied';
  end if;
  if nullif(btrim(p_comment), '') is null then
    raise exception 'rejection comment is required';
  end if;

  select * into request_row
  from public.approval_requests request
  where request.organization_id = p_organization_id
    and request.id = p_approval_request_id
  for update;

  if request_row.id is null or request_row.status <> 'pending' then
    raise exception 'pending approval request not found';
  end if;

  caller_membership_id := app_private.current_membership_id(
    p_organization_id,
    auth.uid()
  );

  select * into step_row
  from public.approval_rule_steps step
  where step.organization_id = p_organization_id
    and step.approval_rule_id = request_row.approval_rule_id
    and step.step_number = request_row.current_step;

  if step_row.id is null then
    raise exception 'approval step configuration is missing';
  end if;

  if step_row.approver_membership_id is distinct from caller_membership_id
     and (
       step_row.approver_role_id is null
       or not exists (
         select 1
         from public.memberships membership
         where membership.organization_id = p_organization_id
           and membership.id = caller_membership_id
           and membership.role_id = step_row.approver_role_id
           and membership.status = 'active'
       )
     ) then
    raise exception 'caller is not an approver for this step';
  end if;

  insert into public.approval_decisions (
    organization_id,
    approval_request_id,
    step_number,
    approver_membership_id,
    decision,
    comment
  )
  values (
    p_organization_id,
    request_row.id,
    request_row.current_step,
    caller_membership_id,
    'rejected',
    p_comment
  );

  update public.approval_requests
  set status = 'rejected',
      resolved_at = statement_timestamp(),
      reason = p_comment
  where id = request_row.id;

  perform set_config('app.allow_quote_status_change', 'on', true);

  update public.quotations
  set status = 'draft',
      updated_by = auth.uid()
  where organization_id = p_organization_id
    and id = request_row.quotation_id
  returning * into quote_row;

  return quote_row;
end;
$$;

revoke all on function public.approve_quotation(uuid, uuid, text)
  from public, anon;
revoke all on function public.reject_quotation(uuid, uuid, text)
  from public, anon;
grant execute on function public.approve_quotation(uuid, uuid, text)
  to authenticated;
grant execute on function public.reject_quotation(uuid, uuid, text)
  to authenticated;

commit;
