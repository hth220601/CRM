begin;

insert into public.permissions (key, name, description)
values
  ('targets.write', 'Manage sales targets', 'Create and update sales targets'),
  ('reports.share', 'Share reports', 'Share saved report views in the organization')
on conflict (key) do update
set name = excluded.name,
    description = excluded.description;

insert into public.role_permissions (
  organization_id,
  role_id,
  permission_id,
  created_by
)
select
  r.organization_id,
  r.id,
  p.id,
  r.created_by
from public.roles r
join public.permissions p
  on (
    r.key = 'sales_manager'
    and p.key in ('targets.write', 'reports.share')
  )
on conflict (organization_id, role_id, permission_id) do nothing;

create or replace function public.users_share_organization(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.memberships mine
    join public.memberships theirs
      on theirs.organization_id = mine.organization_id
     and theirs.user_id = p_other_user_id
     and theirs.status = 'active'
    where mine.user_id = auth.uid()
      and mine.status = 'active'
  );
$$;

create or replace function public.is_current_membership(
  p_organization_id uuid,
  p_membership_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select app_private.current_membership_id(
    p_organization_id,
    auth.uid()
  ) = p_membership_id;
$$;

create or replace function public.can_read_quotation_version(
  p_organization_id uuid,
  p_version_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.quotation_versions v
    where v.organization_id = p_organization_id
      and v.id = p_version_id
      and public.can_read_quotation(v.organization_id, v.quotation_id)
  );
$$;

create or replace function public.can_write_quotation_version(
  p_organization_id uuid,
  p_version_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.quotation_versions v
    where v.organization_id = p_organization_id
      and v.id = p_version_id
      and v.lifecycle_state = 'draft'
      and public.can_write_quotation(v.organization_id, v.quotation_id)
  );
$$;

create or replace function public.can_read_attachment(
  p_organization_id uuid,
  p_attachment_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.attachments a
    where a.organization_id = p_organization_id
      and a.id = p_attachment_id
      and a.status <> 'deleted'
      and (
        public.has_support_access(a.organization_id)
        or (
          public.has_permission(a.organization_id, 'files.read')
          and (
            a.uploaded_by = auth.uid()
            or exists (
              select 1
              from public.attachment_links l
              where l.organization_id = a.organization_id
                and l.attachment_id = a.id
                and public.can_read_entity(l.organization_id, l.entity_type, l.entity_id)
            )
          )
        )
      )
  );
$$;

create or replace function app_private.guard_profile_platform_role()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if row(
       new.platform_role,
       new.platform_role_granted_at,
       new.platform_role_granted_by
     ) is distinct from row(
       old.platform_role,
       old.platform_role_granted_at,
       old.platform_role_granted_by
     )
     and not app_private.is_privileged_backend() then
    raise exception 'platform role can only be changed by the trusted backend';
  end if;
  return new;
end;
$$;

create trigger profiles_platform_role_guard
  before update on public.profiles
  for each row execute function app_private.guard_profile_platform_role();

create or replace function app_private.guard_organization_update()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.id is distinct from old.id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'organization identity and creator fields are immutable';
  end if;

  if app_private.is_privileged_backend() then
    return new;
  end if;

  if current_setting('app.allow_org_profile_update', true) = 'on'
     and public.has_permission(old.id, 'organization.manage') then
    if (to_jsonb(new) - array[
         'name', 'legal_name', 'industry', 'updated_at'
       ]) <> (to_jsonb(old) - array[
         'name', 'legal_name', 'industry', 'updated_at'
       ]) then
      raise exception 'organization profile update changed protected fields';
    end if;
    return new;
  end if;

  if public.is_platform_admin() then
    if (to_jsonb(new) - array[
         'status', 'suspended_at', 'suspension_reason', 'updated_at'
       ]) <> (to_jsonb(old) - array[
         'status', 'suspended_at', 'suspension_reason', 'updated_at'
       ]) then
      raise exception 'platform administrators may only change tenant status metadata';
    end if;
    return new;
  end if;

  raise exception 'organization updates require an authorized RPC';
end;
$$;

create trigger organizations_update_guard
  before update on public.organizations
  for each row execute function app_private.guard_organization_update();

create or replace function app_private.guard_system_role()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if old.is_system
     and row(new.id, new.key, new.is_system, new.deleted_at)
       is distinct from
       row(old.id, old.key, old.is_system, old.deleted_at) then
    raise exception 'system role identity is immutable';
  end if;
  return new;
end;
$$;

create trigger roles_system_identity_guard
  before update on public.roles
  for each row execute function app_private.guard_system_role();

revoke all on function public.can_read_quotation_version(uuid, uuid) from public, anon;
revoke all on function public.can_write_quotation_version(uuid, uuid) from public, anon;
revoke all on function public.can_read_attachment(uuid, uuid) from public, anon;
revoke all on function public.users_share_organization(uuid) from public, anon;
revoke all on function public.is_current_membership(uuid, uuid) from public, anon;
grant execute on function public.can_read_quotation_version(uuid, uuid) to authenticated;
grant execute on function public.can_write_quotation_version(uuid, uuid) to authenticated;
grant execute on function public.can_read_attachment(uuid, uuid) to authenticated;
grant execute on function public.users_share_organization(uuid) to authenticated;
grant execute on function public.is_current_membership(uuid, uuid) to authenticated;

do $$
declare
  table_name text;
begin
  for table_name in
    select t.tablename
    from pg_catalog.pg_tables t
    where t.schemaname = 'public'
      and t.tablename <> 'spatial_ref_sys'
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from anon', table_name);
    execute format('revoke all on table public.%I from authenticated', table_name);
    execute format(
      'grant select, insert, update, delete on table public.%I to authenticated',
      table_name
    );
  end loop;
end;
$$;

create policy permissions_authenticated_read
  on public.permissions for select to authenticated
  using (auth.uid() is not null);
create policy plans_authenticated_read
  on public.plans for select to authenticated
  using (auth.uid() is not null and is_active);
create policy plan_entitlements_authenticated_read
  on public.plan_entitlements for select to authenticated
  using (
    auth.uid() is not null
    and exists (
      select 1 from public.plans p
      where p.id = plan_entitlements.plan_id and p.is_active
    )
  );

create policy profiles_shared_read
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.users_share_organization(id)
  );
