begin;

create or replace function app_private.is_privileged_backend()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, auth
as $$
  select session_user in ('postgres', 'supabase_admin')
    or coalesce(auth.role(), '') = 'service_role';
$$;

create or replace function app_private.current_membership_id(
  p_organization_id uuid,
  p_user_id uuid default auth.uid()
)
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.id
  from public.memberships m
  join public.organizations o on o.id = m.organization_id
  where m.organization_id = p_organization_id
    and m.user_id = p_user_id
    and m.status = 'active'
    and o.status in ('trial', 'active', 'past_due')
    and o.deleted_at is null
  limit 1;
$$;

create or replace function public.is_active_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select app_private.current_membership_id(p_organization_id, auth.uid()) is not null;
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.platform_role = 'super_admin'
  );
$$;

create or replace function public.has_support_access(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.is_platform_admin()
    and exists (
      select 1
      from public.support_access_grants g
      where g.organization_id = p_organization_id
        and g.platform_user_id = auth.uid()
        and g.access_level = 'read_only'
        and g.revoked_at is null
        and g.starts_at <= statement_timestamp()
        and g.expires_at > statement_timestamp()
    );
$$;

create or replace function public.can_read_organization(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.is_active_member(p_organization_id)
    or public.has_support_access(p_organization_id);
$$;

create or replace function public.has_permission(
  p_organization_id uuid,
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
    from public.memberships m
    join public.roles r
      on r.organization_id = m.organization_id
     and r.id = m.role_id
     and r.deleted_at is null
    join public.role_permissions rp
      on rp.organization_id = m.organization_id
     and rp.role_id = m.role_id
    join public.permissions p on p.id = rp.permission_id
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and o.status in ('trial', 'active', 'past_due')
      and o.deleted_at is null
      and p.key = p_permission_key
  );
$$;

create or replace function app_private.current_data_scope(p_organization_id uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.data_scope
  from public.memberships m
  where m.organization_id = p_organization_id
    and m.user_id = auth.uid()
    and m.status = 'active'
  limit 1;
$$;

create or replace function public.is_team_member(
  p_organization_id uuid,
  p_team_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.team_members tm
    join public.memberships m
      on m.organization_id = tm.organization_id
     and m.id = tm.membership_id
    where tm.organization_id = p_organization_id
      and tm.team_id = p_team_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.can_read_scoped_record(
  p_organization_id uuid,
  p_permission_key text,
  p_owner_membership_id uuid,
  p_team_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  membership_id uuid;
  scope_key text;
begin
  if public.has_support_access(p_organization_id) then
    return true;
  end if;

  if not public.has_permission(p_organization_id, p_permission_key) then
    return false;
  end if;

  membership_id := app_private.current_membership_id(p_organization_id, auth.uid());
  scope_key := app_private.current_data_scope(p_organization_id);

  return case scope_key
    when 'all' then true
    when 'team' then
      p_owner_membership_id = membership_id
      or (p_team_id is not null and public.is_team_member(p_organization_id, p_team_id))
    when 'own' then p_owner_membership_id = membership_id
    else false
  end;
end;
$$;

create or replace function public.can_write_scoped_record(
  p_organization_id uuid,
  p_permission_key text,
  p_owner_membership_id uuid,
  p_team_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  membership_id uuid;
  scope_key text;
begin
  if not public.has_permission(p_organization_id, p_permission_key) then
    return false;
  end if;

  membership_id := app_private.current_membership_id(p_organization_id, auth.uid());
  scope_key := app_private.current_data_scope(p_organization_id);

  return case scope_key
    when 'all' then true
    when 'team' then
      p_owner_membership_id = membership_id
      or (p_team_id is not null and public.is_team_member(p_organization_id, p_team_id))
    when 'own' then p_owner_membership_id = membership_id
    else false
  end;
end;
$$;

create or replace function public.can_read_customer(
  p_organization_id uuid,
  p_customer_id uuid,
  p_permission_key text default 'customers.read'
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.customers c
    where c.organization_id = p_organization_id
      and c.id = p_customer_id
      and public.can_read_scoped_record(
        c.organization_id,
        p_permission_key,
        c.owner_membership_id,
        c.team_id
      )
  );
$$;

create or replace function public.can_write_customer(
  p_organization_id uuid,
  p_customer_id uuid,
  p_permission_key text default 'customers.write'
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.customers c
    where c.organization_id = p_organization_id
      and c.id = p_customer_id
      and public.can_write_scoped_record(
        c.organization_id,
        p_permission_key,
        c.owner_membership_id,
        c.team_id
      )
  );
$$;

create or replace function public.can_read_contact(
  p_organization_id uuid,
  p_contact_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.contacts c
    where c.organization_id = p_organization_id
      and c.id = p_contact_id
      and public.can_read_scoped_record(
        c.organization_id,
        'contacts.read',
        c.owner_membership_id,
        c.team_id
      )
  );
$$;

create or replace function public.can_write_contact(
  p_organization_id uuid,
  p_contact_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.contacts c
    where c.organization_id = p_organization_id
      and c.id = p_contact_id
      and public.can_write_scoped_record(
        c.organization_id,
        'contacts.write',
        c.owner_membership_id,
        c.team_id
      )
  );
$$;

create or replace function public.can_read_opportunity(
  p_organization_id uuid,
  p_opportunity_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.opportunities o
    where o.organization_id = p_organization_id
      and o.id = p_opportunity_id
      and public.can_read_scoped_record(
        o.organization_id,
        'opportunities.read',
        o.owner_membership_id,
        o.team_id
      )
  );
$$;

create or replace function public.can_write_opportunity(
  p_organization_id uuid,
  p_opportunity_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.opportunities o
    where o.organization_id = p_organization_id
      and o.id = p_opportunity_id
      and public.can_write_scoped_record(
        o.organization_id,
        'opportunities.write',
        o.owner_membership_id,
        o.team_id
      )
  );
$$;

create or replace function public.can_read_activity(
  p_organization_id uuid,
  p_activity_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.activities a
    where a.organization_id = p_organization_id
      and a.id = p_activity_id
      and public.can_read_scoped_record(
        a.organization_id,
        'activities.read',
        a.owner_membership_id,
        a.team_id
      )
  );
$$;

create or replace function public.can_write_activity(
  p_organization_id uuid,
  p_activity_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.activities a
    where a.organization_id = p_organization_id
      and a.id = p_activity_id
      and public.can_write_scoped_record(
        a.organization_id,
        'activities.write',
        a.owner_membership_id,
        a.team_id
      )
  );
$$;

create or replace function public.can_read_quotation(
  p_organization_id uuid,
  p_quotation_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.quotations q
    where q.organization_id = p_organization_id
      and q.id = p_quotation_id
      and public.can_read_scoped_record(
        q.organization_id,
        'quotations.read',
        q.owner_membership_id,
        q.team_id
      )
  );
$$;

create or replace function public.can_write_quotation(
  p_organization_id uuid,
  p_quotation_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.quotations q
    where q.organization_id = p_organization_id
      and q.id = p_quotation_id
      and public.can_write_scoped_record(
        q.organization_id,
        'quotations.write',
        q.owner_membership_id,
        q.team_id
      )
  );
$$;

create or replace function public.can_read_order(
  p_organization_id uuid,
  p_order_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.orders o
    where o.organization_id = p_organization_id
      and o.id = p_order_id
      and public.can_read_scoped_record(
        o.organization_id,
        'orders.read',
        o.owner_membership_id,
        o.team_id
      )
  );
$$;

create or replace function public.can_write_order(
  p_organization_id uuid,
  p_order_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.orders o
    where o.organization_id = p_organization_id
      and o.id = p_order_id
      and public.can_write_scoped_record(
        o.organization_id,
        'orders.write',
        o.owner_membership_id,
        o.team_id
      )
  );
$$;

create or replace function public.can_read_entity(
  p_organization_id uuid,
  p_entity_type text,
  p_entity_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  return case p_entity_type
    when 'customer' then public.can_read_customer(p_organization_id, p_entity_id)
    when 'contact' then public.can_read_contact(p_organization_id, p_entity_id)
    when 'opportunity' then public.can_read_opportunity(p_organization_id, p_entity_id)
    when 'activity' then public.can_read_activity(p_organization_id, p_entity_id)
    when 'quotation' then public.can_read_quotation(p_organization_id, p_entity_id)
    when 'quotation_version' then exists (
      select 1 from public.quotation_versions v
      where v.organization_id = p_organization_id and v.id = p_entity_id
        and public.can_read_quotation(v.organization_id, v.quotation_id)
    )
    when 'order' then public.can_read_order(p_organization_id, p_entity_id)
    when 'delivery' then exists (
      select 1 from public.deliveries d
      where d.organization_id = p_organization_id and d.id = p_entity_id
        and public.can_read_order(d.organization_id, d.order_id)
    )
    when 'payment' then public.has_permission(p_organization_id, 'payments.read')
      or public.has_support_access(p_organization_id)
    when 'product' then public.has_permission(p_organization_id, 'products.read')
      or public.has_support_access(p_organization_id)
    when 'support_case' then exists (
      select 1 from public.support_cases s
      where s.organization_id = p_organization_id and s.id = p_entity_id
        and public.can_read_scoped_record(
          s.organization_id, 'customers.read', s.owner_membership_id, s.team_id
        )
    )
    when 'marketing_touchpoint' then exists (
      select 1 from public.marketing_touchpoints m
      where m.organization_id = p_organization_id and m.id = p_entity_id
        and public.can_read_scoped_record(
          m.organization_id, 'customers.read', m.owner_membership_id, m.team_id
        )
    )
    else false
  end;
end;
$$;

create or replace function public.can_write_entity(
  p_organization_id uuid,
  p_entity_type text,
  p_entity_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  return case p_entity_type
    when 'customer' then public.can_write_customer(p_organization_id, p_entity_id)
    when 'contact' then public.can_write_contact(p_organization_id, p_entity_id)
    when 'opportunity' then public.can_write_opportunity(p_organization_id, p_entity_id)
    when 'activity' then public.can_write_activity(p_organization_id, p_entity_id)
    when 'quotation' then public.can_write_quotation(p_organization_id, p_entity_id)
    when 'quotation_version' then exists (
      select 1 from public.quotation_versions v
      where v.organization_id = p_organization_id and v.id = p_entity_id
        and public.can_write_quotation(v.organization_id, v.quotation_id)
        and v.lifecycle_state = 'draft'
    )
    when 'order' then public.can_write_order(p_organization_id, p_entity_id)
    when 'delivery' then public.has_permission(p_organization_id, 'deliveries.write')
    when 'payment' then public.has_permission(p_organization_id, 'payments.write')
    when 'product' then public.has_permission(p_organization_id, 'products.write')
    when 'support_case' then exists (
      select 1 from public.support_cases s
      where s.organization_id = p_organization_id and s.id = p_entity_id
        and public.can_write_scoped_record(
          s.organization_id, 'customers.write', s.owner_membership_id, s.team_id
        )
    )
    when 'marketing_touchpoint' then exists (
      select 1 from public.marketing_touchpoints m
      where m.organization_id = p_organization_id and m.id = p_entity_id
        and public.can_write_scoped_record(
          m.organization_id, 'customers.write', m.owner_membership_id, m.team_id
        )
    )
    else false
  end;
end;
$$;

create or replace function public.storage_organization_id(p_name text)
returns uuid
language plpgsql
immutable
set search_path = pg_catalog
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception
  when invalid_text_representation then
    return null;
end;
$$;

create or replace function app_private.prevent_tenant_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'organization_id is immutable';
  end if;
  return new;
end;
$$;

create or replace function app_private.guard_soft_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  permission_key text := tg_argv[0];
begin
  if new.deleted_at is distinct from old.deleted_at
     and not app_private.is_privileged_backend()
     and not public.has_permission(old.organization_id, permission_key) then
    raise exception 'permission denied for archive or restore';
  end if;
  return new;
end;
$$;

create or replace function app_private.calculate_quotation_item()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  base_amount numeric(20,4);
begin
  base_amount := round(new.quantity * new.unit_price, 4);

  if new.discount_type = 'percentage' then
    if new.discount_value > 100 then
      raise exception 'percentage discount cannot exceed 100';
    end if;
    new.discount_amount := round(base_amount * new.discount_value / 100, 4);
  elsif new.discount_type = 'amount' then
    new.discount_amount := new.discount_value;
  else
    new.discount_amount := 0;
  end if;

  if new.discount_amount > base_amount then
    raise exception 'discount cannot exceed line base amount';
  end if;

  new.net_amount := base_amount - new.discount_amount;
  new.tax_amount := round(new.net_amount * new.vat_rate / 100, 4);
  new.gross_amount := new.net_amount + new.tax_amount;
  return new;
end;
$$;

create or replace function app_private.guard_quotation_version()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if tg_op = 'DELETE' then
    if old.finalized_at is not null then
      raise exception 'finalized quotation versions are immutable';
    end if;
    return old;
  end if;

  if old.finalized_at is not null then
    if current_setting('app.allow_quote_supersede', true) = 'on'
       and (to_jsonb(new) - array['lifecycle_state', 'superseded_at'])
         = (to_jsonb(old) - array['lifecycle_state', 'superseded_at'])
       and old.lifecycle_state = 'finalized'
       and new.lifecycle_state = 'superseded'
       and new.superseded_at is not null then
      return new;
    end if;
    raise exception 'finalized quotation versions are immutable';
  end if;

  if new.organization_id is distinct from old.organization_id
     or new.quotation_id is distinct from old.quotation_id
     or new.version_number is distinct from old.version_number then
    raise exception 'quotation version identity is immutable';
  end if;
  return new;
end;
$$;

create or replace function app_private.guard_quotation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.number is distinct from old.number
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'quotation identity fields are immutable';
  end if;

  if old.status <> 'draft'
     and row(
       new.customer_id,
       new.contact_id,
       new.opportunity_id,
       new.owner_membership_id,
       new.team_id,
       new.current_version_id
     ) is distinct from row(
       old.customer_id,
       old.contact_id,
       old.opportunity_id,
       old.owner_membership_id,
       old.team_id,
       old.current_version_id
     )
     and not (
       coalesce(
         current_setting('app.allow_customer_merge_relink', true),
         ''
       ) = 'on'
       and new.customer_id is distinct from old.customer_id
       and row(
         new.contact_id,
         new.opportunity_id,
         new.owner_membership_id,
         new.team_id,
         new.current_version_id
       ) is not distinct from row(
         old.contact_id,
         old.opportunity_id,
         old.owner_membership_id,
         old.team_id,
         old.current_version_id
       )
     ) then
    raise exception 'commercial relationships of a submitted quotation are immutable';
  end if;

  if new.status is distinct from old.status
     and not app_private.is_privileged_backend() then
    if coalesce(
      current_setting('app.allow_quote_status_change', true),
      ''
    ) <> 'on' then
      raise exception 'quotation status changes require an authorized RPC';
    end if;
    if not (
      (old.status = 'draft' and new.status in ('pending_approval', 'approved'))
      or (
        old.status = 'pending_approval'
        and new.status in ('approved', 'draft')
      )
      or (old.status = 'approved' and new.status in ('sent', 'cancelled'))
      or (
        old.status in ('sent', 'viewed')
        and new.status in ('viewed', 'accepted', 'rejected', 'expired', 'cancelled')
      )
      or (old.status in ('rejected', 'expired') and new.status = 'draft')
    ) then
      raise exception 'invalid quotation status transition';
    end if;
  end if;
  return new;
end;
$$;

create or replace function app_private.guard_quotation_cost_snapshot()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  item_id uuid;
  organization_id uuid;
  version_locked boolean;
begin
  if tg_op = 'DELETE' then
    item_id := old.quotation_item_id;
    organization_id := old.organization_id;
  else
    item_id := new.quotation_item_id;
    organization_id := new.organization_id;
  end if;

  select v.finalized_at is not null
    into version_locked
  from public.quotation_items i
  join public.quotation_versions v
    on v.organization_id = i.organization_id
   and v.id = i.quotation_version_id
  where i.id = item_id
    and i.organization_id = organization_id
  for share of v;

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
  version_id uuid;
  organization_id uuid;
  version_locked boolean;
begin
  if tg_op = 'DELETE' then
    version_id := old.quotation_version_id;
    organization_id := old.organization_id;
  else
    version_id := new.quotation_version_id;
    organization_id := new.organization_id;
  end if;

  select v.finalized_at is not null
    into version_locked
  from public.quotation_versions v
  where v.id = version_id
    and v.organization_id = organization_id
  for share;

  if coalesce(version_locked, true) then
    raise exception 'items of a finalized quotation version are immutable';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function public.finalize_quotation_version(p_version_id uuid)
returns public.quotation_versions
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  version_row public.quotation_versions;
  quote_row public.quotations;
  calculated_subtotal numeric(20,4);
  calculated_discount numeric(20,4);
  calculated_tax numeric(20,4);
  calculated_items_total numeric(20,4);
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  select *
    into version_row
  from public.quotation_versions
  where id = p_version_id
  for update;

  if not found then
    raise exception 'quotation version not found';
  end if;

  select *
    into quote_row
  from public.quotations
  where organization_id = version_row.organization_id
    and id = version_row.quotation_id
  for update;

  if not public.can_write_quotation(quote_row.organization_id, quote_row.id) then
    raise exception 'permission denied';
  end if;

  if version_row.finalized_at is not null then
    return version_row;
  end if;

  if not exists (
    select 1
    from public.quotation_items i
    where i.organization_id = version_row.organization_id
      and i.quotation_version_id = version_row.id
  ) then
    raise exception 'quotation version must contain at least one item';
  end if;

  select
    coalesce(sum(round(i.quantity * i.unit_price, 4)), 0),
    coalesce(sum(i.discount_amount), 0),
    coalesce(sum(i.tax_amount), 0),
    coalesce(sum(i.gross_amount), 0)
  into
    calculated_subtotal,
    calculated_discount,
    calculated_tax,
    calculated_items_total
  from public.quotation_items i
  where i.organization_id = version_row.organization_id
    and i.quotation_version_id = version_row.id;

  update public.quotation_versions
  set subtotal = calculated_subtotal,
      discount_total = calculated_discount,
      tax_total = calculated_tax,
      grand_total = calculated_items_total + shipping_amount + rounding_adjustment,
      base_currency_total = round(
        (calculated_items_total + shipping_amount + rounding_adjustment) * exchange_rate,
        4
      ),
      lifecycle_state = 'finalized',
      finalized_at = statement_timestamp(),
      finalized_by = auth.uid()
  where id = version_row.id
  returning * into version_row;

  perform set_config('app.allow_quote_supersede', 'on', true);

  update public.quotation_versions
  set lifecycle_state = 'superseded',
      superseded_at = statement_timestamp()
  where organization_id = version_row.organization_id
    and quotation_id = version_row.quotation_id
    and id <> version_row.id
    and lifecycle_state = 'finalized';

  update public.quotations
  set current_version_id = version_row.id,
      updated_by = auth.uid()
  where organization_id = version_row.organization_id
    and id = version_row.quotation_id;

  return version_row;
end;
$$;

create or replace function app_private.calculate_order_item()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  base_amount numeric(20,4);
begin
  base_amount := round(new.quantity * new.unit_price, 4);
  if new.discount_amount > base_amount then
    raise exception 'discount cannot exceed line base amount';
  end if;
  new.net_amount := base_amount - new.discount_amount;
  new.tax_amount := round(new.net_amount * new.vat_rate / 100, 4);
  new.gross_amount := new.net_amount + new.tax_amount;
  return new;
end;
$$;

create or replace function app_private.guard_order_cost_snapshot()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  item_id uuid;
  organization_id uuid;
  order_status text;
begin
  if tg_op = 'DELETE' then
    item_id := old.order_item_id;
    organization_id := old.organization_id;
  else
    item_id := new.order_item_id;
    organization_id := new.organization_id;
  end if;

  select o.status
    into order_status
  from public.order_items i
  join public.orders o
    on o.organization_id = i.organization_id
   and o.id = i.order_id
  where i.id = item_id
    and i.organization_id = organization_id
  for share of o;

  if coalesce(order_status, 'missing') <> 'draft' then
    raise exception 'cost snapshots of a confirmed order are immutable';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function app_private.guard_order_item()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  target_order_id uuid;
  organization_id uuid;
  order_status text;
begin
  if tg_op = 'DELETE' then
    target_order_id := old.order_id;
    organization_id := old.organization_id;
  else
    target_order_id := new.order_id;
    organization_id := new.organization_id;
  end if;

  select o.status
    into order_status
  from public.orders o
  where o.id = target_order_id
    and o.organization_id = organization_id
  for share;

  if coalesce(order_status, 'missing') <> 'draft' then
    raise exception 'commercial fields of a confirmed order are immutable';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function app_private.guard_order()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'confirmed orders cannot be deleted';
    end if;
    return old;
  end if;

  if old.status <> 'draft'
     and not (
       coalesce(
         current_setting('app.allow_customer_merge_relink', true),
         ''
       ) = 'on'
       and (to_jsonb(new) - array[
         'customer_id', 'updated_by', 'updated_at'
       ]) = (to_jsonb(old) - array[
         'customer_id', 'updated_by', 'updated_at'
       ])
     )
     and (to_jsonb(new) - array[
       'status', 'payment_status', 'delivery_status',
       'expected_delivery_date', 'confirmed_at', 'confirmed_by',
       'cancelled_at', 'updated_by', 'updated_at'
     ]) <> (to_jsonb(old) - array[
       'status', 'payment_status', 'delivery_status',
       'expected_delivery_date', 'confirmed_at', 'confirmed_by',
       'cancelled_at', 'updated_by', 'updated_at'
     ]) then
    raise exception 'commercial fields of a confirmed order are immutable';
  end if;

  if new.status is distinct from old.status
     and not (
       (old.status = 'draft' and new.status in ('confirmed', 'cancelled'))
       or (old.status = 'confirmed' and new.status in ('processing', 'cancelled'))
       or (
         old.status = 'processing'
         and new.status in ('partially_delivered', 'delivered', 'cancelled')
       )
       or (
         old.status = 'partially_delivered'
         and new.status in ('delivered', 'cancelled')
       )
       or (old.status = 'delivered' and new.status = 'completed')
     ) then
    raise exception 'invalid order status transition';
  end if;

  if new.status is not distinct from old.status then
    if row(new.confirmed_at, new.confirmed_by, new.cancelled_at)
       is distinct from
       row(old.confirmed_at, old.confirmed_by, old.cancelled_at) then
      raise exception 'order lifecycle timestamps are system managed';
    end if;
  else
    if new.status = 'confirmed' then
      new.confirmed_at := statement_timestamp();
      new.confirmed_by := auth.uid();
    else
      new.confirmed_at := old.confirmed_at;
      new.confirmed_by := old.confirmed_by;
    end if;

    if new.status = 'cancelled' then
      new.cancelled_at := statement_timestamp();
    else
      new.cancelled_at := old.cancelled_at;
    end if;
  end if;
  return new;
end;
$$;

create or replace function app_private.track_order_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  previous_status text;
begin
  if tg_op = 'INSERT' then
    previous_status := null;
  elsif new.status is distinct from old.status then
    previous_status := old.status;
  else
    return new;
  end if;

  insert into public.order_status_history (
    organization_id,
    order_id,
    from_status,
    to_status,
    changed_by
  )
  values (
    new.organization_id,
    new.id,
    previous_status,
    new.status,
    auth.uid()
  );
  return new;
end;
$$;

create or replace function app_private.guard_payment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if tg_op = 'UPDATE'
     and old.status = 'draft'
     and not app_private.is_privileged_backend() then
    if new.status is distinct from old.status then
      if new.status <> 'posted'
         or coalesce(
           current_setting('app.allow_payment_post', true),
           ''
         ) <> 'on' then
        raise exception 'payment posting requires an authorized RPC';
      end if;
      new.posted_at := statement_timestamp();
      new.posted_by := auth.uid();
    elsif row(
      new.posted_at,
      new.posted_by,
      new.reversed_at,
      new.reversed_by,
      new.reversal_of_payment_id
    ) is distinct from row(
      old.posted_at,
      old.posted_by,
      old.reversed_at,
      old.reversed_by,
      old.reversal_of_payment_id
    ) then
      raise exception 'payment lifecycle fields are system managed';
    end if;
  end if;

  if old.status in ('posted', 'reversed')
     and not app_private.is_privileged_backend() then
    if tg_op = 'UPDATE' then
      if coalesce(
           current_setting('app.allow_customer_merge_relink', true),
           ''
         ) = 'on'
         and (to_jsonb(new) - array[
           'customer_id', 'updated_by', 'updated_at'
         ]) = (to_jsonb(old) - array[
           'customer_id', 'updated_by', 'updated_at'
         ]) then
        return new;
      end if;
    end if;
    raise exception 'posted or reversed payments are immutable';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function app_private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  old_json jsonb;
  new_json jsonb;
  org_id uuid;
  row_id uuid;
begin
  if current_setting('app.audit_disabled', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  old_json := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  new_json := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  org_id := coalesce(
    nullif(new_json ->> 'organization_id', '')::uuid,
    nullif(old_json ->> 'organization_id', '')::uuid
  );
  row_id := coalesce(
    nullif(new_json ->> 'id', '')::uuid,
    nullif(old_json ->> 'id', '')::uuid
  );

  old_json := old_json - array[
    'token_hash', 'content_rich', 'body_html_sanitized',
    'redacted_request_summary', 'redacted_response_summary'
  ];
  new_json := new_json - array[
    'token_hash', 'content_rich', 'body_html_sanitized',
    'redacted_request_summary', 'redacted_response_summary'
  ];

  insert into public.audit_logs (
    organization_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    request_id,
    old_data,
    new_data
  )
  values (
    org_id,
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    row_id,
    nullif(
      coalesce(
        nullif(current_setting('request.headers', true), ''),
        '{}'
      )::jsonb ->> 'x-request-id',
      ''
    ),
    old_json,
    new_json
  );

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function public.next_document_number(
  p_organization_id uuid,
  p_entity_type text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  sequence_row public.number_sequences;
  permission_key text;
  current_reset_key text;
  issued_value bigint;
begin
  permission_key := case p_entity_type
    when 'customer' then 'customers.write'
    when 'opportunity' then 'opportunities.write'
    when 'quotation' then 'quotations.write'
    when 'order' then 'orders.write'
    else null
  end;

  if permission_key is null
     or not public.has_permission(p_organization_id, permission_key) then
    raise exception 'permission denied';
  end if;

  select *
    into sequence_row
  from public.number_sequences
  where organization_id = p_organization_id
    and entity_type = p_entity_type
  for update;

  if not found then
    raise exception 'number sequence not configured';
  end if;

  current_reset_key := case sequence_row.reset_period
    when 'year' then to_char(current_date, 'YYYY')
    when 'month' then to_char(current_date, 'YYYYMM')
    else 'never'
  end;

  if sequence_row.last_reset_key is distinct from current_reset_key
     and sequence_row.reset_period <> 'never' then
    issued_value := 1;
    update public.number_sequences
    set next_value = 2,
        last_reset_key = current_reset_key,
        updated_by = auth.uid()
    where id = sequence_row.id;
  else
    issued_value := sequence_row.next_value;
    update public.number_sequences
    set next_value = next_value + 1,
        last_reset_key = current_reset_key,
        updated_by = auth.uid()
    where id = sequence_row.id;
  end if;

  return sequence_row.prefix
    || case
      when sequence_row.date_pattern = '' then ''
      else '-' || to_char(current_date, sequence_row.date_pattern)
    end
    || '-' || lpad(issued_value::text, sequence_row.padding, '0');
end;
$$;

create or replace function public.create_organization(
  p_name text,
  p_slug text,
  p_industry text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  user_id uuid := auth.uid();
  organization_id uuid := extensions.gen_random_uuid();
  role_row record;
  owner_role_id uuid;
  default_pipeline_id uuid := extensions.gen_random_uuid();
  trial_plan_id uuid;
begin
  if user_id is null then
    raise exception 'authentication required';
  end if;
  if btrim(p_name) = '' then
    raise exception 'organization name is required';
  end if;
  if p_slug <> lower(p_slug)
     or p_slug !~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$' then
    raise exception 'invalid organization slug';
  end if;

  insert into public.organizations (
    id, slug, name, industry, status, trial_ends_at, created_by
  )
  values (
    organization_id,
    p_slug,
    btrim(p_name),
    nullif(btrim(p_industry), ''),
    'trial',
    statement_timestamp() + interval '14 days',
    user_id
  );

  insert into public.organization_settings (
    organization_id, workspace_name, created_by
  )
  values (organization_id, btrim(p_name), user_id);

  for role_row in
    select *
    from (
      values
        ('owner', 'Organization Owner', 'all'),
        ('admin', 'Organization Admin', 'all'),
        ('sales_manager', 'Sales Manager', 'team'),
        ('sales_representative', 'Sales Representative', 'own'),
        ('accountant', 'Accountant', 'all'),
        ('warehouse', 'Warehouse / Operations', 'all'),
        ('viewer', 'Viewer', 'own')
    ) as r(key, name, data_scope)
  loop
    insert into public.roles (
      organization_id, key, name, is_system, created_by
    )
    values (
      organization_id, role_row.key, role_row.name, true, user_id
    )
    returning id into owner_role_id;

    if role_row.key = 'owner' then
      insert into public.role_permissions (
        organization_id, role_id, permission_id, created_by
      )
      select organization_id, owner_role_id, p.id, user_id
      from public.permissions p;
    elsif role_row.key = 'admin' then
      insert into public.role_permissions (
        organization_id, role_id, permission_id, created_by
      )
      select organization_id, owner_role_id, p.id, user_id
      from public.permissions p
      where p.key <> 'billing.manage';
    elsif role_row.key = 'sales_manager' then
      insert into public.role_permissions (
        organization_id, role_id, permission_id, created_by
      )
      select organization_id, owner_role_id, p.id, user_id
      from public.permissions p
      where p.key = any(array[
        'organization.read', 'members.read', 'customers.read', 'customers.write',
        'customers.import', 'customers.export', 'contacts.read', 'contacts.write',
        'activities.read', 'activities.write', 'opportunities.read', 'opportunities.write',
        'products.read', 'quotations.read', 'quotations.write', 'quotations.approve',
        'quotations.export', 'orders.read', 'orders.write', 'targets.write',
        'reports.read', 'reports.export', 'reports.share', 'files.read', 'files.write',
        'settings.read', 'ai.use'
      ]);
    elsif role_row.key = 'sales_representative' then
      insert into public.role_permissions (
        organization_id, role_id, permission_id, created_by
      )
      select organization_id, owner_role_id, p.id, user_id
      from public.permissions p
      where p.key = any(array[
        'organization.read', 'customers.read', 'customers.write',
        'contacts.read', 'contacts.write', 'activities.read', 'activities.write',
        'opportunities.read', 'opportunities.write', 'products.read',
        'quotations.read', 'quotations.write', 'quotations.export', 'orders.read',
        'orders.write', 'reports.read', 'files.read', 'files.write', 'settings.read',
        'ai.use'
      ]);
    elsif role_row.key = 'accountant' then
      insert into public.role_permissions (
        organization_id, role_id, permission_id, created_by
      )
      select organization_id, owner_role_id, p.id, user_id
      from public.permissions p
      where p.key = any(array[
        'organization.read', 'customers.read', 'contacts.read', 'products.read',
        'quotations.read', 'orders.read', 'payments.read', 'payments.write',
        'reports.read', 'reports.export', 'files.read', 'files.write'
      ]);
    elsif role_row.key = 'warehouse' then
      insert into public.role_permissions (
        organization_id, role_id, permission_id, created_by
      )
      select organization_id, owner_role_id, p.id, user_id
      from public.permissions p
      where p.key = any(array[
        'organization.read', 'products.read', 'orders.read',
        'deliveries.read', 'deliveries.write', 'files.read', 'files.write'
      ]);
    else
      insert into public.role_permissions (
        organization_id, role_id, permission_id, created_by
      )
      select organization_id, owner_role_id, p.id, user_id
      from public.permissions p
      where p.key = any(array[
        'organization.read', 'customers.read', 'contacts.read', 'activities.read',
        'opportunities.read', 'products.read', 'quotations.read', 'orders.read',
        'reports.read', 'files.read', 'settings.read'
      ]);
    end if;

    if role_row.key = 'owner' then
      insert into public.memberships (
        organization_id, user_id, role_id, data_scope, status,
        joined_at, created_by
      )
      values (
        organization_id, user_id, owner_role_id, 'all', 'active',
        statement_timestamp(), user_id
      );
    end if;
  end loop;

  insert into public.pipelines (
    id, organization_id, key, name, is_default, created_by
  )
  values (
    default_pipeline_id, organization_id, 'default', 'Quy trình bán hàng', true, user_id
  );

  insert into public.pipeline_stages (
    organization_id, pipeline_id, key, name, probability, stage_type, sort_order, created_by
  )
  values
    (organization_id, default_pipeline_id, 'lead', 'Lead', 10, 'open', 10, user_id),
    (organization_id, default_pipeline_id, 'qualified', 'Đã xác minh', 20, 'open', 20, user_id),
    (organization_id, default_pipeline_id, 'needs_discovery', 'Đã tìm hiểu nhu cầu', 35, 'open', 30, user_id),
    (organization_id, default_pipeline_id, 'solution', 'Đề xuất giải pháp', 50, 'open', 40, user_id),
    (organization_id, default_pipeline_id, 'quoted', 'Đã gửi báo giá', 65, 'open', 50, user_id),
    (organization_id, default_pipeline_id, 'negotiation', 'Đàm phán', 75, 'open', 60, user_id),
    (organization_id, default_pipeline_id, 'decision', 'Chờ quyết định', 85, 'open', 70, user_id),
    (organization_id, default_pipeline_id, 'won', 'Won', 100, 'won', 80, user_id),
    (organization_id, default_pipeline_id, 'lost', 'Lost', 0, 'lost', 90, user_id);

  insert into public.customer_types (
    organization_id, key, name, sort_order, created_by
  )
  select organization_id, t.key, t.name, t.sort_order, user_id
  from (
    values
      ('hospital', 'Bệnh viện', 10),
      ('pharma_factory', 'Nhà máy dược', 20),
      ('biotechnology', 'Công ty công nghệ sinh học', 30),
      ('testing_center', 'Trung tâm kiểm nghiệm', 40),
      ('laboratory', 'Phòng thí nghiệm', 50),
      ('university', 'Trường đại học', 60),
      ('research_institute', 'Viện nghiên cứu', 70),
      ('food_company', 'Công ty thực phẩm', 80),
      ('seafood_company', 'Công ty thủy sản', 90),
      ('distributor', 'Nhà phân phối', 100),
      ('other', 'Khách hàng khác', 110)
  ) as t(key, name, sort_order);

  insert into public.activity_types (
    organization_id, key, name, sort_order, created_by
  )
  select organization_id, a.key, a.name, a.sort_order, user_id
  from (
    values
      ('task', 'Nhiệm vụ', 10),
      ('call', 'Cuộc gọi', 20),
      ('meeting', 'Cuộc họp', 30),
      ('email_follow_up', 'Email follow-up', 40),
      ('customer_visit', 'Thăm khách hàng', 50),
      ('product_demo', 'Demo sản phẩm', 60),
      ('sample_delivery', 'Gửi mẫu', 70),
      ('customer_care', 'Chăm sóc khách hàng', 80),
      ('payment_reminder', 'Nhắc thanh toán', 90),
      ('delivery_reminder', 'Nhắc giao hàng', 100)
  ) as a(key, name, sort_order);

  insert into public.units_of_measure (organization_id, code, name)
  values
    (organization_id, 'EA', 'Cái'),
    (organization_id, 'BOX', 'Hộp'),
    (organization_id, 'KIT', 'Bộ'),
    (organization_id, 'PACK', 'Gói'),
    (organization_id, 'BTL', 'Chai');

  insert into public.number_sequences (
    organization_id, entity_type, prefix, date_pattern, created_by
  )
  values
    (organization_id, 'customer', 'CUS', 'YYYY', user_id),
    (organization_id, 'opportunity', 'OPP', 'YYYY', user_id),
    (organization_id, 'quotation', 'QUO', 'YYYY', user_id),
    (organization_id, 'order', 'ORD', 'YYYY', user_id);

  select p.id into trial_plan_id
  from public.plans p
  where p.key = 'free_trial';

  insert into public.subscriptions (
    organization_id, plan_id, provider, status, trial_ends_at, created_by
  )
  values (
    organization_id,
    trial_plan_id,
    'internal',
    'trialing',
    statement_timestamp() + interval '14 days',
    user_id
  );

  return organization_id;
end;
$$;

create or replace function public.accept_invitation(p_token text)
returns table (
  organization_id uuid,
  organization_slug text
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  invitation_row public.invitations;
  user_id uuid := auth.uid();
  user_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  membership_id uuid;
begin
  if user_id is null or user_email = '' then
    raise exception 'authenticated email is required';
  end if;

  select *
    into invitation_row
  from public.invitations i
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and i.status = 'pending'
  for update;

  if not found
     or invitation_row.expires_at <= statement_timestamp()
     or invitation_row.normalized_email <> user_email then
    raise exception 'invitation is invalid or expired';
  end if;

  insert into public.memberships (
    organization_id, user_id, role_id, data_scope, status,
    joined_at, invited_by, created_by
  )
  values (
    invitation_row.organization_id,
    user_id,
    invitation_row.role_id,
    invitation_row.data_scope,
    'active',
    statement_timestamp(),
    invitation_row.invited_by,
    invitation_row.invited_by
  )
  on conflict (organization_id, user_id) do update
  set role_id = excluded.role_id,
      data_scope = excluded.data_scope,
      status = 'active',
      joined_at = coalesce(public.memberships.joined_at, statement_timestamp()),
      updated_by = user_id
  returning id into membership_id;

  if invitation_row.team_id is not null then
    insert into public.team_members (
      organization_id,
      team_id,
      membership_id,
      created_by
    )
    values (
      invitation_row.organization_id,
      invitation_row.team_id,
      membership_id,
      invitation_row.invited_by
    )
    on conflict (organization_id, team_id, membership_id) do nothing;
  end if;

  update public.invitations
  set status = 'accepted',
      accepted_by = user_id,
      accepted_at = statement_timestamp()
  where id = invitation_row.id;

  return query
  select o.id, o.slug
  from public.organizations o
  where o.id = invitation_row.organization_id;
end;
$$;

create or replace function public.create_organization_with_owner(
  p_name text,
  p_slug text,
  p_industry text,
  p_currency char(3),
  p_timezone text,
  p_default_tax_rate numeric
)
returns table (
  organization_id uuid,
  organization_slug text
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  created_organization_id uuid;
begin
  if p_currency !~ '^[A-Z]{3}$' then
    raise exception 'currency must be an uppercase ISO-4217 code';
  end if;
  if btrim(p_timezone) = '' then
    raise exception 'timezone is required';
  end if;
  if p_default_tax_rate < 0 or p_default_tax_rate > 100 then
    raise exception 'default tax rate must be between 0 and 100';
  end if;

  created_organization_id := public.create_organization(
    p_name,
    p_slug,
    p_industry
  );

  update public.organization_settings
  set currency_code = p_currency,
      timezone = p_timezone,
      default_vat_rate = p_default_tax_rate,
      updated_by = auth.uid()
  where public.organization_settings.organization_id = created_organization_id;

  return query select created_organization_id, p_slug;
end;
$$;

create or replace function public.get_my_membership_context(
  p_organization_id uuid default null
)
returns table (
  user_id uuid,
  membership_id uuid,
  profile jsonb,
  organization_id uuid,
  organization_slug text,
  organization_name text,
  logo_path text,
  role_id uuid,
  role_key text,
  role_name text,
  data_scope text,
  team_ids uuid[],
  permissions text[]
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    m.user_id,
    m.id as membership_id,
    jsonb_build_object(
      'id', p.id,
      'display_name', p.display_name,
      'avatar_path', p.avatar_path,
      'locale', p.locale,
      'timezone', p.timezone
    ) as profile,
    o.id as organization_id,
    o.slug as organization_slug,
    coalesce(s.workspace_name, o.name) as organization_name,
    s.logo_path,
    r.id as role_id,
    r.key as role_key,
    r.name as role_name,
    m.data_scope,
    coalesce(
      (
        select array_agg(tm.team_id order by tm.team_id)
        from public.team_members tm
        where tm.organization_id = m.organization_id
          and tm.membership_id = m.id
      ),
      '{}'::uuid[]
    ) as team_ids,
    coalesce(
      (
        select array_agg(pe.key order by pe.key)
        from public.role_permissions rp
        join public.permissions pe on pe.id = rp.permission_id
        where rp.organization_id = m.organization_id
          and rp.role_id = m.role_id
      ),
      '{}'::text[]
    ) as permissions
  from public.memberships m
  join public.organizations o on o.id = m.organization_id
  join public.organization_settings s on s.organization_id = o.id
  join public.roles r
    on r.organization_id = m.organization_id
   and r.id = m.role_id
  join public.profiles p on p.id = m.user_id
  where m.user_id = auth.uid()
    and m.status = 'active'
    and r.deleted_at is null
    and o.status in ('trial', 'active', 'past_due')
    and o.deleted_at is null
    and (p_organization_id is null or m.organization_id = p_organization_id)
  order by o.name;
$$;

create trigger quotation_items_calculate
  before insert or update on public.quotation_items
  for each row execute function app_private.calculate_quotation_item();
create trigger quotation_versions_guard
  before update or delete on public.quotation_versions
  for each row execute function app_private.guard_quotation_version();
create trigger quotations_guard
  before update on public.quotations
  for each row execute function app_private.guard_quotation();
create trigger quotation_items_guard
  before insert or update or delete on public.quotation_items
  for each row execute function app_private.guard_quotation_item();
create trigger quotation_item_costs_guard
  before insert or update or delete on public.quotation_item_cost_snapshots
  for each row execute function app_private.guard_quotation_cost_snapshot();

create trigger order_items_calculate
  before insert or update on public.order_items
  for each row execute function app_private.calculate_order_item();
create trigger order_items_guard
  before insert or update or delete on public.order_items
  for each row execute function app_private.guard_order_item();
create trigger order_item_costs_guard
  before insert or update or delete on public.order_item_cost_snapshots
  for each row execute function app_private.guard_order_cost_snapshot();
create trigger orders_guard
  before update or delete on public.orders
  for each row execute function app_private.guard_order();
create trigger orders_status_history
  after insert or update of status on public.orders
  for each row execute function app_private.track_order_status();
create trigger payments_guard
  before update or delete on public.payments
  for each row execute function app_private.guard_payment();

create trigger customers_soft_delete_guard
  before update on public.customers
  for each row execute function app_private.guard_soft_delete('customers.delete');
create trigger contacts_soft_delete_guard
  before update on public.contacts
  for each row execute function app_private.guard_soft_delete('contacts.delete');
create trigger products_soft_delete_guard
  before update on public.products
  for each row execute function app_private.guard_soft_delete('products.delete');
create trigger opportunities_soft_delete_guard
  before update on public.opportunities
  for each row execute function app_private.guard_soft_delete('opportunities.delete');

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'organization_settings', 'departments', 'teams', 'roles', 'role_permissions',
    'memberships', 'team_members', 'invitations', 'subscriptions', 'feature_flags',
    'usage_limits', 'usage_counters', 'number_sequences', 'support_access_grants',
    'notifications', 'notification_preferences', 'customer_types', 'customer_sources',
    'customers', 'customer_addresses', 'contacts', 'tags', 'customer_tags',
    'contact_tags', 'customer_status_history', 'customer_assignment_history',
    'brands', 'product_categories', 'units_of_measure', 'products', 'product_costs',
    'product_documents', 'product_equivalents', 'price_lists', 'price_list_items',
    'product_price_history', 'pipelines', 'pipeline_stages', 'opportunities',
    'opportunity_products', 'opportunity_stage_history', 'activity_types',
    'activities', 'activity_assignees', 'activity_watchers', 'activity_checklist_items',
    'activity_recurrence_rules', 'reminders', 'sales_targets', 'quotations',
    'quotation_versions', 'quotation_items', 'quotation_item_cost_snapshots',
    'approval_rules', 'approval_rule_steps', 'approval_requests', 'approval_decisions',
    'quotation_send_history', 'quotation_acceptance_events', 'orders', 'order_items',
    'order_item_cost_snapshots', 'order_status_history', 'deliveries', 'delivery_items',
    'payment_schedules', 'receivables', 'payments', 'payment_allocations',
    'reconciliation_events', 'revenue_recognition_events', 'file_categories',
    'attachments', 'attachment_links', 'notes', 'discussion_threads', 'comments',
    'mentions', 'custom_field_definitions', 'custom_field_values', 'saved_views',
    'saved_view_shares', 'imports', 'import_mappings', 'import_rows',
    'import_record_links', 'duplicate_candidates', 'customer_merge_operations',
    'customer_merge_field_decisions', 'export_jobs', 'email_messages',
    'support_cases', 'marketing_touchpoints', 'ai_runs', 'ai_run_sources',
    'ai_action_confirmations'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function app_private.prevent_tenant_change()',
      'prevent_' || table_name || '_tenant_change',
      table_name
    );
  end loop;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'organization_settings', 'memberships', 'roles', 'role_permissions',
    'invitations', 'subscriptions', 'support_access_grants', 'customers',
    'contacts', 'opportunities', 'activities', 'products', 'quotations',
    'approval_requests', 'approval_decisions', 'orders', 'deliveries',
    'payments', 'payment_allocations', 'attachments', 'imports',
    'customer_merge_operations', 'custom_field_definitions', 'ai_runs'
  ]
  loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function app_private.audit_row_change()',
      'audit_' || table_name || '_changes',
      table_name
    );
  end loop;
end;
$$;

revoke all on function public.is_active_member(uuid) from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.has_support_access(uuid) from public, anon;
revoke all on function public.can_read_organization(uuid) from public, anon;
revoke all on function public.has_permission(uuid, text) from public, anon;
revoke all on function public.is_team_member(uuid, uuid) from public, anon;
revoke all on function public.can_read_scoped_record(uuid, text, uuid, uuid) from public, anon;
revoke all on function public.can_write_scoped_record(uuid, text, uuid, uuid) from public, anon;
revoke all on function public.can_read_customer(uuid, uuid, text) from public, anon;
revoke all on function public.can_write_customer(uuid, uuid, text) from public, anon;
revoke all on function public.can_read_contact(uuid, uuid) from public, anon;
revoke all on function public.can_write_contact(uuid, uuid) from public, anon;
revoke all on function public.can_read_opportunity(uuid, uuid) from public, anon;
revoke all on function public.can_write_opportunity(uuid, uuid) from public, anon;
revoke all on function public.can_read_activity(uuid, uuid) from public, anon;
revoke all on function public.can_write_activity(uuid, uuid) from public, anon;
revoke all on function public.can_read_quotation(uuid, uuid) from public, anon;
revoke all on function public.can_write_quotation(uuid, uuid) from public, anon;
revoke all on function public.can_read_order(uuid, uuid) from public, anon;
revoke all on function public.can_write_order(uuid, uuid) from public, anon;
revoke all on function public.can_read_entity(uuid, text, uuid) from public, anon;
revoke all on function public.can_write_entity(uuid, text, uuid) from public, anon;
revoke all on function public.storage_organization_id(text) from public, anon;
revoke all on function public.finalize_quotation_version(uuid) from public, anon;
revoke all on function public.next_document_number(uuid, text)
  from public, anon, authenticated;
revoke all on function public.create_organization(text, text, text)
  from public, anon, authenticated;
revoke all on function public.create_organization_with_owner(text, text, text, char, text, numeric) from public, anon;
revoke all on function public.accept_invitation(text) from public, anon;
revoke all on function public.get_my_membership_context(uuid) from public, anon;

grant execute on function public.is_active_member(uuid) to authenticated;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.has_support_access(uuid) to authenticated;
grant execute on function public.can_read_organization(uuid) to authenticated;
grant execute on function public.has_permission(uuid, text) to authenticated;
grant execute on function public.is_team_member(uuid, uuid) to authenticated;
grant execute on function public.can_read_scoped_record(uuid, text, uuid, uuid) to authenticated;
grant execute on function public.can_write_scoped_record(uuid, text, uuid, uuid) to authenticated;
grant execute on function public.can_read_customer(uuid, uuid, text) to authenticated;
grant execute on function public.can_write_customer(uuid, uuid, text) to authenticated;
grant execute on function public.can_read_contact(uuid, uuid) to authenticated;
grant execute on function public.can_write_contact(uuid, uuid) to authenticated;
grant execute on function public.can_read_opportunity(uuid, uuid) to authenticated;
grant execute on function public.can_write_opportunity(uuid, uuid) to authenticated;
grant execute on function public.can_read_activity(uuid, uuid) to authenticated;
grant execute on function public.can_write_activity(uuid, uuid) to authenticated;
grant execute on function public.can_read_quotation(uuid, uuid) to authenticated;
grant execute on function public.can_write_quotation(uuid, uuid) to authenticated;
grant execute on function public.can_read_order(uuid, uuid) to authenticated;
grant execute on function public.can_write_order(uuid, uuid) to authenticated;
grant execute on function public.can_read_entity(uuid, text, uuid) to authenticated;
grant execute on function public.can_write_entity(uuid, text, uuid) to authenticated;
grant execute on function public.storage_organization_id(text) to authenticated;
grant execute on function public.finalize_quotation_version(uuid) to authenticated;
grant execute on function public.create_organization_with_owner(text, text, text, char, text, numeric) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.get_my_membership_context(uuid) to authenticated;

commit;
