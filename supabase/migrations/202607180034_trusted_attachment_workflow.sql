begin;

drop policy if exists attachments_insert on public.attachments;
drop policy if exists attachment_links_insert on public.attachment_links;

revoke insert, update, delete on table public.attachments from authenticated;
revoke insert, update, delete on table public.attachment_links from authenticated;

revoke insert on table public.quotations from authenticated;
revoke insert on table public.orders from authenticated;
drop policy if exists quotations_scoped_insert on public.quotations;
drop policy if exists orders_scoped_insert on public.orders;

create or replace function app_private.actor_has_permission(
  p_organization_id uuid,
  p_actor_id uuid,
  p_permission_key text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.memberships membership
    join public.roles role
      on role.organization_id = membership.organization_id
     and role.id = membership.role_id
     and role.deleted_at is null
    join public.role_permissions role_permission
      on role_permission.organization_id = role.organization_id
     and role_permission.role_id = role.id
    join public.permissions permission
      on permission.id = role_permission.permission_id
     and permission.key = p_permission_key
    join public.organizations organization
      on organization.id = membership.organization_id
     and organization.deleted_at is null
     and organization.status in ('trial', 'active', 'past_due')
    where membership.organization_id = p_organization_id
      and membership.user_id = p_actor_id
      and membership.status = 'active'
  );
$$;

create or replace function public.reserve_attachment_upload(
  p_organization_id uuid,
  p_actor_id uuid,
  p_attachment_id uuid,
  p_category_id uuid,
  p_storage_path text,
  p_original_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_entity_type text,
  p_entity_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  storage_limit bigint;
  current_storage bigint;
  entity_exists boolean := false;
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;
  if not app_private.actor_has_permission(
    p_organization_id,
    p_actor_id,
    'files.write'
  ) then
    raise exception 'permission denied';
  end if;
  if p_attachment_id is null
     or p_entity_id is null
     or p_size_bytes is null
     or p_size_bytes < 1
     or p_size_bytes > 26214400
     or p_storage_path is null
     or split_part(p_storage_path, '/', 1) <> p_organization_id::text
     or split_part(p_storage_path, '/', 4) <> p_attachment_id::text
     or nullif(btrim(coalesce(p_original_file_name, '')), '') is null
     or nullif(btrim(coalesce(p_mime_type, '')), '') is null then
    raise exception 'invalid attachment reservation';
  end if;
  if p_entity_type not in (
    'customer', 'contact', 'opportunity', 'activity',
    'product', 'quotation', 'order'
  ) then
    raise exception 'unsupported attachment entity';
  end if;
  if p_category_id is not null and not exists (
    select 1
    from public.file_categories category
    where category.organization_id = p_organization_id
      and category.id = p_category_id
      and category.is_active
  ) then
    raise exception 'attachment category is not available';
  end if;

  case p_entity_type
    when 'customer' then
      select exists (
        select 1 from public.customers
        where organization_id = p_organization_id
          and id = p_entity_id and deleted_at is null
      ) into entity_exists;
    when 'contact' then
      select exists (
        select 1 from public.contacts
        where organization_id = p_organization_id
          and id = p_entity_id and deleted_at is null
      ) into entity_exists;
    when 'opportunity' then
      select exists (
        select 1 from public.opportunities
        where organization_id = p_organization_id
          and id = p_entity_id and deleted_at is null
      ) into entity_exists;
    when 'activity' then
      select exists (
        select 1 from public.activities
        where organization_id = p_organization_id
          and id = p_entity_id and deleted_at is null
      ) into entity_exists;
    when 'product' then
      select exists (
        select 1 from public.products
        where organization_id = p_organization_id
          and id = p_entity_id and deleted_at is null
      ) into entity_exists;
    when 'quotation' then
      select exists (
        select 1 from public.quotations
        where organization_id = p_organization_id
          and id = p_entity_id and deleted_at is null
      ) into entity_exists;
    when 'order' then
      select exists (
        select 1 from public.orders
        where organization_id = p_organization_id
          and id = p_entity_id and deleted_at is null
      ) into entity_exists;
  end case;
  if not entity_exists then
    raise exception 'attachment entity was not found';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_organization_id::text || ':storage_bytes', 0)
  );
  storage_limit := app_private.entitlement_limit(
    p_organization_id,
    'storage_bytes'
  );
  if storage_limit >= 0 then
    select coalesce(sum(attachment.size_bytes), 0)::bigint
      into current_storage
    from public.attachments attachment
    where attachment.organization_id = p_organization_id
      and attachment.status in ('pending', 'available', 'quarantined');
    if current_storage + p_size_bytes > storage_limit then
      raise exception 'usage limit exceeded for metric storage_bytes'
        using errcode = 'P0001',
              hint = 'Upgrade the plan or reduce current usage.';
    end if;
  end if;

  insert into public.attachments (
    id,
    organization_id,
    category_id,
    storage_bucket,
    storage_path,
    original_file_name,
    mime_type,
    size_bytes,
    status,
    uploaded_by
  )
  values (
    p_attachment_id,
    p_organization_id,
    p_category_id,
    'crm-private',
    p_storage_path,
    p_original_file_name,
    p_mime_type,
    p_size_bytes,
    'pending',
    p_actor_id
  );

  insert into public.attachment_links (
    organization_id,
    attachment_id,
    entity_type,
    entity_id,
    created_by
  )
  values (
    p_organization_id,
    p_attachment_id,
    p_entity_type,
    p_entity_id,
    p_actor_id
  );