create policy profiles_self_update
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy organizations_member_or_support_read
  on public.organizations for select to authenticated
  using (public.can_read_organization(id));

create policy organization_settings_read
  on public.organization_settings for select to authenticated
  using (public.can_read_organization(organization_id));

create policy memberships_read
  on public.memberships for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_permission(organization_id, 'members.read')
    or public.has_support_access(organization_id)
  );
create policy memberships_insert
  on public.memberships for insert to authenticated
  with check (public.has_permission(organization_id, 'members.manage'));
create policy memberships_update
  on public.memberships for update to authenticated
  using (public.has_permission(organization_id, 'members.manage'))
  with check (public.has_permission(organization_id, 'members.manage'));

create policy invitations_read
  on public.invitations for select to authenticated
  using (
    public.has_permission(organization_id, 'members.manage')
    or public.has_support_access(organization_id)
  );
create policy invitations_insert
  on public.invitations for insert to authenticated
  with check (
    public.has_permission(organization_id, 'members.manage')
    and invited_by = auth.uid()
  );
create policy invitations_update
  on public.invitations for update to authenticated
  using (public.has_permission(organization_id, 'members.manage'))
  with check (public.has_permission(organization_id, 'members.manage'));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'departments', 'teams', 'team_members', 'roles'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_support_access(organization_id)
      )',
      table_name || '_read',
      table_name,
      'members.read'
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.has_permission(organization_id, %L)
      )',
      table_name || '_insert',
      table_name,
      'members.manage'
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.has_permission(organization_id, %L)
      ) with check (
        public.has_permission(organization_id, %L)
      )',
      table_name || '_update',
      table_name,
      'members.manage',
      'members.manage'
    );
  end loop;
end;
$$;

create policy role_permissions_read
  on public.role_permissions for select to authenticated
  using (
    public.has_permission(organization_id, 'members.read')
    or public.has_support_access(organization_id)
  );

create policy subscriptions_read
  on public.subscriptions for select to authenticated
  using (
    public.has_permission(organization_id, 'billing.read')
    or public.has_support_access(organization_id)
  );
create policy subscriptions_update
  on public.subscriptions for update to authenticated
  using (public.has_permission(organization_id, 'billing.manage'))
  with check (public.has_permission(organization_id, 'billing.manage'));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'feature_flags', 'usage_limits', 'usage_counters'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_support_access(organization_id)
      )',
      table_name || '_read',
      table_name,
      'billing.read'
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.has_permission(organization_id, %L)
      )',
      table_name || '_insert',
      table_name,
      'billing.manage'
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.has_permission(organization_id, %L)
      ) with check (
        public.has_permission(organization_id, %L)
      )',
      table_name || '_update',
      table_name,
      'billing.manage',
      'billing.manage'
    );
  end loop;
