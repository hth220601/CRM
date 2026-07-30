begin;

create or replace function public.accept_invitation(p_token text)
returns table (organization_id uuid, organization_slug text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  invitation_row public.invitations;
  v_user_id uuid := auth.uid();
  v_user_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  v_membership_id uuid;
begin
  if v_user_id is null or v_user_email = '' then
    raise exception 'authenticated email is required';
  end if;

  select * into invitation_row
  from public.invitations i
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and i.status = 'pending'
  for update;

  if not found
     or invitation_row.expires_at <= statement_timestamp()
     or invitation_row.normalized_email <> v_user_email then
    raise exception 'invitation is invalid or expired';
  end if;

  insert into public.memberships (
    organization_id, user_id, role_id, data_scope, status,
    joined_at, invited_by, created_by
  )
  values (
    invitation_row.organization_id, v_user_id, invitation_row.role_id,
    invitation_row.data_scope, 'active', statement_timestamp(),
    invitation_row.invited_by, invitation_row.invited_by
  )
  on conflict (organization_id, user_id) do update
  set role_id = excluded.role_id,
      data_scope = excluded.data_scope,
      status = 'active',
      joined_at = coalesce(public.memberships.joined_at, statement_timestamp()),
      updated_by = v_user_id
  returning id into v_membership_id;

  if invitation_row.team_id is not null then
    insert into public.team_members (
      organization_id, team_id, membership_id, created_by
    )
    values (
      invitation_row.organization_id, invitation_row.team_id,
      v_membership_id, invitation_row.invited_by
    )
    on conflict (organization_id, team_id, membership_id) do nothing;
  end if;

  update public.invitations
  set status = 'accepted', accepted_by = v_user_id,
      accepted_at = statement_timestamp()
  where id = invitation_row.id;

  return query
  select o.id, o.slug from public.organizations o
  where o.id = invitation_row.organization_id;
end;
$$;

create or replace function public.create_customer_comment_with_mentions(
  p_organization_id uuid,
  p_customer_id uuid,
  p_content text,
  p_mentioned_user_ids uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_thread_id uuid;
  v_comment_id uuid := extensions.gen_random_uuid();
  requested_mention_count integer;
  valid_mention_count integer;
begin
  if not public.has_permission(p_organization_id, 'customers.write')
     or not public.can_write_customer(p_organization_id, p_customer_id) then
    raise exception 'permission denied';
  end if;
  if nullif(btrim(p_content), '') is null
     or char_length(btrim(p_content)) > 5000 then
    raise exception 'comment content is invalid';
  end if;

  select count(distinct requested.user_id)::integer
  into requested_mention_count
  from unnest(coalesce(p_mentioned_user_ids, '{}'::uuid[]))
    as requested(user_id);
  if requested_mention_count > 10 then
    raise exception 'a comment may mention at most 10 members';
  end if;

  select count(distinct membership.user_id)::integer
  into valid_mention_count
  from public.memberships membership
  where membership.organization_id = p_organization_id
    and membership.status = 'active'
    and membership.user_id = any(coalesce(p_mentioned_user_ids, '{}'::uuid[]));
  if valid_mention_count <> requested_mention_count then
    raise exception 'one or more mentioned users are not active members';
  end if;

  insert into public.discussion_threads (
    organization_id, entity_type, entity_id, created_by
  )
  values (p_organization_id, 'customer', p_customer_id, auth.uid())
  on conflict (organization_id, entity_type, entity_id) do update
  set archived_at = null, updated_at = statement_timestamp()
  returning id into v_thread_id;

  insert into public.comments (
    id, organization_id, thread_id, content_plain, created_by, updated_by
  )
  values (
    v_comment_id, p_organization_id, v_thread_id,
    btrim(p_content), auth.uid(), auth.uid()
  );

  insert into public.mentions (
    organization_id, comment_id, mentioned_user_id
  )
  select p_organization_id, v_comment_id, membership.user_id
  from public.memberships membership
  where membership.organization_id = p_organization_id
    and membership.status = 'active'
    and membership.user_id = any(coalesce(p_mentioned_user_ids, '{}'::uuid[]))
  on conflict (organization_id, comment_id, mentioned_user_id) do nothing;

  return v_comment_id;
end;
$$;

revoke all on function public.accept_invitation(text) from public, anon;
revoke all on function public.create_customer_comment_with_mentions(uuid,uuid,text,uuid[]) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.create_customer_comment_with_mentions(uuid,uuid,text,uuid[]) to authenticated;

commit;
