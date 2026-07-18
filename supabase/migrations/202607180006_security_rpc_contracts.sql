begin;

create table app_private.rate_limit_policies (
  bucket text primary key
    check (bucket in ('auth', 'import', 'search', 'ai', 'export')),
  maximum_requests integer not null check (maximum_requests > 0),
  window_seconds integer not null check (window_seconds between 1 and 86400),
  updated_at timestamptz not null default statement_timestamp()
);

insert into app_private.rate_limit_policies (
  bucket,
  maximum_requests,
  window_seconds
)
values
  ('auth', 10, 60),
  ('import', 10, 60),
  ('search', 120, 60),
  ('ai', 30, 60),
  ('export', 10, 60)
on conflict (bucket) do update
set maximum_requests = excluded.maximum_requests,
    window_seconds = excluded.window_seconds,
    updated_at = statement_timestamp();

create table app_private.rate_limits (
  bucket text not null
    references app_private.rate_limit_policies(bucket) on delete restrict,
  key_hash bytea not null,
  window_started_at timestamptz not null,
  request_count integer not null default 1 check (request_count > 0),
  expires_at timestamptz not null,
  updated_at timestamptz not null default statement_timestamp(),
  primary key (bucket, key_hash, window_started_at)
);

create index rate_limits_expiry_idx
  on app_private.rate_limits (expires_at);

revoke all on table app_private.rate_limit_policies from public, anon, authenticated;
revoke all on table app_private.rate_limits from public, anon, authenticated;

create or replace function public.consume_rate_limit(
  p_bucket text,
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  remaining integer,
  reset_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  caller_role text := coalesce(auth.role(), 'anon');
  policy_row app_private.rate_limit_policies;
  current_window timestamptz;
  current_count integer;
begin
  if p_bucket not in ('auth', 'import', 'search', 'ai', 'export') then
    raise exception 'unsupported rate-limit bucket';
  end if;
  if p_key is null or p_key !~ '^[0-9A-Fa-f]{64}$' then
    raise exception 'p_key must be a SHA-256 hexadecimal digest';
  end if;
  if p_limit is null or p_limit < 1 then
    raise exception 'p_limit must be positive';
  end if;

  if auth.uid() is null then
    if caller_role <> 'anon' or p_bucket <> 'auth' then
      raise exception 'anonymous callers may consume only the auth bucket';
    end if;
  elsif caller_role <> 'authenticated' then
    raise exception 'unsupported caller role';
  end if;

  select *
    into policy_row
  from app_private.rate_limit_policies p
  where p.bucket = p_bucket;

  if p_limit > policy_row.maximum_requests then
    raise exception 'requested limit exceeds the bucket maximum';
  end if;
  if p_window_seconds <> policy_row.window_seconds then
    raise exception 'window must match the configured bucket window';
  end if;

  current_window := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / policy_row.window_seconds)
      * policy_row.window_seconds
  );

  insert into app_private.rate_limits (
    bucket,
    key_hash,
    window_started_at,
    request_count,
    expires_at
  )
  values (
    p_bucket,
    decode(lower(p_key), 'hex'),
    current_window,
    1,
    current_window + make_interval(secs => policy_row.window_seconds)
  )
  on conflict (bucket, key_hash, window_started_at) do update
  set request_count = app_private.rate_limits.request_count + 1,
      updated_at = statement_timestamp()
  returning request_count into current_count;

  return query
  select
    current_count <= p_limit,
    greatest(p_limit - current_count, 0),
    current_window + make_interval(secs => policy_row.window_seconds);
end;
$$;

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
    when p_action in ('role_change', 'member_change', 'invitation_sent') then 'members.manage'
    when p_action = 'organization_change' then 'organization.manage'
    else null
  end;

  if permission_key is null
     or not public.has_permission(p_organization_id, permission_key) then
    raise exception 'audit action is not allowed for this membership';
  end if;

  if p_action in (
    'export', 'report_export', 'customer_export', 'quotation_export',
    'merge', 'duplicate_merge', 'file_delete', 'role_change', 'member_change'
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
    'password', 'token', 'token_hash', 'secret', 'api_key',
    'service_role_key', 'body_html', 'content'
  ];
  sanitized_metadata := (
    coalesce(p_metadata, '{}'::jsonb) - array[
      'password', 'token', 'token_hash', 'secret', 'api_key',
      'service_role_key', 'prompt', 'response'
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

revoke all on function public.consume_rate_limit(text, text, integer, integer)
  from public;
grant execute on function public.consume_rate_limit(text, text, integer, integer)
  to anon, authenticated;

revoke all on function public.write_audit_event(
  uuid, text, text, uuid, jsonb, text, jsonb
) from public, anon;
grant execute on function public.write_audit_event(
  uuid, text, text, uuid, jsonb, text, jsonb
) to authenticated;

commit;
