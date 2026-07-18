begin;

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
  policy_row app_private.rate_limit_policies;
  current_window timestamptz;
  current_count integer;
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;
  if p_bucket not in (
    'auth_signin', 'auth_signup', 'auth_recovery', 'auth_magic',
    'import', 'search', 'ai', 'export', 'billing'
  ) then
    raise exception 'unsupported rate-limit bucket';
  end if;
  if p_key is null or p_key !~ '^[0-9A-Fa-f]{64}$' then
    raise exception 'p_key must be a keyed SHA-256 hexadecimal digest';
  end if;
  if p_limit is null or p_limit < 1 then
    raise exception 'p_limit must be positive';
  end if;

  select *
    into policy_row
  from app_private.rate_limit_policies policy
  where policy.bucket = p_bucket;
  if policy_row.bucket is null
     or p_limit > policy_row.maximum_requests
     or p_window_seconds <> policy_row.window_seconds then
    raise exception 'rate-limit policy mismatch';
  end if;

  delete from app_private.rate_limits
  where ctid in (
    select stale.ctid
    from app_private.rate_limits stale
    where stale.expires_at < statement_timestamp()
    order by stale.expires_at
    limit 500
  );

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

create or replace function public.purge_expired_rate_limits()
returns bigint
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  deleted_count bigint;
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;
  delete from app_private.rate_limits
  where expires_at < statement_timestamp();
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.consume_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, text, integer, integer)
  to service_role;
revoke all on function public.purge_expired_rate_limits()
  from public, anon, authenticated;
grant execute on function public.purge_expired_rate_limits()
  to service_role;

commit;
