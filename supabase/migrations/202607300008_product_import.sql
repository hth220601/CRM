begin;

insert into public.permissions (key, name, description)
values
  ('product.import', 'Import products', 'Stage, validate and import product files'),
  ('product.import.update', 'Update products by import', 'Update existing products by SKU'),
  ('product.import.create_brand', 'Create brands by import', 'Create missing brands during product import'),
  ('product.import.create_category', 'Create categories by import', 'Create missing product categories during import'),
  ('product.import.rollback', 'Rollback product import', 'Rollback eligible product import batches'),
  ('import_history.view', 'View import history', 'View import batches and results'),
  ('import_error_file.download', 'Download import errors', 'Download tenant-scoped import error files')
on conflict (key) do update
set name = excluded.name, description = excluded.description;

insert into public.role_permissions (organization_id, role_id, permission_id)
select r.organization_id, r.id, p.id
from public.roles r
cross join public.permissions p
where r.key in ('owner', 'admin')
  and p.key in (
    'product.import', 'product.import.update', 'product.import.create_brand',
    'product.import.create_category', 'product.import.rollback',
    'import_history.view', 'import_error_file.download'
  )
on conflict do nothing;

alter table public.products
  add column if not exists normalized_sku text generated always as (
    upper(regexp_replace(btrim(sku), '\s+', '', 'g'))
  ) stored,
  add column if not exists normalized_name text generated always as (
    app_private.normalize_search_text(name)
  ) stored,
  add column if not exists normalized_barcode text generated always as (
    nullif(regexp_replace(coalesce(barcode, ''), '[^0-9A-Za-z]', '', 'g'), '')
  ) stored,
  add column if not exists part_number text,
  add column if not exists normalized_part_number text generated always as (
    nullif(upper(regexp_replace(coalesce(part_number, ''), '[^0-9A-Za-z]', '', 'g')), '')
  ) stored;

create index if not exists products_normalized_name_trgm_idx
  on public.products using gin (normalized_name extensions.gin_trgm_ops);
create index if not exists products_barcode_active_idx
  on public.products (organization_id, normalized_barcode)
  where deleted_at is null and normalized_barcode is not null;
create index if not exists products_part_number_active_idx
  on public.products (organization_id, normalized_part_number)
  where deleted_at is null and normalized_part_number is not null;

alter table public.imports
  add column if not exists file_hash text,
  add column if not exists import_strategy text not null default 'create_only',
  add column if not exists progress integer not null default 0,
  add column if not exists processed_rows integer not null default 0,
  add column if not exists created_count integer not null default 0,
  add column if not exists updated_count integer not null default 0,
  add column if not exists skipped_count integer not null default 0,
  add column if not exists failed_count integer not null default 0,
  add column if not exists warning_rows integer not null default 0,
  add column if not exists current_stage text,
  add column if not exists error_summary jsonb not null default '{}'::jsonb;

alter table public.imports
  drop constraint if exists imports_import_strategy_check;
alter table public.imports
  add constraint imports_import_strategy_check check (
    import_strategy in ('create_only', 'skip_existing', 'update_existing', 'update_empty')
  );
alter table public.imports
  add constraint imports_progress_check check (progress between 0 and 100);

alter table public.import_record_links
  add column if not exists before_snapshot jsonb,
  add column if not exists imported_version_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

create table if not exists public.import_source_sheets (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  import_id uuid not null,
  sheet_name text not null,
  headers jsonb not null check (jsonb_typeof(headers) = 'array'),
  rows jsonb not null check (jsonb_typeof(rows) = 'array'),
  row_count integer not null check (row_count >= 0),
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, import_id, sheet_name),
  foreign key (organization_id, import_id)
    references public.imports(organization_id, id) on delete restrict
);

alter table public.import_source_sheets enable row level security;
create policy import_source_sheets_read on public.import_source_sheets
  for select to authenticated using (
    public.has_permission(organization_id, 'product.import')
    or public.has_permission(organization_id, 'import_history.view')
    or public.has_support_access(organization_id)
  );
create policy import_source_sheets_insert on public.import_source_sheets
  for insert to authenticated with check (
    public.has_permission(organization_id, 'product.import')
  );
