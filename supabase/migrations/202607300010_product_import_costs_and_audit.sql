begin;

create or replace function app_private.apply_product_import_cost()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  staged public.import_rows;
  existing_cost public.product_costs;
  imported_amount numeric;
  cost_id uuid;
begin
  if new.entity_type <> 'product' then return new; end if;
  select * into staged from public.import_rows
  where organization_id=new.organization_id and id=new.import_row_id;
  imported_amount := nullif(staged.normalized_data->>'cost_price','')::numeric;
  if imported_amount is null then return new; end if;

  select * into existing_cost from public.product_costs
  where organization_id=new.organization_id and product_id=new.entity_id
    and effective_from=current_date for update;

  if existing_cost.id is null then
    insert into public.product_costs(
      organization_id,product_id,amount,currency_code,effective_from,source,created_by
    ) values (
      new.organization_id,new.entity_id,imported_amount,
      coalesce(nullif(staged.normalized_data->>'currency_code',''),'VND'),
      current_date,'product_import:' || new.import_id::text,auth.uid()
    ) returning id into cost_id;
    new.metadata := new.metadata || jsonb_build_object(
      'cost_id',cost_id,'cost_imported_amount',imported_amount,'cost_before',null
    );
  else
    update public.product_costs set
      amount=imported_amount,
      currency_code=coalesce(nullif(staged.normalized_data->>'currency_code',''),existing_cost.currency_code),
      source='product_import:' || new.import_id::text
    where id=existing_cost.id;
    new.metadata := new.metadata || jsonb_build_object(
      'cost_id',existing_cost.id,'cost_imported_amount',imported_amount,
      'cost_before',jsonb_build_object(
        'amount',existing_cost.amount,'currency_code',existing_cost.currency_code,
        'source',existing_cost.source
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists product_import_apply_cost on public.import_record_links;
create trigger product_import_apply_cost
  before insert on public.import_record_links
  for each row execute function app_private.apply_product_import_cost();

create or replace function app_private.restore_product_import_costs()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  link record;
  current_cost public.product_costs;
begin
  if new.entity_type <> 'product'
     or new.status not in ('rolled_back','rollback_blocked')
     or old.status = new.status then
    return new;
  end if;
  for link in
    select l.metadata
    from public.import_record_links l
    join public.import_rows r
      on r.organization_id=l.organization_id and r.id=l.import_row_id
    where l.organization_id=new.organization_id and l.import_id=new.id
      and l.entity_type='product' and r.status='rolled_back'
      and l.metadata ? 'cost_id'
  loop
    select * into current_cost from public.product_costs
    where organization_id=new.organization_id
      and id=(link.metadata->>'cost_id')::uuid for update;
    if current_cost.id is null
       or current_cost.amount is distinct from (link.metadata->>'cost_imported_amount')::numeric then
      continue;
    end if;
    if link.metadata->'cost_before' is null
       or link.metadata->'cost_before' = 'null'::jsonb then
      delete from public.product_costs where id=current_cost.id;
    else
      update public.product_costs set
        amount=(link.metadata->'cost_before'->>'amount')::numeric,
        currency_code=link.metadata->'cost_before'->>'currency_code',
        source=nullif(link.metadata->'cost_before'->>'source','')
      where id=current_cost.id;
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists product_import_restore_costs on public.imports;
create trigger product_import_restore_costs
  after update of status on public.imports
  for each row execute function app_private.restore_product_import_costs();

create or replace function public.audit_import_error_download(
  p_organization_id uuid,
  p_import_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path=pg_catalog,public
as $$
begin
  if not public.has_permission(p_organization_id,'import_error_file.download') then
    raise exception 'permission denied';
  end if;
  if not exists (
    select 1 from public.imports where organization_id=p_organization_id and id=p_import_id
  ) then raise exception 'import not found'; end if;
  insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,metadata)
  values(p_organization_id,auth.uid(),'import_error_file_download','import',p_import_id,
    jsonb_build_object('import_batch_id',p_import_id));
end;
$$;

revoke all on function public.audit_import_error_download(uuid,uuid) from public,anon;
grant execute on function public.audit_import_error_download(uuid,uuid) to authenticated;

commit;