end;
$$;

create policy number_sequences_read
  on public.number_sequences for select to authenticated
  using (
    public.has_permission(organization_id, 'settings.read')
    or public.has_support_access(organization_id)
  );
create policy number_sequences_update
  on public.number_sequences for update to authenticated
  using (public.has_permission(organization_id, 'settings.manage'))
  with check (public.has_permission(organization_id, 'settings.manage'));

create policy support_access_grants_tenant_read
  on public.support_access_grants for select to authenticated
  using (
    public.has_permission(organization_id, 'organization.manage')
    or platform_user_id = auth.uid()
  );
create policy support_access_grants_tenant_insert
  on public.support_access_grants for insert to authenticated
  with check (
    public.has_permission(organization_id, 'organization.manage')
    and approved_by = auth.uid()
    and expires_at <= statement_timestamp() + interval '30 days'
    and exists (
      select 1
      from public.profiles p
      where p.id = platform_user_id and p.platform_role = 'super_admin'
    )
  );
create policy support_access_grants_tenant_update
  on public.support_access_grants for update to authenticated
  using (public.has_permission(organization_id, 'organization.manage'))
  with check (
    public.has_permission(organization_id, 'organization.manage')
    and expires_at <= statement_timestamp() + interval '30 days'
  );

create policy audit_logs_read
  on public.audit_logs for select to authenticated
  using (
    organization_id is not null
    and (
      public.has_permission(organization_id, 'audit.read')
      or public.has_support_access(organization_id)
    )
  );

create policy notifications_recipient_read
  on public.notifications for select to authenticated
  using (
    recipient_user_id = auth.uid()
    and public.is_active_member(organization_id)
  );
create policy notifications_recipient_update
  on public.notifications for update to authenticated
  using (
    recipient_user_id = auth.uid()
    and public.is_active_member(organization_id)
  )
  with check (
    recipient_user_id = auth.uid()
    and public.is_active_member(organization_id)
  );

create policy notification_preferences_self_read
  on public.notification_preferences for select to authenticated
  using (user_id = auth.uid() and public.is_active_member(organization_id));
create policy notification_preferences_self_insert
  on public.notification_preferences for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_member(organization_id));
create policy notification_preferences_self_update
  on public.notification_preferences for update to authenticated
  using (user_id = auth.uid() and public.is_active_member(organization_id))
  with check (user_id = auth.uid() and public.is_active_member(organization_id));

do $$
declare
  config text[];
  table_name text;
  read_permission text;
  write_permission text;
begin
  foreach config slice 1 in array array[
    array['customers', 'customers.read', 'customers.write'],
    array['contacts', 'contacts.read', 'contacts.write'],
    array['opportunities', 'opportunities.read', 'opportunities.write'],
    array['activities', 'activities.read', 'activities.write'],
    array['quotations', 'quotations.read', 'quotations.write'],
    array['orders', 'orders.read', 'orders.write'],
    array['support_cases', 'customers.read', 'customers.write'],
    array['marketing_touchpoints', 'customers.read', 'customers.write']
  ]
  loop
    table_name := config[1];
    read_permission := config[2];
    write_permission := config[3];

    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.can_read_scoped_record(
          organization_id, %L, owner_membership_id, team_id
        )
      )',
      table_name || '_scoped_read',
      table_name,
      read_permission
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.can_write_scoped_record(
          organization_id, %L, owner_membership_id, team_id
        )
      )',
      table_name || '_scoped_insert',
      table_name,
      write_permission
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.can_write_scoped_record(
          organization_id, %L, owner_membership_id, team_id
        )
      ) with check (
        public.can_write_scoped_record(
          organization_id, %L, owner_membership_id, team_id
        )
      )',
      table_name || '_scoped_update',
      table_name,
      write_permission,
      write_permission
    );
  end loop;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'customer_addresses', 'customer_tags', 'customer_status_history',
    'customer_assignment_history'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.can_read_customer(organization_id, customer_id)
      )',
      table_name || '_customer_read',
      table_name
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.can_write_customer(organization_id, customer_id)
      )',
      table_name || '_customer_insert',
      table_name
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.can_write_customer(organization_id, customer_id)
      ) with check (
        public.can_write_customer(organization_id, customer_id)
      )',
      table_name || '_customer_update',
      table_name
    );
  end loop;
