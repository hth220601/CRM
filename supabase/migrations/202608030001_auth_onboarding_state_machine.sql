begin;

create table if not exists public.onboarding_requests (
  id uuid primary key default extensions.gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  normalized_email text not null,
  requested_workspace_name text not null,
  requested_workspace_slug text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed', 'expired')),
  idempotency_key text not null unique,
  organization_id uuid unique references public.organizations(id) on delete restrict,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error_code text,
  expires_at timestamptz not null default (statement_timestamp() + interval '30 days'),
  completed_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  constraint onboarding_requests_email_format
    check (normalized_email = lower(btrim(normalized_email)) and length(normalized_email) between 3 and 254),
  constraint onboarding_requests_workspace_name_length
    check (length(btrim(requested_workspace_name)) between 2 and 160),
  constraint onboarding_requests_workspace_slug_format
    check (requested_workspace_slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$')
);

create index if not exists onboarding_requests_status_expiry_idx
  on public.onboarding_requests (status, expires_at)
  where status in ('pending', 'failed');

drop trigger if exists set_onboarding_requests_updated_at on public.onboarding_requests;
create trigger set_onboarding_requests_updated_at
before update on public.onboarding_requests
for each row execute function app_private.set_updated_at();

alter table public.onboarding_requests enable row level security;
revoke all on table public.onboarding_requests from public, anon, authenticated;
grant select on table public.onboarding_requests to authenticated;

drop policy if exists onboarding_requests_self_read on public.onboarding_requests;
create policy onboarding_requests_self_read
  on public.onboarding_requests for select to authenticated
  using (auth_user_id = (select auth.uid()));

create or replace function app_private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  workspace_name text := left(
    nullif(btrim(new.raw_user_meta_data ->> 'requested_workspace_name'), ''),
    160
  );
  workspace_slug text := lower(
    left(nullif(btrim(new.raw_user_meta_data ->> 'requested_workspace_slug'), ''), 63)
  );
  normalized_email text := lower(btrim(coalesce(new.email, '')));
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      nullif(
        btrim(coalesce(
          new.raw_user_meta_data ->> 'full_name',
          new.raw_user_meta_data ->> 'name'
        )),
        ''
      ),
      120
    )
  )
  on conflict (id) do nothing;

  if workspace_name is not null and normalized_email <> '' then
    if workspace_slug is null
       or workspace_slug !~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$' then
      workspace_slug := 'workspace-' || substr(replace(new.id::text, '-', ''), 1, 8);
    end if;

    insert into public.onboarding_requests (
      auth_user_id,
      normalized_email,
      requested_workspace_name,
      requested_workspace_slug,
      idempotency_key
    )
    values (
      new.id,
      normalized_email,
      workspace_name,
      workspace_slug,
      'registration:' || new.id::text
    )
    on conflict (auth_user_id) do nothing;
  end if;

  return new;
end;
$$;

insert into public.onboarding_requests (
  auth_user_id,
  normalized_email,
  requested_workspace_name,
  requested_workspace_slug,
  idempotency_key,
  created_at
)
select
  auth_user.id,
  lower(btrim(auth_user.email)),
  left(btrim(auth_user.raw_user_meta_data ->> 'requested_workspace_name'), 160),
  case
    when lower(btrim(auth_user.raw_user_meta_data ->> 'requested_workspace_slug'))
      ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$'
      then lower(left(btrim(auth_user.raw_user_meta_data ->> 'requested_workspace_slug'), 63))
    else 'workspace-' || substr(replace(auth_user.id::text, '-', ''), 1, 8)
  end,
  'registration:' || auth_user.id::text,
  auth_user.created_at
from auth.users auth_user
where auth_user.email is not null
  and length(btrim(coalesce(
    auth_user.raw_user_meta_data ->> 'requested_workspace_name',
    ''
  ))) between 2 and 160
on conflict (auth_user_id) do nothing;

create or replace function public.provision_registration_workspace()
returns table (
  provisioning_status text,
  onboarding_request_id uuid,
  organization_id uuid,
  organization_slug text
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  user_id uuid := auth.uid();
  request_row public.onboarding_requests;
  created_organization_id uuid;
  created_organization_slug text;
  candidate_slug text;
  slug_suffix text;
  slug_attempt integer := 0;
  failure_state text;
begin
  if user_id is null then
    raise exception 'authenticated user is required';
  end if;

  select request.*
    into request_row
  from public.onboarding_requests request
  where request.auth_user_id = user_id
  for update;

  if not found then
    return query select 'not_required'::text, null::uuid, null::uuid, null::text;
    return;
  end if;

  if request_row.status = 'completed' and request_row.organization_id is not null then
    return query
    select
      'completed'::text,
      request_row.id,
      organization.id,
      organization.slug
    from public.organizations organization
    where organization.id = request_row.organization_id;
    return;
  end if;

  if request_row.expires_at <= statement_timestamp() then
    update public.onboarding_requests
    set status = 'expired',
        last_error_code = 'ONBOARDING_STATE_EXPIRED'
    where id = request_row.id;
    return query select 'expired'::text, request_row.id, null::uuid, null::text;
    return;
  end if;

  update public.onboarding_requests
  set status = 'processing',
      attempt_count = attempt_count + 1,
      last_error_code = null
  where id = request_row.id;

  slug_suffix := substr(replace(user_id::text, '-', ''), 1, 8);

  begin
    loop
      candidate_slug := case
        when slug_attempt = 0 then request_row.requested_workspace_slug
        when slug_attempt = 1 then
          left(request_row.requested_workspace_slug, 54) || '-' || slug_suffix
        else
          left(request_row.requested_workspace_slug, 50)
            || '-' || slug_suffix || '-' || slug_attempt::text
      end;

      begin
        select created.organization_id, created.organization_slug
          into created_organization_id, created_organization_slug
        from public.create_organization_with_owner(
          request_row.requested_workspace_name,
          candidate_slug,
          'Khác',
          'VND'::char(3),
          'Asia/Ho_Chi_Minh',
          10
        ) created;
        exit;
      exception
        when unique_violation then
          slug_attempt := slug_attempt + 1;
          if slug_attempt > 20 then
            raise exception 'workspace slug allocation exhausted';
          end if;
      end;
    end loop;

    update public.organization_settings
    set onboarding_completed_at = coalesce(
          onboarding_completed_at,
          statement_timestamp()
        ),
        onboarding_state = onboarding_state || jsonb_build_object(
          'source', 'email_verification',
          'onboarding_request_id', request_row.id,
          'completed_at', statement_timestamp()
        ),
        updated_by = user_id
    where public.organization_settings.organization_id = created_organization_id;

    update public.onboarding_requests
    set status = 'completed',
        organization_id = created_organization_id,
        completed_at = statement_timestamp(),
        last_error_code = null
    where id = request_row.id;
  exception
    when others then
      get stacked diagnostics failure_state = returned_sqlstate;
      update public.onboarding_requests
      set status = 'failed',
          last_error_code = left(coalesce(failure_state, 'WORKSPACE_PROVISION_FAILED'), 80)
      where id = request_row.id;
      return query select 'failed'::text, request_row.id, null::uuid, null::text;
      return;
  end;

  return query
  select
    'completed'::text,
    request_row.id,
    created_organization_id,
    created_organization_slug;
end;
$$;

revoke all on function public.provision_registration_workspace() from public, anon;
grant execute on function public.provision_registration_workspace() to authenticated;

comment on table public.onboarding_requests is
  'Server-side registration intent used to provision exactly one workspace after email verification.';

commit;
