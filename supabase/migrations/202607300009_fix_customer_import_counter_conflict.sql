begin;

create or replace function public.commit_customer_import(
  p_organization_id uuid,
  p_import_id uuid
)
returns table (
  imported_rows integer,
  failed_rows integer
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  import_row public.imports;
  staged_row public.import_rows;
  created_customer public.customers;
  imported_total integer := 0;
  failure_total integer := 0;
begin
  if not public.has_permission(p_organization_id, 'customers.import') then
    raise exception 'permission denied';
  end if;

  select * into import_row
  from public.imports
  where organization_id = p_organization_id
    and id = p_import_id
    and entity_type = 'customer'
  for update;

  if import_row.id is null then
    raise exception 'customer import not found';
  end if;
  if import_row.status = 'completed' then
    return query select import_row.committed_rows, 0;
    return;
  end if;
  if import_row.status not in ('validated', 'dry_run_complete') then
    raise exception 'import must pass validation and dry run first';
  end if;

  update public.imports
  set status = 'committing',
      updated_at = statement_timestamp()
  where id = import_row.id;

  for staged_row in
    select *
    from public.import_rows r
    where r.organization_id = p_organization_id
      and r.import_id = p_import_id
      and r.status = 'valid'
    order by r.row_number
    for update
  loop
    begin
      created_customer := public.create_customer(
        p_organization_id,
        staged_row.normalized_data
      );

      update public.import_rows
      set status = 'imported',
          imported_entity_id = created_customer.id,
          errors = '[]'::jsonb
      where id = staged_row.id;

      insert into public.import_record_links (
        organization_id,
        import_id,
        import_row_id,
        entity_type,
        entity_id
      )
      values (
        p_organization_id,
        p_import_id,
        staged_row.id,
        'customer',
        created_customer.id
      );

      imported_total := imported_total + 1;
    exception
      when others then
        update public.import_rows
        set status = 'invalid',
            errors = jsonb_build_array(
              jsonb_build_object('code', sqlstate, 'message', sqlerrm)
            )
        where id = staged_row.id;
        failure_total := failure_total + 1;
    end;
  end loop;

  update public.imports
  set status = case when failure_total = 0 then 'completed' else 'failed' end,
      committed_rows = imported_total,
      invalid_rows = import_row.invalid_rows + failure_total,
      completed_at = statement_timestamp()
  where id = import_row.id;

  return query select imported_total, failure_total;
end;
$$;

revoke all on function public.commit_customer_import(uuid, uuid) from public, anon;
grant execute on function public.commit_customer_import(uuid, uuid) to authenticated;

commit;