end;
$$;

create policy contact_tags_contact_read
  on public.contact_tags for select to authenticated
  using (public.can_read_contact(organization_id, contact_id));
create policy contact_tags_contact_insert
  on public.contact_tags for insert to authenticated
  with check (public.can_write_contact(organization_id, contact_id));

do $$
declare
  config text[];
  table_name text;
  read_permission text;
  write_permission text;
begin
  foreach config slice 1 in array array[
    array['customer_types', 'customers.read', 'settings.manage'],
    array['customer_sources', 'customers.read', 'settings.manage'],
    array['tags', 'customers.read', 'customers.write'],
    array['brands', 'products.read', 'products.write'],
    array['product_categories', 'products.read', 'products.write'],
    array['units_of_measure', 'products.read', 'products.write'],
    array['products', 'products.read', 'products.write'],
    array['product_documents', 'products.read', 'products.write'],
    array['product_equivalents', 'products.read', 'products.write'],
    array['price_lists', 'products.read', 'products.write'],
    array['price_list_items', 'products.read', 'products.write'],
    array['product_price_history', 'products.read', 'products.write'],
    array['pipelines', 'opportunities.read', 'settings.manage'],
    array['pipeline_stages', 'opportunities.read', 'settings.manage'],
    array['activity_types', 'activities.read', 'settings.manage'],
    array['file_categories', 'files.read', 'settings.manage'],
    array['custom_field_definitions', 'settings.read', 'settings.manage'],
    array['approval_rules', 'quotations.read', 'settings.manage'],
    array['approval_rule_steps', 'quotations.read', 'settings.manage']
  ]
  loop
    table_name := config[1];
    read_permission := config[2];
    write_permission := config[3];

    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_support_access(organization_id)
      )',
      table_name || '_org_read',
      table_name,
      read_permission
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.has_permission(organization_id, %L)
      )',
      table_name || '_org_insert',
      table_name,
      write_permission
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.has_permission(organization_id, %L)
      ) with check (
        public.has_permission(organization_id, %L)
      )',
      table_name || '_org_update',
      table_name,
      write_permission,
      write_permission
    );
  end loop;
end;
$$;

create policy product_costs_restricted_read
  on public.product_costs for select to authenticated
  using (
    public.has_permission(organization_id, 'products.cost_read')
    or public.has_support_access(organization_id)
  );
create policy product_costs_restricted_insert
  on public.product_costs for insert to authenticated
  with check (public.has_permission(organization_id, 'products.write'));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'opportunity_products', 'opportunity_stage_history'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.can_read_opportunity(organization_id, opportunity_id)
      )',
      table_name || '_opportunity_read',
      table_name
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.can_write_opportunity(organization_id, opportunity_id)
      )',
      table_name || '_opportunity_insert',
      table_name
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.can_write_opportunity(organization_id, opportunity_id)
      ) with check (
        public.can_write_opportunity(organization_id, opportunity_id)
      )',
      table_name || '_opportunity_update',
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
    'activity_assignees', 'activity_watchers', 'activity_checklist_items',
    'activity_recurrence_rules', 'reminders'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.can_read_activity(organization_id, activity_id)
      )',
      table_name || '_activity_read',
      table_name
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.can_write_activity(organization_id, activity_id)
      )',
      table_name || '_activity_insert',
      table_name
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.can_write_activity(organization_id, activity_id)
      ) with check (
        public.can_write_activity(organization_id, activity_id)
      )',
      table_name || '_activity_update',
      table_name
    );
  end loop;
end;
$$;

create policy quotation_versions_read
  on public.quotation_versions for select to authenticated
  using (public.can_read_quotation(organization_id, quotation_id));
create policy quotation_versions_insert
  on public.quotation_versions for insert to authenticated
  with check (
    lifecycle_state = 'draft'
    and public.can_write_quotation(organization_id, quotation_id)
  );
create policy quotation_versions_update
  on public.quotation_versions for update to authenticated
  using (
    lifecycle_state = 'draft'
    and public.can_write_quotation(organization_id, quotation_id)
  )
  with check (public.can_write_quotation(organization_id, quotation_id));

do $$
declare
  table_name text;
