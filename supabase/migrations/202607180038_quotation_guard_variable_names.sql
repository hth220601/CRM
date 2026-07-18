begin;

create or replace function app_private.guard_quotation_cost_snapshot()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  target_item_id uuid;
  target_organization_id uuid;
  version_locked boolean;
begin
  if tg_op = 'DELETE' then
    target_item_id := old.quotation_item_id;
    target_organization_id := old.organization_id;
  else
    target_item_id := new.quotation_item_id;
    target_organization_id := new.organization_id;
  end if;

  select version.finalized_at is not null
    into version_locked
  from public.quotation_items item
  join public.quotation_versions version
    on version.organization_id = item.organization_id
   and version.id = item.quotation_version_id
  where item.id = target_item_id
    and item.organization_id = target_organization_id
  for share of version;

  if coalesce(version_locked, true) then
    raise exception 'cost snapshots of a finalized quotation version are immutable';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function app_private.guard_quotation_item()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  target_version_id uuid;
  target_organization_id uuid;
  version_locked boolean;
begin
  if tg_op = 'DELETE' then
    target_version_id := old.quotation_version_id;
    target_organization_id := old.organization_id;
  else
    target_version_id := new.quotation_version_id;
    target_organization_id := new.organization_id;
  end if;

  select version.finalized_at is not null
    into version_locked
  from public.quotation_versions version
  where version.id = target_version_id
    and version.organization_id = target_organization_id
  for share;

  if coalesce(version_locked, true) then
    raise exception 'items of a finalized quotation version are immutable';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function app_private.guard_quotation_cost_snapshot()
  from public, anon, authenticated;
revoke all on function app_private.guard_quotation_item()
  from public, anon, authenticated;

commit;
