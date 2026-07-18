begin;

create or replace function public.finalize_attachment_upload(
  p_organization_id uuid,
  p_attachment_id uuid,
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
  if not public.has_permission(p_organization_id, 'files.write') then
    raise exception 'permission denied';
  end if;
  if normalized_checksum !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid sha256 checksum';
  end if;

  select *
    into attachment_row
  from public.attachments a
  where a.organization_id = p_organization_id
    and a.id = p_attachment_id
  for update;

  if attachment_row.id is null then
    raise exception 'attachment not found';
  end if;
  if attachment_row.uploaded_by <> auth.uid()
     or attachment_row.status <> 'pending' then
    raise exception 'attachment is not pending for this user';
  end if;
  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = attachment_row.storage_bucket
      and o.name = attachment_row.storage_path
  ) then
    raise exception 'uploaded object not found';
  end if;

  update public.attachments
  set status = 'available',
      checksum_sha256 = normalized_checksum,
      uploaded_at = statement_timestamp(),
      updated_at = statement_timestamp()
  where organization_id = p_organization_id
    and id = p_attachment_id;
end;
$$;

create or replace function public.abandon_attachment_upload(
  p_organization_id uuid,
  p_attachment_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_permission(p_organization_id, 'files.write') then
    raise exception 'permission denied';
  end if;

  update public.attachments
  set status = 'deleted',
      deleted_by = auth.uid(),
      deleted_at = statement_timestamp(),
      updated_at = statement_timestamp()
  where organization_id = p_organization_id
    and id = p_attachment_id
    and uploaded_by = auth.uid()
    and status = 'pending';

  if not found then
    raise exception 'pending attachment not found';
  end if;
end;
$$;

create or replace function public.soft_delete_attachment(
  p_organization_id uuid,
  p_attachment_id uuid,
  p_reason text
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  attachment_row public.attachments;
begin
  if not public.has_permission(p_organization_id, 'files.write') then
    raise exception 'permission denied';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'delete reason is required';
  end if;

  select *
    into attachment_row
  from public.attachments a
  where a.organization_id = p_organization_id
    and a.id = p_attachment_id
  for update;

  if attachment_row.id is null or attachment_row.status = 'deleted' then
    raise exception 'attachment not found';
  end if;
  if attachment_row.uploaded_by <> auth.uid()
     and not exists (
       select 1
       from public.attachment_links l
       where l.organization_id = attachment_row.organization_id
         and l.attachment_id = attachment_row.id
         and public.can_write_entity(
           l.organization_id,
           l.entity_type,
           l.entity_id
         )
     ) then
    raise exception 'permission denied for attachment entity';
  end if;

  update public.attachments
  set status = 'deleted',
      deleted_by = auth.uid(),
      deleted_at = statement_timestamp(),
      updated_at = statement_timestamp()
  where organization_id = p_organization_id
    and id = p_attachment_id;
end;
$$;

revoke all on function public.finalize_attachment_upload(uuid, uuid, text)
  from public, anon;
revoke all on function public.abandon_attachment_upload(uuid, uuid)
  from public, anon;
revoke all on function public.soft_delete_attachment(uuid, uuid, text)
  from public, anon;

grant execute on function public.finalize_attachment_upload(uuid, uuid, text)
  to authenticated;
grant execute on function public.abandon_attachment_upload(uuid, uuid)
  to authenticated;
grant execute on function public.soft_delete_attachment(uuid, uuid, text)
  to authenticated;

create or replace function public.set_organization_branding_asset(
  p_organization_id uuid,
  p_asset_kind text,
  p_storage_path text
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, storage
as $$
declare
  normalized_kind text := lower(btrim(coalesce(p_asset_kind, '')));
  normalized_path text := nullif(btrim(coalesce(p_storage_path, '')), '');
begin
  if not public.has_permission(p_organization_id, 'organization.manage') then
    raise exception 'permission denied';
  end if;
  if normalized_kind not in ('logo', 'favicon') then
    raise exception 'unsupported branding asset';
  end if;
  if normalized_path is not null then
    if split_part(normalized_path, '/', 1) <> p_organization_id::text
       or split_part(normalized_path, '/', 2) <> 'branding'
       or normalized_path !~* '\.(png|jpe?g|webp)$'
       or not exists (
         select 1
         from storage.objects o
         where o.bucket_id = 'tenant-branding'
           and o.name = normalized_path
       ) then
      raise exception 'branding object is invalid';
    end if;
  end if;

  perform set_config('app.allow_org_profile_update', 'on', true);
  update public.organization_settings
  set logo_path = case
        when normalized_kind = 'logo' then normalized_path
        else logo_path
      end,
      favicon_path = case
        when normalized_kind = 'favicon' then normalized_path
        else favicon_path
      end,
      updated_at = statement_timestamp()
  where organization_id = p_organization_id;

  if not found then
    raise exception 'organization settings not found';
  end if;

  perform public.write_audit_event(
    p_organization_id,
    'organization_change',
    'organization',
    p_organization_id,
    jsonb_build_object(
      'branding_asset', normalized_kind,
      'storage_path', normalized_path
    ),
    null,
    jsonb_build_object('source', 'set_organization_branding_asset')
  );
end;
$$;

revoke all on function public.set_organization_branding_asset(uuid, text, text)
  from public, anon;
grant execute on function public.set_organization_branding_asset(uuid, text, text)
  to authenticated;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'tenant-branding',
  'tenant-branding',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists tenant_branding_public_read on storage.objects;
create policy tenant_branding_public_read
  on storage.objects for select to public
  using (bucket_id = 'tenant-branding');

drop policy if exists tenant_branding_insert on storage.objects;
create policy tenant_branding_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'tenant-branding'
    and public.storage_organization_id(name) is not null
    and split_part(name, '/', 2) = 'branding'
    and name ~* '\.(png|jpe?g|webp)$'
    and public.has_permission(
      public.storage_organization_id(name),
      'organization.manage'
    )
  );

drop policy if exists tenant_branding_update on storage.objects;
create policy tenant_branding_update
  on storage.objects for update to authenticated
  using (
    bucket_id = 'tenant-branding'
    and public.has_permission(
      public.storage_organization_id(name),
      'organization.manage'
    )
  )
  with check (
    bucket_id = 'tenant-branding'
    and split_part(name, '/', 2) = 'branding'
    and name ~* '\.(png|jpe?g|webp)$'
    and public.has_permission(
      public.storage_organization_id(name),
      'organization.manage'
    )
  );

drop policy if exists tenant_branding_delete on storage.objects;
create policy tenant_branding_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'tenant-branding'
    and public.has_permission(
      public.storage_organization_id(name),
      'organization.manage'
    )
  );

commit;