begin
  foreach table_name in array array['quotation_items']
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.can_read_quotation_version(organization_id, quotation_version_id)
        %s
      )',
      table_name || '_version_read',
      table_name,
      case
        when table_name = 'quotation_item_cost_snapshots'
          then 'and public.has_permission(organization_id, ''products.cost_read'')'
        else ''
      end
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.can_write_quotation_version(organization_id, quotation_version_id)
      )',
      table_name || '_version_insert',
      table_name
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.can_write_quotation_version(organization_id, quotation_version_id)
      ) with check (
        public.can_write_quotation_version(organization_id, quotation_version_id)
      )',
      table_name || '_version_update',
      table_name
    );
  end loop;
end;
$$;

create policy quotation_item_cost_snapshots_read
  on public.quotation_item_cost_snapshots for select to authenticated
  using (
    public.has_permission(organization_id, 'products.cost_read')
    and exists (
      select 1
      from public.quotation_items i
      where i.organization_id = quotation_item_cost_snapshots.organization_id
        and i.id = quotation_item_cost_snapshots.quotation_item_id
        and public.can_read_quotation_version(i.organization_id, i.quotation_version_id)
    )
  );
create policy quotation_item_cost_snapshots_insert
  on public.quotation_item_cost_snapshots for insert to authenticated
  with check (
    public.has_permission(organization_id, 'products.cost_read')
    and exists (
      select 1
      from public.quotation_items i
      where i.organization_id = quotation_item_cost_snapshots.organization_id
        and i.id = quotation_item_cost_snapshots.quotation_item_id
        and public.can_write_quotation_version(i.organization_id, i.quotation_version_id)
    )
  );
create policy quotation_item_cost_snapshots_update
  on public.quotation_item_cost_snapshots for update to authenticated
  using (
    public.has_permission(organization_id, 'products.cost_read')
    and exists (
      select 1
      from public.quotation_items i
      where i.organization_id = quotation_item_cost_snapshots.organization_id
        and i.id = quotation_item_cost_snapshots.quotation_item_id
        and public.can_write_quotation_version(i.organization_id, i.quotation_version_id)
    )
  )
  with check (
    public.has_permission(organization_id, 'products.cost_read')
    and exists (
      select 1
      from public.quotation_items i
      where i.organization_id = quotation_item_cost_snapshots.organization_id
        and i.id = quotation_item_cost_snapshots.quotation_item_id
        and public.can_write_quotation_version(i.organization_id, i.quotation_version_id)
    )
  );

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'approval_requests', 'quotation_send_history', 'quotation_acceptance_events'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.can_read_quotation(organization_id, quotation_id)
      )',
      table_name || '_quotation_read',
      table_name
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.can_write_quotation(organization_id, quotation_id)
      )',
      table_name || '_quotation_insert',
      table_name
    );
  end loop;
end;
$$;

create policy approval_decisions_read
  on public.approval_decisions for select to authenticated
  using (
    exists (
      select 1 from public.approval_requests r
      where r.organization_id = approval_decisions.organization_id
        and r.id = approval_decisions.approval_request_id
        and public.can_read_quotation(r.organization_id, r.quotation_id)
    )
  );
create policy approval_decisions_insert
  on public.approval_decisions for insert to authenticated
  with check (
    public.has_permission(organization_id, 'quotations.approve')
    and public.is_current_membership(organization_id, approver_membership_id)
  );

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'order_items', 'order_status_history',
    'deliveries', 'payment_schedules', 'receivables'
  ]
  loop
    if table_name = 'deliveries' then
      execute format(
        'create policy %I on public.%I for select to authenticated using (
          public.can_read_order(organization_id, order_id)
        )',
        table_name || '_order_read',
        table_name
      );
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (
          public.has_permission(organization_id, %L)
          and public.can_read_order(organization_id, order_id)
        )',
        table_name || '_order_insert',
        table_name,
        'deliveries.write'
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using (
          public.has_permission(organization_id, %L)
          and public.can_read_order(organization_id, order_id)
        ) with check (
          public.has_permission(organization_id, %L)
          and public.can_read_order(organization_id, order_id)
        )',
        table_name || '_order_update',
        table_name,
        'deliveries.write',
        'deliveries.write'
      );
    else
      execute format(
        'create policy %I on public.%I for select to authenticated using (
          public.can_read_order(organization_id, order_id)
          or public.has_permission(organization_id, %L)
          or public.has_support_access(organization_id)
        )',
        table_name || '_order_read',
        table_name,
        'payments.read'
      );
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (
          public.can_write_order(organization_id, order_id)
          or public.has_permission(organization_id, %L)
        )',
        table_name || '_order_insert',
        table_name,
        'payments.write'
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using (
          public.can_write_order(organization_id, order_id)
          or public.has_permission(organization_id, %L)
        ) with check (
          public.can_write_order(organization_id, order_id)
          or public.has_permission(organization_id, %L)
        )',
        table_name || '_order_update',
        table_name,
        'payments.write',
        'payments.write'
      );
    end if;
  end loop;
