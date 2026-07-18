begin;

create or replace function public.record_auth_event(p_action text)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  inserted_rows integer := 0;
  request_headers jsonb := coalesce(
    nullif(current_setting('request.headers', true), ''),
    '{}'
  )::jsonb;
begin
  if auth.uid() is null then
    raise exception 'authenticated user is required';
  end if;
  if p_action not in ('login', 'logout') then
    raise exception 'unsupported authentication audit action';
  end if;

  insert into public.audit_logs (
    organization_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    request_id,
    user_agent,
    metadata
  )
  select
    membership.organization_id,
    auth.uid(),
    p_action,
    'session',
    membership.id,
    left(nullif(request_headers ->> 'x-request-id', ''), 200),
    left(nullif(request_headers ->> 'user-agent', ''), 500),
    jsonb_build_object('source', 'application')
  from public.memberships membership
  where membership.user_id = auth.uid()
    and membership.status = 'active';
  get diagnostics inserted_rows = row_count;

  if inserted_rows = 0 then
    insert into public.audit_logs (
      organization_id,
      actor_user_id,
      action,
      entity_type,
      request_id,
      user_agent,
      metadata
    )
    values (
      null,
      auth.uid(),
      p_action,
      'session',
      left(nullif(request_headers ->> 'x-request-id', ''), 200),
      left(nullif(request_headers ->> 'user-agent', ''), 500),
      jsonb_build_object('source', 'application', 'pre_onboarding', true)
    );
    inserted_rows := 1;
  end if;

  return inserted_rows;
end;
$$;

revoke all on function public.record_auth_event(text) from public, anon;
grant execute on function public.record_auth_event(text) to authenticated;

commit;