create policy import_source_sheets_update on public.import_source_sheets
  for update to authenticated using (
    public.has_permission(organization_id, 'product.import')
  ) with check (
    public.has_permission(organization_id, 'product.import')
  );

drop policy if exists imports_import_read on public.imports;
create policy imports_import_read on public.imports for select to authenticated using (
  public.has_permission(organization_id, 'customers.import')
  or public.has_permission(organization_id, 'product.import')
  or public.has_permission(organization_id, 'import_history.view')
  or public.has_support_access(organization_id)
);
drop policy if exists imports_import_insert on public.imports;
create policy imports_import_insert on public.imports for insert to authenticated with check (
  public.has_permission(organization_id, 'customers.import')
  or public.has_permission(organization_id, 'product.import')
);
drop policy if exists imports_import_update on public.imports;
create policy imports_import_update on public.imports for update to authenticated using (
  public.has_permission(organization_id, 'customers.import')
  or public.has_permission(organization_id, 'product.import')
) with check (
  public.has_permission(organization_id, 'customers.import')
  or public.has_permission(organization_id, 'product.import')
);

do $$
declare t text;
begin
  foreach t in array array['import_mappings','import_rows','import_record_links']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_import_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_import_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_import_update', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L)
        or public.has_support_access(organization_id))',
      t || '_import_read', t, 'customers.import', 'product.import', 'import_history.view'
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L))',
      t || '_import_insert', t, 'customers.import', 'product.import'
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L)) with check (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L))',
      t || '_import_update', t, 'customers.import', 'product.import',
      'customers.import', 'product.import'
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L))',
      t || '_import_delete', t, 'customers.import', 'product.import'
    );
  end loop;
end;
$$;

create or replace function public.commit_product_import(
  p_organization_id uuid,
  p_import_id uuid
)
returns table (created_rows integer, updated_rows integer, skipped_rows integer, failed_rows integer)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  batch public.imports;
  staged public.import_rows;
  existing public.products;
  result_product public.products;
  v_brand_id uuid;
  v_category_id uuid;
  v_unit_id uuid;
  before_data jsonb;
  created_total integer := 0;
  updated_total integer := 0;
  skipped_total integer := 0;
  failed_total integer := 0;
  allow_brand boolean;
  allow_category boolean;