end;
$$;

create policy order_item_cost_snapshots_read
  on public.order_item_cost_snapshots for select to authenticated
  using (
    public.has_permission(organization_id, 'products.cost_read')
    and exists (
      select 1
      from public.order_items i
      where i.organization_id = order_item_cost_snapshots.organization_id
        and i.id = order_item_cost_snapshots.order_item_id
        and public.can_read_order(i.organization_id, i.order_id)
    )
  );
create policy order_item_cost_snapshots_insert
  on public.order_item_cost_snapshots for insert to authenticated
  with check (
    public.has_permission(organization_id, 'products.cost_read')
    and exists (
      select 1
      from public.order_items i
      join public.orders o
        on o.organization_id = i.organization_id
       and o.id = i.order_id
      where i.organization_id = order_item_cost_snapshots.organization_id
        and i.id = order_item_cost_snapshots.order_item_id
        and o.status = 'draft'
        and public.can_write_order(o.organization_id, o.id)
    )
  );

create policy delivery_items_read
  on public.delivery_items for select to authenticated
  using (
    exists (
      select 1 from public.deliveries d
      where d.organization_id = delivery_items.organization_id
        and d.id = delivery_items.delivery_id
        and public.can_read_order(d.organization_id, d.order_id)
    )
  );
create policy delivery_items_insert
  on public.delivery_items for insert to authenticated
  with check (
    public.has_permission(organization_id, 'deliveries.write')
    and exists (
      select 1 from public.deliveries d
      where d.organization_id = delivery_items.organization_id
        and d.id = delivery_items.delivery_id
        and public.can_read_order(d.organization_id, d.order_id)
    )
  );

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'payments', 'payment_allocations', 'reconciliation_events',
    'revenue_recognition_events'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_support_access(organization_id)
      )',
      table_name || '_finance_read',
      table_name,
      'payments.read'
    );
    if table_name = 'payments' then
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (
          public.has_permission(organization_id, %L)
          and status = %L
          and posted_at is null
          and posted_by is null
          and reversed_at is null
          and reversed_by is null
          and reversal_of_payment_id is null
        )',
        table_name || '_finance_insert',
        table_name,
        'payments.write',
        'draft'
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using (
          public.has_permission(organization_id, %L)
        ) with check (
          public.has_permission(organization_id, %L)
        )',
        table_name || '_finance_update',
        table_name,
        'payments.write',
        'payments.write'
      );
    end if;
  end loop;
end;
$$;

create policy sales_targets_read
  on public.sales_targets for select to authenticated
  using (
    public.has_permission(organization_id, 'reports.read')
    or public.has_support_access(organization_id)
  );
create policy sales_targets_insert
  on public.sales_targets for insert to authenticated
  with check (public.has_permission(organization_id, 'targets.write'));
create policy sales_targets_update
  on public.sales_targets for update to authenticated
  using (public.has_permission(organization_id, 'targets.write'))
  with check (public.has_permission(organization_id, 'targets.write'));

create policy attachments_read
  on public.attachments for select to authenticated
  using (public.can_read_attachment(organization_id, id));
create policy attachments_insert
  on public.attachments for insert to authenticated
  with check (
    public.has_permission(organization_id, 'files.write')
    and uploaded_by = auth.uid()
    and status = 'pending'
  );

create policy attachment_links_read
  on public.attachment_links for select to authenticated
  using (public.can_read_attachment(organization_id, attachment_id));
create policy attachment_links_insert
  on public.attachment_links for insert to authenticated
  with check (
    public.has_permission(organization_id, 'files.write')
    and public.can_write_entity(organization_id, entity_type, entity_id)
  );

create policy notes_read
  on public.notes for select to authenticated
  using (
    public.can_read_entity(organization_id, entity_type, entity_id)
    or public.has_support_access(organization_id)
  );
create policy notes_insert
  on public.notes for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.can_write_entity(organization_id, entity_type, entity_id)
  );
