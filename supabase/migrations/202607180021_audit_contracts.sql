begin;

create or replace function public.write_audit_event(
  p_organization_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid default null,
  p_changes jsonb default null,
  p_reason text default null,
  p_metadata jsonb default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  event_id uuid := extensions.gen_random_uuid();
  permission_key text;
  sanitized_changes jsonb;
  sanitized_metadata jsonb;
begin
  if auth.uid() is null or not public.is_active_member(p_organization_id) then
    raise exception 'active organization membership is required';
  end if;
  if p_action is null
     or p_action !~ '^[a-z][a-z0-9_.-]{1,63}$'
     or p_entity_type is null
     or p_entity_type !~ '^[a-z][a-z0-9_]{1,63}$' then
    raise exception 'invalid audit action or entity type';
  end if;

  permission_key := case
    when p_action in ('login', 'logout') then 'organization.read'
    when p_action in ('export', 'report_export') then 'reports.export'
    when p_action = 'customer_export' then 'customers.export'
    when p_action = 'quotation_export' then 'quotations.export'
    when p_action in ('merge', 'duplicate_merge') then 'customers.write'
    when p_action in ('file_upload', 'file_delete') then 'files.write'
    when p_action in ('ai_analysis', 'ai_action_confirmed') then 'ai.use'
    when p_action in (
      'role_change',
      'member_change',
      'invitation_sent'
    ) then 'members.manage'
    when p_action = 'organization_change' then 'organization.manage'
    when p_action = 'settings_change' then 'settings.manage'
    when p_action = 'billing_change' then 'billing.manage'
    else null
  end;

  if permission_key is null
     or not public.has_permission(p_organization_id, permission_key) then
    raise exception 'audit action is not allowed for this membership';
  end if;

  if p_action in (
    'export',
    'report_export',
    'customer_export',
    'quotation_export',
    'merge',
    'duplicate_merge',
    'file_delete',
    'role_change',
    'member_change'
  ) and nullif(btrim(p_reason), '') is null then
    raise exception 'reason is required for this audit action';
  end if;

  if p_changes is not null and jsonb_typeof(p_changes) <> 'object' then
    raise exception 'p_changes must be a JSON object';
  end if;
  if p_metadata is not null and jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'p_metadata must be a JSON object';
  end if;
  if octet_length(coalesce(p_changes, '{}'::jsonb)::text) > 65536
     or octet_length(coalesce(p_metadata, '{}'::jsonb)::text) > 65536 then
    raise exception 'audit payload exceeds 64 KiB';
  end if;

  sanitized_changes := coalesce(p_changes, '{}'::jsonb) - array[
    'password',
    'token',
    'token_hash',
    'secret',
    'api_key',
    'service_role_key',
    'body_html',
    'content'
  ];
  sanitized_metadata := (
    coalesce(p_metadata, '{}'::jsonb) - array[
      'password',
      'token',
      'token_hash',
      'secret',
      'api_key',
      'service_role_key',
      'prompt',
      'response'
    ]
  ) || jsonb_build_object('reason', nullif(btrim(p_reason), ''));

  insert into public.audit_logs (
    id,
    organization_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    request_id,
    new_data,
    metadata
  )
  values (
    event_id,
    p_organization_id,
    auth.uid(),
    p_action,
    p_entity_type,
    p_entity_id,
    nullif(
      coalesce(
        nullif(current_setting('request.headers', true), ''),
        '{}'
      )::jsonb ->> 'x-request-id',
      ''
    ),
    sanitized_changes,
    sanitized_metadata
  );

  return event_id;
end;
$$;

revoke all on function public.write_audit_event(
  uuid, text, text, uuid, jsonb, text, jsonb
) from public, anon;
grant execute on function public.write_audit_event(
  uuid, text, text, uuid, jsonb, text, jsonb
) to authenticated;

commit;