begin
  if not public.has_permission(p_organization_id, 'product.import') then
    raise exception 'permission denied';
  end if;
  select * into batch from public.imports
  where organization_id = p_organization_id and id = p_import_id and entity_type = 'product'
  for update;
  if batch.id is null then raise exception 'product import not found'; end if;
  if batch.status = 'completed' then
    return query select batch.created_count, batch.updated_count, batch.skipped_count, batch.failed_count;
    return;
  end if;
  if batch.status <> 'dry_run_complete' then raise exception 'dry run required'; end if;
  if batch.import_strategy in ('update_existing', 'update_empty')
     and not public.has_permission(p_organization_id, 'product.import.update') then
    raise exception 'update permission denied';
  end if;
  allow_brand := public.has_permission(p_organization_id, 'product.import.create_brand');
  allow_category := public.has_permission(p_organization_id, 'product.import.create_category');

  update public.imports set status='committing', current_stage='processing', progress=1,
    started_at=coalesce(started_at, statement_timestamp()), updated_at=statement_timestamp()
  where id=batch.id;

  for staged in select * from public.import_rows
    where organization_id=p_organization_id and import_id=p_import_id and status in ('valid','duplicate')
    order by row_number for update
  loop
    begin
      select * into existing from public.products
      where organization_id=p_organization_id
        and normalized_sku=upper(regexp_replace(btrim(staged.normalized_data->>'sku'), '\s+', '', 'g'))
        and deleted_at is null limit 1;

      if existing.id is not null and batch.import_strategy in ('create_only','skip_existing') then
        update public.import_rows set status='skipped', matched_entity_id=existing.id where id=staged.id;
        skipped_total := skipped_total + 1;
        continue;
      end if;

      v_brand_id := null; v_category_id := null; v_unit_id := null;
      if nullif(staged.normalized_data->>'brand_name','') is not null then
        select id into v_brand_id from public.brands
          where organization_id=p_organization_id and deleted_at is null
            and app_private.normalize_search_text(name)=app_private.normalize_search_text(staged.normalized_data->>'brand_name')
          limit 1;
        if v_brand_id is null and allow_brand then
          insert into public.brands(organization_id,code,name,created_by,updated_by)
          values(p_organization_id,
            'IMP-' || upper(substr(encode(extensions.digest(staged.normalized_data->>'brand_name','sha256'),'hex'),1,12)),
            staged.normalized_data->>'brand_name',auth.uid(),auth.uid()) returning id into v_brand_id;
        end if;
      end if;
      if nullif(staged.normalized_data->>'category_name','') is not null then
        select id into v_category_id from public.product_categories
          where organization_id=p_organization_id and deleted_at is null
            and app_private.normalize_search_text(name)=app_private.normalize_search_text(staged.normalized_data->>'category_name')
          limit 1;
        if v_category_id is null and allow_category then
          insert into public.product_categories(organization_id,code,name,created_by,updated_by)
          values(p_organization_id,
            'IMP-' || upper(substr(encode(extensions.digest(staged.normalized_data->>'category_name','sha256'),'hex'),1,12)),
            staged.normalized_data->>'category_name',auth.uid(),auth.uid()) returning id into v_category_id;
        end if;
      end if;
      if nullif(staged.normalized_data->>'unit_name','') is not null then
        select id into v_unit_id from public.units_of_measure
          where organization_id=p_organization_id and is_active
            and (lower(name)=lower(staged.normalized_data->>'unit_name')
              or lower(code)=lower(staged.normalized_data->>'unit_name')) limit 1;
      end if;

      if existing.id is null then
        insert into public.products(
          organization_id,sku,name,trade_name,brand_id,category_id,unit_of_measure_id,
          product_type,description,packaging,specifications,storage_conditions,
          shelf_life_days,lead_time_days,sale_price,currency_code,vat_rate,
          business_status,barcode,part_number,sales_notes,created_by,updated_by
        ) values (
          p_organization_id,staged.normalized_data->>'sku',staged.normalized_data->>'name',
          nullif(staged.normalized_data->>'trade_name',''),v_brand_id,v_category_id,v_unit_id,
          nullif(staged.normalized_data->>'product_type',''),nullif(staged.normalized_data->>'description',''),
          nullif(staged.normalized_data->>'packaging',''),
          coalesce(staged.normalized_data->'specifications','{}'::jsonb),
          nullif(staged.normalized_data->>'storage_conditions',''),
          nullif(staged.normalized_data->>'shelf_life_days','')::integer,
          nullif(staged.normalized_data->>'lead_time_days','')::integer,
          coalesce(nullif(staged.normalized_data->>'sale_price','')::numeric,0),
          coalesce(nullif(staged.normalized_data->>'currency_code',''),'VND'),
          coalesce(nullif(staged.normalized_data->>'vat_rate','')::numeric,0),
          coalesce(nullif(staged.normalized_data->>'business_status',''),'active'),
          nullif(staged.normalized_data->>'barcode',''),nullif(staged.normalized_data->>'part_number',''),
          nullif(staged.normalized_data->>'sales_notes',''),auth.uid(),auth.uid()
        ) returning * into result_product;
        before_data := null;
        created_total := created_total + 1;
      else
        before_data := to_jsonb(existing) - 'search_vector';
        update public.products p set
          name=case when batch.import_strategy='update_empty' and nullif(p.name,'') is not null then p.name else staged.normalized_data->>'name' end,
          trade_name=case when batch.import_strategy='update_empty' then coalesce(p.trade_name,nullif(staged.normalized_data->>'trade_name','')) else nullif(staged.normalized_data->>'trade_name','') end,
          brand_id=case when batch.import_strategy='update_empty' then coalesce(p.brand_id,v_brand_id) else v_brand_id end,
          category_id=case when batch.import_strategy='update_empty' then coalesce(p.category_id,v_category_id) else v_category_id end,
          unit_of_measure_id=case when batch.import_strategy='update_empty' then coalesce(p.unit_of_measure_id,v_unit_id) else v_unit_id end,
          product_type=case when batch.import_strategy='update_empty' then coalesce(p.product_type,nullif(staged.normalized_data->>'product_type','')) else nullif(staged.normalized_data->>'product_type','') end,
          description=case when batch.import_strategy='update_empty' then coalesce(p.description,nullif(staged.normalized_data->>'description','')) else nullif(staged.normalized_data->>'description','') end,
          packaging=case when batch.import_strategy='update_empty' then coalesce(p.packaging,nullif(staged.normalized_data->>'packaging','')) else nullif(staged.normalized_data->>'packaging','') end,
          sale_price=case when batch.import_strategy='update_empty' and p.sale_price<>0 then p.sale_price else coalesce(nullif(staged.normalized_data->>'sale_price','')::numeric,p.sale_price) end,
          currency_code=coalesce(nullif(staged.normalized_data->>'currency_code',''),p.currency_code),
          vat_rate=coalesce(nullif(staged.normalized_data->>'vat_rate','')::numeric,p.vat_rate),
          business_status=coalesce(nullif(staged.normalized_data->>'business_status',''),p.business_status),
          barcode=case when batch.import_strategy='update_empty' then coalesce(p.barcode,nullif(staged.normalized_data->>'barcode','')) else nullif(staged.normalized_data->>'barcode','') end,
          part_number=case when batch.import_strategy='update_empty' then coalesce(p.part_number,nullif(staged.normalized_data->>'part_number','')) else nullif(staged.normalized_data->>'part_number','') end,
          sales_notes=case when batch.import_strategy='update_empty' then coalesce(p.sales_notes,nullif(staged.normalized_data->>'sales_notes','')) else nullif(staged.normalized_data->>'sales_notes','') end,
          updated_by=auth.uid(), updated_at=statement_timestamp()
        where p.organization_id=p_organization_id and p.id=existing.id returning * into result_product;
        updated_total := updated_total + 1;
      end if;

      update public.import_rows set status='imported', imported_entity_id=result_product.id,
        matched_entity_id=existing.id, errors='[]'::jsonb where id=staged.id;
      insert into public.import_record_links(
        organization_id,import_id,import_row_id,entity_type,entity_id,before_snapshot,imported_version_at
      ) values (
        p_organization_id,p_import_id,staged.id,'product',result_product.id,before_data,result_product.updated_at
      );
    exception when others then
      update public.import_rows set status='invalid',
        errors=jsonb_build_array(jsonb_build_object('code',sqlstate,'message',sqlerrm))
      where id=staged.id;
      failed_total := failed_total + 1;
    end;
    update public.imports set processed_rows=created_total+updated_total+skipped_total+failed_total,
      progress=least(99,round(100.0*(created_total+updated_total+skipped_total+failed_total)/greatest(total_rows,1))::integer)
    where id=batch.id;
  end loop;

  update public.imports set
    status=case when failed_total=0 then 'completed' else 'failed' end,
    progress=100,current_stage='completed',created_count=created_total,updated_count=updated_total,
    skipped_count=skipped_total,failed_count=failed_total,
    committed_rows=created_total+updated_total,completed_at=statement_timestamp(),updated_at=statement_timestamp()
  where id=batch.id;
  insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,new_data,metadata)
  values(p_organization_id,auth.uid(),'product_import_commit','import',p_import_id,
    jsonb_build_object('created',created_total,'updated',updated_total,'skipped',skipped_total,'failed',failed_total),
    jsonb_build_object('import_batch_id',p_import_id,'strategy',batch.import_strategy));
  return query select created_total,updated_total,skipped_total,failed_total;