create policy notes_update
  on public.notes for update to authenticated
  using (
    created_by = auth.uid()
    and public.can_write_entity(organization_id, entity_type, entity_id)
  )
  with check (
    created_by = auth.uid()
    and public.can_write_entity(organization_id, entity_type, entity_id)
  );

create policy discussion_threads_read
  on public.discussion_threads for select to authenticated
  using (
    public.can_read_entity(organization_id, entity_type, entity_id)
    or public.has_support_access(organization_id)
  );
create policy discussion_threads_insert
  on public.discussion_threads for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.can_write_entity(organization_id, entity_type, entity_id)
  );

create policy comments_read
  on public.comments for select to authenticated
  using (
    exists (
      select 1 from public.discussion_threads t
      where t.organization_id = comments.organization_id
        and t.id = comments.thread_id
        and (
          public.can_read_entity(t.organization_id, t.entity_type, t.entity_id)
          or public.has_support_access(t.organization_id)
        )
    )
  );
create policy comments_insert
  on public.comments for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.discussion_threads t
      where t.organization_id = comments.organization_id
        and t.id = comments.thread_id
        and public.can_write_entity(t.organization_id, t.entity_type, t.entity_id)
    )
  );
create policy comments_author_update
  on public.comments for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy mentions_recipient_or_author_read
  on public.mentions for select to authenticated
  using (
    mentioned_user_id = auth.uid()
    or exists (
      select 1 from public.comments c
      where c.organization_id = mentions.organization_id
        and c.id = mentions.comment_id
        and c.created_by = auth.uid()
    )
  );
create policy mentions_comment_author_insert
  on public.mentions for insert to authenticated
  with check (
    public.is_active_member(organization_id)
    and exists (
      select 1 from public.comments c
      where c.organization_id = mentions.organization_id
        and c.id = mentions.comment_id
        and c.created_by = auth.uid()
    )
  );

create policy custom_field_values_read
  on public.custom_field_values for select to authenticated
  using (
    exists (
      select 1
      from public.custom_field_definitions d
      where d.organization_id = custom_field_values.organization_id
        and d.id = custom_field_values.definition_id
        and public.can_read_entity(d.organization_id, d.entity_type, custom_field_values.entity_id)
    )
  );
create policy custom_field_values_insert
  on public.custom_field_values for insert to authenticated
  with check (
    exists (
      select 1
      from public.custom_field_definitions d
      where d.organization_id = custom_field_values.organization_id
        and d.id = custom_field_values.definition_id
        and public.can_write_entity(d.organization_id, d.entity_type, custom_field_values.entity_id)
    )
  );
create policy custom_field_values_update
  on public.custom_field_values for update to authenticated
  using (
    exists (
      select 1
      from public.custom_field_definitions d
      where d.organization_id = custom_field_values.organization_id
        and d.id = custom_field_values.definition_id
        and public.can_write_entity(d.organization_id, d.entity_type, custom_field_values.entity_id)
    )
  )
  with check (
    exists (
      select 1
      from public.custom_field_definitions d
      where d.organization_id = custom_field_values.organization_id
        and d.id = custom_field_values.definition_id
        and public.can_write_entity(d.organization_id, d.entity_type, custom_field_values.entity_id)
    )
  );

create policy saved_views_read
  on public.saved_views for select to authenticated
  using (
    owner_user_id = auth.uid()
    or (
      is_shared
      and public.is_active_member(organization_id)
      and public.has_permission(organization_id, 'reports.read')
    )
    or public.has_support_access(organization_id)
  );
create policy saved_views_owner_insert
  on public.saved_views for insert to authenticated
  with check (
    owner_user_id = auth.uid()
    and public.is_active_member(organization_id)
  );
create policy saved_views_owner_update
  on public.saved_views for update to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());

create policy saved_view_shares_read
  on public.saved_view_shares for select to authenticated
  using (public.is_active_member(organization_id));