end;
$$;

create or replace function public.finalize_attachment_upload(
  p_organization_id uuid,
  p_actor_id uuid,
  p_attachment_id uuid,
  p_actual_size_bytes bigint,
  p_actual_mime_type text,
  p_checksum_sha256 text
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, storage
as $$
declare
  attachment_row public.attachments;
  normalized_checksum text := lower(btrim(coalesce(p_checksum_sha256, '')));
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;
  if not app_private.actor_has_permission(
    p_organization_id,
    p_actor_id,
    'files.write'
  ) then
    raise exception 'permission denied';
  end if;
  if normalized_checksum !~ '^[0-9a-f]{64}$'
     or p_actual_size_bytes is null
     or p_actual_size_bytes < 1
     or p_actual_size_bytes > 26214400
     or nullif(btrim(coalesce(p_actual_mime_type, '')), '') is null then
    raise exception 'invalid verified attachment metadata';
  end if;

  select *
    into attachment_row
  from public.attachments attachment
  where attachment.organization_id = p_organization_id
    and attachment.id = p_attachment_id
  for update;

  if attachment_row.id is null
     or attachment_row.uploaded_by <> p_actor_id
     or attachment_row.status <> 'pending'
     or attachment_row.size_bytes <> p_actual_size_bytes then
    raise exception 'attachment is not pending for this user';
  end if;
  if not exists (
    select 1
    from storage.objects object
    where object.bucket_id = attachment_row.storage_bucket
      and object.name = attachment_row.storage_path
  ) then
    raise exception 'uploaded object not found';
  end if;

  update public.attachments
  set status = 'available',
      mime_type = p_actual_mime_type,
      size_bytes = p_actual_size_bytes,
      checksum_sha256 = normalized_checksum,
      uploaded_at = statement_timestamp(),
      updated_at = statement_timestamp()
  where organization_id = p_organization_id
    and id = p_attachment_id;
end;
$$;

create or replace function public.abandon_attachment_upload(
  p_organization_id uuid,
  p_actor_id uuid,
  p_attachment_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;
  if not app_private.actor_has_permission(
    p_organization_id,
    p_actor_id,
    'files.write'
  ) then
    raise exception 'permission denied';
  end if;

  update public.attachments
  set status = 'deleted',
      deleted_by = p_actor_id,
      deleted_at = statement_timestamp(),
      updated_at = statement_timestamp()
  where organization_id = p_organization_id
    and id = p_attachment_id
    and uploaded_by = p_actor_id
    and status = 'pending';

  if not found then
    raise exception 'pending attachment not found';
  end if;
end;
$$;

revoke all on function app_private.actor_has_permission(uuid, uuid, text)
  from public, anon, authenticated;
revoke all on function public.reserve_attachment_upload(
  uuid, uuid, uuid, uuid, text, text, text, bigint, text, uuid
) from public, anon, authenticated;
revoke all on function public.finalize_attachment_upload(
  uuid, uuid, uuid, bigint, text, text
) from public, anon, authenticated;
revoke all on function public.abandon_attachment_upload(uuid, uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.reserve_attachment_upload(
  uuid, uuid, uuid, uuid, text, text, text, bigint, text, uuid
) to service_role;
grant execute on function public.finalize_attachment_upload(
  uuid, uuid, uuid, bigint, text, text
) to service_role;
grant execute on function public.abandon_attachment_upload(uuid, uuid, uuid)
  to service_role;

drop function if exists public.finalize_attachment_upload(uuid, uuid, text);
drop function if exists public.abandon_attachment_upload(uuid, uuid);

commit;