end;
$$;

create or replace function public.rollback_product_import(
  p_organization_id uuid, p_import_id uuid, p_reason text
)
returns table (rolled_back_rows integer, blocked_rows integer, detail text)
language plpgsql volatile security definer set search_path=pg_catalog,public
as $$
declare
  batch public.imports; link public.import_record_links; product_row public.products;
  rolled integer:=0; blocked integer:=0;
begin
  if not public.has_permission(p_organization_id,'product.import.rollback') then raise exception 'permission denied'; end if;
  if nullif(btrim(p_reason),'') is null then raise exception 'rollback reason is required'; end if;
  select * into batch from public.imports where organization_id=p_organization_id and id=p_import_id
    and entity_type='product' for update;
  if batch.id is null then raise exception 'product import not found'; end if;
  if batch.status='rolled_back' then return query select 0,0,'already rolled back'; return; end if;

  for link in select * from public.import_record_links where organization_id=p_organization_id
    and import_id=p_import_id and entity_type='product' order by created_at desc for update
  loop
    select * into product_row from public.products where organization_id=p_organization_id and id=link.entity_id for update;
    if product_row.id is null or product_row.updated_at is distinct from link.imported_version_at then
      blocked:=blocked+1; continue;
    end if;
    if link.before_snapshot is null then
      if exists(select 1 from public.quotation_items q where q.organization_id=p_organization_id and q.product_id=link.entity_id)
        or exists(select 1 from public.order_items o where o.organization_id=p_organization_id and o.product_id=link.entity_id)
        or exists(select 1 from public.opportunity_products o where o.organization_id=p_organization_id and o.product_id=link.entity_id) then
        blocked:=blocked+1; continue;
      end if;
      update public.products set deleted_at=statement_timestamp(),updated_by=auth.uid(),updated_at=statement_timestamp()
        where organization_id=p_organization_id and id=link.entity_id;
    else
      update public.products p set
        sku=link.before_snapshot->>'sku',name=link.before_snapshot->>'name',
        trade_name=nullif(link.before_snapshot->>'trade_name',''),brand_id=nullif(link.before_snapshot->>'brand_id','')::uuid,
        category_id=nullif(link.before_snapshot->>'category_id','')::uuid,
        unit_of_measure_id=nullif(link.before_snapshot->>'unit_of_measure_id','')::uuid,
        product_type=nullif(link.before_snapshot->>'product_type',''),description=nullif(link.before_snapshot->>'description',''),
        packaging=nullif(link.before_snapshot->>'packaging',''),
        specifications=coalesce(link.before_snapshot->'specifications','{}'::jsonb),
        storage_conditions=nullif(link.before_snapshot->>'storage_conditions',''),
        shelf_life_days=nullif(link.before_snapshot->>'shelf_life_days','')::integer,
        lead_time_days=nullif(link.before_snapshot->>'lead_time_days','')::integer,
        sale_price=(link.before_snapshot->>'sale_price')::numeric,currency_code=link.before_snapshot->>'currency_code',
        vat_rate=(link.before_snapshot->>'vat_rate')::numeric,business_status=link.before_snapshot->>'business_status',
        barcode=nullif(link.before_snapshot->>'barcode',''),part_number=nullif(link.before_snapshot->>'part_number',''),
        sales_notes=nullif(link.before_snapshot->>'sales_notes',''),updated_by=auth.uid(),updated_at=statement_timestamp()
      where p.organization_id=p_organization_id and p.id=link.entity_id;
    end if;
    update public.import_rows set status='rolled_back' where id=link.import_row_id;
    rolled:=rolled+1;
  end loop;
  update public.imports set status=case when blocked=0 then 'rolled_back' else 'rollback_blocked' end,
    rollback_reason=p_reason,rolled_back_at=statement_timestamp(),rolled_back_by=auth.uid(),updated_at=statement_timestamp()
  where id=batch.id;
  insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,new_data,metadata)
  values(p_organization_id,auth.uid(),'product_import_rollback','import',p_import_id,
    jsonb_build_object('rolled_back',rolled,'blocked',blocked,'reason',p_reason),
    jsonb_build_object('import_batch_id',p_import_id));
  return query select rolled,blocked,case when blocked=0 then 'rollback completed' else 'some rows changed or have dependencies' end;
end;
$$;

revoke all on function public.commit_product_import(uuid,uuid) from public,anon;
revoke all on function public.rollback_product_import(uuid,uuid,text) from public,anon;
grant execute on function public.commit_product_import(uuid,uuid) to authenticated;
grant execute on function public.rollback_product_import(uuid,uuid,text) to authenticated;

commit;