create policy saved_view_shares_insert
  on public.saved_view_shares for insert to authenticated
  with check (public.has_permission(organization_id, 'reports.share'));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'imports', 'import_mappings', 'import_rows', 'import_record_links'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L)
        or public.has_support_access(organization_id)
      )',
      table_name || '_import_read',
      table_name,
      'customers.import',
      'products.write'
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L)
      )',
      table_name || '_import_insert',
      table_name,
      'customers.import',
      'products.write'
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L)
      ) with check (
        public.has_permission(organization_id, %L)
        or public.has_permission(organization_id, %L)
      )',
      table_name || '_import_update',
      table_name,
      'customers.import',
      'products.write',
      'customers.import',
      'products.write'
    );
  end loop;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'duplicate_candidates', 'customer_merge_operations',
    'customer_merge_field_decisions'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        public.has_permission(organization_id, %L)
        or public.has_support_access(organization_id)
      )',
      table_name || '_duplicate_read',
      table_name,
      'customers.read'
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        public.has_permission(organization_id, %L)
      )',
      table_name || '_duplicate_insert',
      table_name,
      'customers.write'
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
        public.has_permission(organization_id, %L)
      ) with check (
        public.has_permission(organization_id, %L)
      )',
      table_name || '_duplicate_update',
      table_name,
      'customers.write',
      'customers.write'
    );
  end loop;
end;
$$;

create policy export_jobs_requester_read
  on public.export_jobs for select to authenticated
  using (
    requested_by = auth.uid()
    or public.has_support_access(organization_id)
  );
create policy export_jobs_requester_insert
  on public.export_jobs for insert to authenticated
  with check (
    requested_by = auth.uid()
    and (
      public.has_permission(organization_id, 'customers.export')
      or public.has_permission(organization_id, 'quotations.export')
      or public.has_permission(organization_id, 'reports.export')
    )
  );

create policy email_messages_related_read
  on public.email_messages for select to authenticated
  using (
    (
      related_entity_type is not null
      and related_entity_id is not null
      and public.can_read_entity(organization_id, related_entity_type, related_entity_id)
    )
    or (
      related_entity_id is null
      and public.has_permission(organization_id, 'customers.read')
    )
    or public.has_support_access(organization_id)
  );

create policy ai_runs_own_read
  on public.ai_runs for select to authenticated
  using (
    (user_id = auth.uid() and public.has_permission(organization_id, 'ai.use'))
    or public.has_support_access(organization_id)
  );
create policy ai_runs_own_insert
  on public.ai_runs for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.has_permission(organization_id, 'ai.use')
    and exists (
      select 1 from public.feature_flags f
      where f.organization_id = ai_runs.organization_id
        and f.key = 'ai'
        and f.enabled
    )
  );
create policy ai_runs_own_update
  on public.ai_runs for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

do $$
declare
  table_name text;
begin
  foreach table_name in array array['ai_run_sources', 'ai_action_confirmations']
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (
        exists (
          select 1 from public.ai_runs r
          where r.organization_id = %I.organization_id
            and r.id = %I.ai_run_id
            and r.user_id = auth.uid()
        )
        or public.has_support_access(organization_id)
      )',
      table_name || '_run_read',
      table_name,
      table_name,
      table_name
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
        exists (
          select 1 from public.ai_runs r
          where r.organization_id = %I.organization_id
            and r.id = %I.ai_run_id
            and r.user_id = auth.uid()
        )
      )',
      table_name || '_run_insert',
      table_name,
      table_name,
      table_name
    );
  end loop;
end;
$$;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'crm-private',
  'crm-private',
  false,
  26214400,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/csv',
    'text/plain',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists crm_private_bucket_read on storage.buckets;
create policy crm_private_bucket_read
  on storage.buckets for select to authenticated
  using (id = 'crm-private');

drop policy if exists crm_private_object_read on storage.objects;
create policy crm_private_object_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'crm-private'
    and exists (
      select 1
      from public.attachments a
      where a.organization_id = public.storage_organization_id(name)
        and a.storage_bucket = bucket_id
        and a.storage_path = name
        and public.can_read_attachment(a.organization_id, a.id)
    )
  );

drop policy if exists crm_private_object_insert on storage.objects;
create policy crm_private_object_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'crm-private'
    and public.storage_organization_id(name) is not null
    and array_length(string_to_array(name, '/'), 1) >= 4
    and name !~* '\.(exe|dll|com|bat|cmd|msi|ps1|sh|js|mjs|cjs|html?|svg|php|py|rb|jar)$'
    and exists (
      select 1
      from public.attachments a
      where a.organization_id = public.storage_organization_id(name)
        and a.storage_bucket = bucket_id
        and a.storage_path = name
        and a.uploaded_by = auth.uid()
        and a.status = 'pending'
        and public.has_permission(a.organization_id, 'files.write')
    )
  );

-- Object overwrite/update and direct delete deliberately have no authenticated policy.
-- Trusted server workflows verify the attachment link, mutate Storage with the service
-- role, soft-delete metadata, and write an audit event.

commit;
