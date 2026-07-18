begin;

alter table app_private.rate_limit_policies
  drop constraint if exists rate_limit_policies_bucket_check;
alter table app_private.rate_limit_policies
  add constraint rate_limit_policies_bucket_check
  check (
    bucket in (
      'auth',
      'auth_signin',
      'auth_signup',
      'auth_recovery',
      'auth_magic',
      'import',
      'search',
      'ai',
      'export',
      'billing'
    )
  );

insert into app_private.rate_limit_policies (
  bucket,
  maximum_requests,
  window_seconds
)
values
  ('auth_signin', 10, 900),
  ('auth_signup', 5, 3600),
  ('auth_recovery', 5, 3600),
  ('auth_magic', 5, 3600)
on conflict (bucket) do update
set maximum_requests = excluded.maximum_requests,
    window_seconds = excluded.window_seconds,
    updated_at = statement_timestamp();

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
  if p_bucket not in (
    'auth_signin',
    'auth_signup',
    'auth_recovery',
    'auth_magic',
    'import',
    'search',
    'ai',
    'export',
    'billing'
  ) then
    raise exception 'unsupported rate-limit bucket';
  end if;
  if p_key is null or p_key !~ '^[0-9A-Fa-f]{64}$' then
    raise exception 'p_key must be a SHA-256 hexadecimal digest';
  end if;
  if p_limit is null or p_limit < 1 then
    raise exception 'p_limit must be positive';
  end if;

  if auth.uid() is null then
    if caller_role <> 'anon'
       or p_bucket not in (
         'auth_signin',
         'auth_signup',
         'auth_recovery',
         'auth_magic'
       ) then
      raise exception 'anonymous callers may consume only auth buckets';
    end if;
  elsif caller_role <> 'authenticated' then
    raise exception 'unsupported caller role';
  end if;

  select *
    into policy_row
  from app_private.rate_limit_policies p
  where p.bucket = p_bucket;

  if policy_row.bucket is null then
    raise exception 'rate-limit policy is not configured';
  end if;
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

revoke all on function public.consume_rate_limit(text, text, integer, integer)
  from public;
grant execute on function public.consume_rate_limit(text, text, integer, integer)
  to anon, authenticated;

commit;
