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
  on conflict on constraint memberships_organization_id_user_id_key do update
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
    on conflict on constraint team_members_organization_id_team_id_membership_id_key
    do nothing;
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

revoke all on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;

commit;
