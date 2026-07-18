begin;

create or replace function app_private.capture_product_sale_price_history()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  change_reason text := nullif(
    btrim(current_setting('app.product_price_reason', true)),
    ''
  );
begin
  if tg_op = 'INSERT'
     or row(new.sale_price, new.currency_code)
        is distinct from row(old.sale_price, old.currency_code) then
    insert into public.product_price_history (
      organization_id,
      product_id,
      price_list_id,
      old_price,
      new_price,
      currency_code,
      reason,
      changed_by
    )
    values (
      new.organization_id,
      new.id,
      null,
      case when tg_op = 'INSERT' then null else old.sale_price end,
      new.sale_price,
      new.currency_code,
      coalesce(
        change_reason,
        case when tg_op = 'INSERT'
          then 'base_price_created'
          else 'base_price_updated'
        end
      ),
      coalesce(auth.uid(), new.updated_by, new.created_by)
    );
  end if;
  return new;
end;
$$;

create or replace function app_private.capture_price_list_item_history()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  list_currency text;
  change_reason text := nullif(
    btrim(current_setting('app.product_price_reason', true)),
    ''
  );
begin
  if tg_op = 'INSERT'
     or row(
       new.product_id,
       new.price_list_id,
       new.unit_price,
       new.minimum_quantity
     ) is distinct from row(
       old.product_id,
       old.price_list_id,
       old.unit_price,
       old.minimum_quantity
     ) then
    select pl.currency_code
      into list_currency
    from public.price_lists pl
    where pl.organization_id = new.organization_id
      and pl.id = new.price_list_id;

    if list_currency is null then
      raise exception 'price list currency not found';
    end if;

    insert into public.product_price_history (
      organization_id,
      product_id,
      price_list_id,
      old_price,
      new_price,
      currency_code,
      reason,
      changed_by
    )
    values (
      new.organization_id,
      new.product_id,
      new.price_list_id,
      case when tg_op = 'INSERT' then null else old.unit_price end,
      new.unit_price,
      list_currency,
      coalesce(
        change_reason,
        case when tg_op = 'INSERT'
          then 'price_list_item_created'
          else 'price_list_item_updated'
        end
      ),
      coalesce(auth.uid(), new.updated_by, new.created_by)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists products_price_history on public.products;
create trigger products_price_history
  after insert or update of sale_price, currency_code on public.products
  for each row execute function app_private.capture_product_sale_price_history();

drop trigger if exists price_list_items_history on public.price_list_items;
create trigger price_list_items_history
  after insert or update of product_id, price_list_id, unit_price, minimum_quantity
  on public.price_list_items
  for each row execute function app_private.capture_price_list_item_history();

insert into public.product_price_history (
  organization_id,
  product_id,
  price_list_id,
  old_price,
  new_price,
  currency_code,
  reason,
  changed_by
)
select
  p.organization_id,
  p.id,
  null,
  null,
  p.sale_price,
  p.currency_code,
  'initial_snapshot',
  coalesce(p.updated_by, p.created_by)
from public.products p
where p.deleted_at is null
  and not exists (
    select 1
    from public.product_price_history h
    where h.organization_id = p.organization_id
      and h.product_id = p.id
      and h.price_list_id is null
  );

insert into public.product_price_history (
  organization_id,
  product_id,
  price_list_id,
  old_price,
  new_price,
  currency_code,
  reason,
  changed_by
)
select
  i.organization_id,
  i.product_id,
  i.price_list_id,
  null,
  i.unit_price,
  pl.currency_code,
  'initial_snapshot',
  coalesce(i.updated_by, i.created_by)
from public.price_list_items i
join public.price_lists pl
  on pl.organization_id = i.organization_id
 and pl.id = i.price_list_id
where not exists (
  select 1
  from public.product_price_history h
  where h.organization_id = i.organization_id
    and h.product_id = i.product_id
    and h.price_list_id = i.price_list_id
);

create or replace function public.upsert_product_price_item(
  p_organization_id uuid,
  p_product_id uuid,
  p_price_list_id uuid,
  p_unit_price numeric,
  p_minimum_quantity numeric default 1,
  p_item_id uuid default null,
  p_reason text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  result_id uuid;
  existing_row public.price_list_items;
begin
  if not public.has_permission(p_organization_id, 'products.write') then
    raise exception 'permission denied';
  end if;
  if p_unit_price is null
     or p_unit_price::text = 'NaN'
     or p_unit_price < 0
     or p_minimum_quantity is null
     or p_minimum_quantity::text = 'NaN'
     or p_minimum_quantity <= 0 then
    raise exception 'invalid price or minimum quantity';
  end if;
  if char_length(coalesce(p_reason, '')) > 500 then
    raise exception 'price reason is too long';
  end if;
  if not exists (
    select 1
    from public.products p
    where p.organization_id = p_organization_id
      and p.id = p_product_id
      and p.deleted_at is null
  ) then
    raise exception 'product not found';
  end if;
  if not exists (
    select 1
    from public.price_lists pl
    where pl.organization_id = p_organization_id
      and pl.id = p_price_list_id
      and pl.is_active
      and pl.deleted_at is null
  ) then
    raise exception 'active price list not found';
  end if;

  perform set_config(
    'app.product_price_reason',
    coalesce(nullif(btrim(p_reason), ''), ''),
    true
  );

  if p_item_id is null then
    insert into public.price_list_items (
      organization_id,
      price_list_id,
      product_id,
      unit_price,
      minimum_quantity,
      created_by,
      updated_by
    )
    values (
      p_organization_id,
      p_price_list_id,
      p_product_id,
      p_unit_price,
      p_minimum_quantity,
      auth.uid(),
      auth.uid()
    )
    returning id into result_id;
  else
    select *
      into existing_row
    from public.price_list_items i
    where i.organization_id = p_organization_id
      and i.id = p_item_id
      and i.product_id = p_product_id
    for update;

    if existing_row.id is null then
      raise exception 'price list item not found';
    end if;

    update public.price_list_items
    set price_list_id = p_price_list_id,
        unit_price = p_unit_price,
        minimum_quantity = p_minimum_quantity,
        updated_by = auth.uid(),
        updated_at = statement_timestamp()
    where organization_id = p_organization_id
      and id = existing_row.id
    returning id into result_id;
  end if;

  return result_id;
end;
$$;

create or replace function public.delete_product_price_item(
  p_organization_id uuid,
  p_product_id uuid,
  p_item_id uuid,
  p_reason text
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_permission(p_organization_id, 'products.write') then
    raise exception 'permission denied';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null
     or char_length(p_reason) > 500 then
    raise exception 'valid delete reason is required';
  end if;

  delete from public.price_list_items
  where organization_id = p_organization_id
    and product_id = p_product_id
    and id = p_item_id;

  if not found then
    raise exception 'price list item not found';
  end if;
end;
$$;

create or replace function public.add_product_equivalent(
  p_organization_id uuid,
  p_product_id uuid,
  p_relationship_type text,
  p_equivalent_product_id uuid default null,
  p_competitor_brand text default null,
  p_competitor_product_name text default null,
  p_competitor_sku text default null,
  p_confidence numeric default null,
  p_notes text default null,
  p_comparison jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  result_id uuid;
  normalized_brand text := nullif(btrim(coalesce(p_competitor_brand, '')), '');
  normalized_name text := nullif(
    btrim(coalesce(p_competitor_product_name, '')),
    ''
  );
  normalized_sku text := nullif(btrim(coalesce(p_competitor_sku, '')), '');
begin
  if not public.has_permission(p_organization_id, 'products.write') then
    raise exception 'permission denied';
  end if;
  if p_relationship_type not in ('equivalent', 'alternative', 'competitor') then
    raise exception 'invalid equivalent relationship type';
  end if;
  if p_equivalent_product_id is null and normalized_name is null then
    raise exception 'equivalent product or competitor name is required';
  end if;
  if p_equivalent_product_id = p_product_id then
    raise exception 'a product cannot be equivalent to itself';
  end if;
  if p_confidence is not null
     and (p_confidence::text = 'NaN' or p_confidence < 0 or p_confidence > 100) then
    raise exception 'invalid confidence';
  end if;
  if char_length(coalesce(normalized_brand, '')) > 160
     or char_length(coalesce(normalized_name, '')) > 240
     or char_length(coalesce(normalized_sku, '')) > 120
     or char_length(coalesce(p_notes, '')) > 2000
     or jsonb_typeof(coalesce(p_comparison, '{}'::jsonb)) <> 'object'
     or octet_length(coalesce(p_comparison, '{}'::jsonb)::text) > 16384 then
    raise exception 'equivalent metadata is invalid';
  end if;
  if not exists (
    select 1
    from public.products p
    where p.organization_id = p_organization_id
      and p.id = p_product_id
      and p.deleted_at is null
  ) then
    raise exception 'product not found';
  end if;
  if p_equivalent_product_id is not null
     and not exists (
       select 1
       from public.products p
       where p.organization_id = p_organization_id
         and p.id = p_equivalent_product_id
         and p.deleted_at is null
     ) then
    raise exception 'equivalent product not found';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      p_organization_id::text || ':' || p_product_id::text || ':equivalents',
      0
    )
  );

  if exists (
    select 1
    from public.product_equivalents e
    where e.organization_id = p_organization_id
      and e.product_id = p_product_id
      and e.relationship_type = p_relationship_type
      and (
        (
          p_equivalent_product_id is not null
          and e.equivalent_product_id = p_equivalent_product_id
        )
        or (
          p_equivalent_product_id is null
          and e.equivalent_product_id is null
          and lower(coalesce(e.competitor_brand, ''))
              = lower(coalesce(normalized_brand, ''))
          and lower(coalesce(e.competitor_product_name, ''))
              = lower(coalesce(normalized_name, ''))
        )
      )
  ) then
    raise exception 'equivalent relationship already exists';
  end if;

  insert into public.product_equivalents (
    organization_id,
    product_id,
    equivalent_product_id,
    competitor_brand,
    competitor_product_name,
    competitor_sku,
    relationship_type,
    comparison,
    confidence,
    notes,
    created_by,
    updated_by
  )
  values (
    p_organization_id,
    p_product_id,
    p_equivalent_product_id,
    normalized_brand,
    normalized_name,
    normalized_sku,
    p_relationship_type,
    coalesce(p_comparison, '{}'::jsonb),
    p_confidence,
    nullif(btrim(coalesce(p_notes, '')), ''),
    auth.uid(),
    auth.uid()
  )
  returning id into result_id;

  return result_id;
end;
$$;

create or replace function public.delete_product_equivalent(
  p_organization_id uuid,
  p_product_id uuid,
  p_equivalent_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_permission(p_organization_id, 'products.write') then
    raise exception 'permission denied';
  end if;

  delete from public.product_equivalents
  where organization_id = p_organization_id
    and product_id = p_product_id
    and id = p_equivalent_id;

  if not found then
    raise exception 'equivalent relationship not found';
  end if;
end;
$$;

create or replace function app_private.sync_product_document_attachment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  linked_product_id uuid;
  category_key text;
begin
  if new.status = 'available'
     and row(new.status, new.checksum_sha256)
        is distinct from row(old.status, old.checksum_sha256) then
    select l.entity_id
      into linked_product_id
    from public.attachment_links l
    where l.organization_id = new.organization_id
      and l.attachment_id = new.id
      and l.entity_type = 'product'
    order by l.created_at
    limit 1;

    if linked_product_id is not null then
      select fc.key
        into category_key
      from public.file_categories fc
      where fc.organization_id = new.organization_id
        and fc.id = new.category_id;

      insert into public.product_documents (
        organization_id,
        product_id,
        document_type,
        title,
        storage_path,
        file_name,
        mime_type,
        size_bytes,
        checksum_sha256,
        created_by,
        updated_by
      )
      values (
        new.organization_id,
        linked_product_id,
        coalesce(category_key, 'attachment'),
        new.original_file_name,
        new.storage_path,
        new.original_file_name,
        new.mime_type,
        new.size_bytes,
        new.checksum_sha256,
        new.uploaded_by,
        coalesce(auth.uid(), new.uploaded_by)
      )
      on conflict (organization_id, storage_path) do update
      set document_type = excluded.document_type,
          title = excluded.title,
          file_name = excluded.file_name,
          mime_type = excluded.mime_type,
          size_bytes = excluded.size_bytes,
          checksum_sha256 = excluded.checksum_sha256,
          updated_by = excluded.updated_by,
          updated_at = statement_timestamp(),
          deleted_at = null;
    end if;
  elsif new.status = 'deleted' and old.status is distinct from new.status then
    update public.product_documents
    set deleted_at = coalesce(deleted_at, statement_timestamp()),
        updated_by = coalesce(auth.uid(), new.deleted_by, new.uploaded_by),
        updated_at = statement_timestamp()
    where organization_id = new.organization_id
      and storage_path = new.storage_path
      and deleted_at is null;
  end if;

  return new;
end;
$$;

drop trigger if exists sync_product_document_attachment
  on public.attachments;
create trigger sync_product_document_attachment
  after update of status, checksum_sha256 on public.attachments
  for each row execute function app_private.sync_product_document_attachment();

insert into public.product_documents (
  organization_id,
  product_id,
  document_type,
  title,
  storage_path,
  file_name,
  mime_type,
  size_bytes,
  checksum_sha256,
  created_by,
  updated_by
)
select
  a.organization_id,
  l.entity_id,
  coalesce(fc.key, 'attachment'),
  a.original_file_name,
  a.storage_path,
  a.original_file_name,
  a.mime_type,
  a.size_bytes,
  a.checksum_sha256,
  a.uploaded_by,
  a.uploaded_by
from public.attachments a
join lateral (
  select link.entity_id
  from public.attachment_links link
  where link.organization_id = a.organization_id
    and link.attachment_id = a.id
    and link.entity_type = 'product'
  order by link.created_at
  limit 1
) l on true
left join public.file_categories fc
  on fc.organization_id = a.organization_id
 and fc.id = a.category_id
where a.status = 'available'
on conflict (organization_id, storage_path) do nothing;

drop trigger if exists audit_price_list_items_changes
  on public.price_list_items;
create trigger audit_price_list_items_changes
  after insert or update or delete on public.price_list_items
  for each row execute function app_private.audit_row_change();

drop trigger if exists audit_product_equivalents_changes
  on public.product_equivalents;
create trigger audit_product_equivalents_changes
  after insert or update or delete on public.product_equivalents
  for each row execute function app_private.audit_row_change();

drop policy if exists price_list_items_org_insert on public.price_list_items;
drop policy if exists price_list_items_org_update on public.price_list_items;
drop policy if exists product_equivalents_org_insert on public.product_equivalents;
drop policy if exists product_equivalents_org_update on public.product_equivalents;
drop policy if exists product_documents_org_insert on public.product_documents;
drop policy if exists product_documents_org_update on public.product_documents;
drop policy if exists product_price_history_org_insert
  on public.product_price_history;
drop policy if exists product_price_history_org_update
  on public.product_price_history;

revoke insert, update, delete on public.price_list_items from authenticated;
revoke insert, update, delete on public.product_equivalents from authenticated;
revoke insert, update, delete on public.product_documents from authenticated;
revoke insert, update, delete on public.product_price_history from authenticated;

revoke all on function public.upsert_product_price_item(
  uuid, uuid, uuid, numeric, numeric, uuid, text
) from public, anon;
revoke all on function public.delete_product_price_item(
  uuid, uuid, uuid, text
) from public, anon;
revoke all on function public.add_product_equivalent(
  uuid, uuid, text, uuid, text, text, text, numeric, text, jsonb
) from public, anon;
revoke all on function public.delete_product_equivalent(
  uuid, uuid, uuid
) from public, anon;

grant execute on function public.upsert_product_price_item(
  uuid, uuid, uuid, numeric, numeric, uuid, text
) to authenticated;
grant execute on function public.delete_product_price_item(
  uuid, uuid, uuid, text
) to authenticated;
grant execute on function public.add_product_equivalent(
  uuid, uuid, text, uuid, text, text, text, numeric, text, jsonb
) to authenticated;
grant execute on function public.delete_product_equivalent(
  uuid, uuid, uuid
) to authenticated;

commit;
