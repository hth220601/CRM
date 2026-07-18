begin;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

create schema if not exists app_private;
revoke all on schema app_private from public, anon;

create or replace function app_private.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

create table public.organizations (
  id uuid primary key default extensions.gen_random_uuid(),
  slug text not null,
  name text not null,
  legal_name text,
  industry text,
  status text not null default 'active'
    check (status in ('trial', 'active', 'past_due', 'suspended', 'closed')),
  trial_ends_at timestamptz,
  suspended_at timestamptz,
  suspension_reason text,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  constraint organizations_slug_format
    check (slug = lower(slug) and slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$')
);

create unique index organizations_slug_unique
  on public.organizations (lower(slug))
  where deleted_at is null;
create index organizations_status_idx
  on public.organizations (status)
  where deleted_at is null;

create table public.organization_settings (
  organization_id uuid primary key
    references public.organizations(id) on delete restrict,
  workspace_name text not null,
  legal_name text,
  logo_path text,
  favicon_path text,
  primary_color text not null default '#5B6CFF'
    check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  address jsonb not null default '{}'::jsonb
    check (jsonb_typeof(address) = 'object'),
  tax_id text,
  email text,
  phone text,
  customer_code_prefix text not null default 'CUS',
  quotation_code_prefix text not null default 'QUO',
  order_code_prefix text not null default 'ORD',
  locale text not null default 'vi-VN',
  currency_code text not null default 'VND'
    check (currency_code ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Ho_Chi_Minh',
  date_format text not null default 'dd/MM/yyyy',
  default_vat_rate numeric(7,4) not null default 0
    check (default_vat_rate between 0 and 100),
  pdf_template_key text not null default 'standard',
  email_sender_name text,
  onboarding_completed_at timestamptz,
  onboarding_state jsonb not null default '{}'::jsonb
    check (jsonb_typeof(onboarding_state) = 'object'),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  display_name text,
  avatar_path text,
  locale text not null default 'vi-VN',
  timezone text not null default 'Asia/Ho_Chi_Minh',
  platform_role text check (platform_role in ('super_admin')),
  platform_role_granted_at timestamptz,
  platform_role_granted_by uuid references auth.users(id) on delete restrict,
  last_active_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create table public.departments (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  parent_id uuid,
  manager_user_id uuid references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, code),
  foreign key (organization_id, parent_id)
    references public.departments(organization_id, id) on delete restrict
);

create index departments_org_active_idx
  on public.departments (organization_id, name)
  where deleted_at is null and is_active;

create table public.teams (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  department_id uuid,
  code text not null,
  name text not null,
  manager_user_id uuid references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, code),
  foreign key (organization_id, department_id)
    references public.departments(organization_id, id) on delete restrict
);

create index teams_org_active_idx
  on public.teams (organization_id, name)
  where deleted_at is null and is_active;

create table public.permissions (
  id uuid primary key default extensions.gen_random_uuid(),
  key text not null unique
    check (key ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'),
  name text not null,
  description text,
  created_at timestamptz not null default statement_timestamp()
);

create table public.roles (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  key text not null
    check (key ~ '^[a-z][a-z0-9_]*$'),
  name text not null,
  description text,
  is_system boolean not null default false,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, key)
);

create table public.role_permissions (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  role_id uuid not null,
  permission_id uuid not null references public.permissions(id) on delete restrict,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, role_id, permission_id),
  foreign key (organization_id, role_id)
    references public.roles(organization_id, id) on delete restrict
);

create index role_permissions_lookup_idx
  on public.role_permissions (organization_id, role_id, permission_id);

create table public.memberships (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  role_id uuid not null,
  data_scope text not null default 'own'
    check (data_scope in ('own', 'team', 'all')),
  status text not null default 'active'
    check (status in ('invited', 'active', 'suspended', 'left')),
  title text,
  joined_at timestamptz,
  invited_by uuid references auth.users(id) on delete restrict,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, user_id),
  foreign key (organization_id, role_id)
    references public.roles(organization_id, id) on delete restrict
);

create index memberships_user_active_idx
  on public.memberships (user_id, organization_id)
  where status = 'active';
create index memberships_org_role_idx
  on public.memberships (organization_id, role_id)
  where status = 'active';

create table public.team_members (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  team_id uuid not null,
  membership_id uuid not null,
  is_manager boolean not null default false,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, team_id, membership_id),
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict,
  foreign key (organization_id, membership_id)
    references public.memberships(organization_id, id) on delete restrict
);

create index team_members_membership_idx
  on public.team_members (organization_id, membership_id);

create table public.invitations (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  email text not null,
  normalized_email text generated always as (lower(btrim(email))) stored,
  role_id uuid not null,
  team_id uuid,
  data_scope text not null default 'own'
    check (data_scope in ('own', 'team', 'all')),
  token_hash text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid not null references auth.users(id) on delete restrict,
  accepted_by uuid references auth.users(id) on delete restrict,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, role_id)
    references public.roles(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create unique index invitations_pending_email_idx
  on public.invitations (organization_id, normalized_email)
  where status = 'pending';

create table public.plans (
  id uuid primary key default extensions.gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  is_public boolean not null default true,
  is_active boolean not null default true,
  trial_days integer not null default 0 check (trial_days >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create table public.plan_entitlements (
  id uuid primary key default extensions.gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete restrict,
  entitlement_key text not null,
  enabled boolean not null default true,
  limit_value bigint check (limit_value is null or limit_value >= 0),
  configuration jsonb not null default '{}'::jsonb
    check (jsonb_typeof(configuration) = 'object'),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (plan_id, entitlement_key)
);

create table public.subscriptions (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  plan_id uuid not null references public.plans(id) on delete restrict,
  provider text not null default 'internal'
    check (provider in ('internal', 'stripe')),
  provider_customer_id text,
  provider_subscription_id text,
  status text not null default 'trialing'
    check (status in ('trialing', 'active', 'past_due', 'paused', 'cancelled', 'expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  trial_ends_at timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id)
);

create unique index subscriptions_provider_subscription_idx
  on public.subscriptions (provider, provider_subscription_id)
  where provider_subscription_id is not null;
create unique index subscriptions_one_current_idx
  on public.subscriptions (organization_id)
  where status in ('trialing', 'active', 'past_due', 'paused');

create table public.feature_flags (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  key text not null,
  enabled boolean not null default false,
  configuration jsonb not null default '{}'::jsonb
    check (jsonb_typeof(configuration) = 'object'),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, key)
);

create table public.usage_limits (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  metric_key text not null,
  hard_limit bigint check (hard_limit is null or hard_limit >= 0),
  period text not null default 'lifetime'
    check (period in ('day', 'month', 'billing_period', 'lifetime')),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, metric_key)
);

create table public.usage_counters (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  metric_key text not null,
  period_start timestamptz not null,
  period_end timestamptz,
  quantity bigint not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, metric_key, period_start)
);

create index usage_counters_lookup_idx
  on public.usage_counters (organization_id, metric_key, period_start desc);

create table public.number_sequences (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity_type text not null
    check (entity_type in ('customer', 'opportunity', 'quotation', 'order')),
  prefix text not null,
  date_pattern text not null default 'YYYY',
  padding smallint not null default 5 check (padding between 1 and 12),
  next_value bigint not null default 1 check (next_value > 0),
  reset_period text not null default 'year'
    check (reset_period in ('never', 'year', 'month')),
  last_reset_key text,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, entity_type)
);

create table public.support_access_grants (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  platform_user_id uuid not null references public.profiles(id) on delete restrict,
  approved_by uuid not null references auth.users(id) on delete restrict,
  reason text not null check (char_length(reason) between 10 and 1000),
  access_level text not null default 'read_only'
    check (access_level = 'read_only'),
  starts_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  check (expires_at > starts_at)
);

create index support_access_active_idx
  on public.support_access_grants (platform_user_id, organization_id, expires_at)
  where revoked_at is null;

create table public.notifications (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  recipient_user_id uuid not null references auth.users(id) on delete restrict,
  type text not null,
  title text not null,
  body text,
  related_entity_type text,
  related_entity_id uuid,
  action_url text,
  read_at timestamptz,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id)
);

create index notifications_recipient_unread_idx
  on public.notifications (recipient_user_id, created_at desc)
  where read_at is null;

create table public.notification_preferences (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  event_key text not null,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default false,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, user_id, event_key)
);

create table public.audit_logs (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  request_id text,
  ip_address inet,
  user_agent text,
  old_data jsonb,
  new_data jsonb,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default statement_timestamp()
);

create index audit_logs_org_created_idx
  on public.audit_logs (organization_id, created_at desc);
create index audit_logs_entity_idx
  on public.audit_logs (organization_id, entity_type, entity_id, created_at desc);
create index audit_logs_actor_idx
  on public.audit_logs (actor_user_id, created_at desc);

insert into public.permissions (key, name, description)
values
  ('organization.read', 'View organization', 'View workspace metadata and settings'),
  ('organization.manage', 'Manage organization', 'Manage workspace configuration and branding'),
  ('members.read', 'View members', 'View members, teams and roles'),
  ('members.manage', 'Manage members', 'Invite and administer members, teams and roles'),
  ('billing.read', 'View billing', 'View plan, subscription and usage'),
  ('billing.manage', 'Manage billing', 'Change subscription and billing settings'),
  ('customers.read', 'View customers', 'View customers in the permitted data scope'),
  ('customers.write', 'Manage customers', 'Create and update customers in the permitted data scope'),
  ('customers.delete', 'Archive customers', 'Soft-delete and restore customers'),
  ('customers.import', 'Import customers', 'Run customer imports and controlled rollbacks'),
  ('customers.export', 'Export customers', 'Export customer data'),
  ('contacts.read', 'View contacts', 'View contacts in the permitted data scope'),
  ('contacts.write', 'Manage contacts', 'Create and update contacts in the permitted data scope'),
  ('contacts.delete', 'Archive contacts', 'Soft-delete and restore contacts'),
  ('activities.read', 'View activities', 'View activities in the permitted data scope'),
  ('activities.write', 'Manage activities', 'Create and update activities in the permitted data scope'),
  ('opportunities.read', 'View opportunities', 'View opportunities in the permitted data scope'),
  ('opportunities.write', 'Manage opportunities', 'Create and update opportunities in the permitted data scope'),
  ('opportunities.delete', 'Archive opportunities', 'Soft-delete opportunities'),
  ('products.read', 'View products', 'View the product catalog and price lists'),
  ('products.write', 'Manage products', 'Manage the product catalog and price lists'),
  ('products.delete', 'Archive products', 'Soft-delete and restore products'),
  ('quotations.read', 'View quotations', 'View quotations in the permitted data scope'),
  ('quotations.write', 'Manage quotations', 'Create and revise quotations in the permitted data scope'),
  ('quotations.approve', 'Approve quotations', 'Approve quotation discounts and margins'),
  ('quotations.export', 'Export quotations', 'Generate and export quotation documents'),
  ('orders.read', 'View orders', 'View orders in the permitted data scope'),
  ('orders.write', 'Manage orders', 'Create and update orders in the permitted data scope'),
  ('deliveries.read', 'View deliveries', 'View order delivery information'),
  ('deliveries.write', 'Manage deliveries', 'Manage delivery execution'),
  ('payments.read', 'View payments', 'View payments and receivables'),
  ('payments.write', 'Manage payments', 'Record payments and reconcile receivables'),
  ('reports.read', 'View reports', 'View dashboards and reports in the permitted data scope'),
  ('reports.export', 'Export reports', 'Export reports and dashboards'),
  ('files.read', 'View files', 'View private organization files'),
  ('files.write', 'Manage files', 'Upload and remove private organization files'),
  ('settings.read', 'View settings', 'View custom fields, pipelines and shared configuration'),
  ('settings.manage', 'Manage settings', 'Manage custom fields, pipelines and shared configuration'),
  ('audit.read', 'View audit log', 'View tenant audit events'),
  ('ai.use', 'Use AI assistant', 'Use enabled AI assistance features')
on conflict (key) do update
set name = excluded.name,
    description = excluded.description;

insert into public.plans (key, name, description, trial_days, sort_order)
values
  ('free_trial', 'Free trial', 'Time-limited evaluation plan', 14, 10),
  ('starter', 'Starter', 'Core CRM for small teams', 0, 20),
  ('professional', 'Professional', 'Advanced workflows and reporting', 0, 30),
  ('enterprise', 'Enterprise', 'Custom limits, controls and support', 0, 40)
on conflict (key) do update
set name = excluded.name,
    description = excluded.description,
    trial_days = excluded.trial_days,
    sort_order = excluded.sort_order;

insert into public.plan_entitlements (plan_id, entitlement_key, enabled, limit_value)
select p.id, e.entitlement_key, e.enabled, e.limit_value
from public.plans p
join (
  values
    ('free_trial', 'users', true, 10::bigint),
    ('free_trial', 'customers', true, 1000::bigint),
    ('free_trial', 'storage_bytes', true, 1073741824::bigint),
    ('free_trial', 'ai_requests', true, 100::bigint),
    ('starter', 'users', true, 10::bigint),
    ('starter', 'customers', true, 5000::bigint),
    ('starter', 'storage_bytes', true, 5368709120::bigint),
    ('starter', 'ai_requests', false, 0::bigint),
    ('professional', 'users', true, 50::bigint),
    ('professional', 'customers', true, 50000::bigint),
    ('professional', 'storage_bytes', true, 53687091200::bigint),
    ('professional', 'ai_requests', true, 5000::bigint),
    ('enterprise', 'users', true, null::bigint),
    ('enterprise', 'customers', true, null::bigint),
    ('enterprise', 'storage_bytes', true, null::bigint),
    ('enterprise', 'ai_requests', true, null::bigint)
) as e(plan_key, entitlement_key, enabled, limit_value)
  on e.plan_key = p.key
on conflict (plan_id, entitlement_key) do update
set enabled = excluded.enabled,
    limit_value = excluded.limit_value,
    updated_at = statement_timestamp();

create or replace function app_private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app_private.handle_new_auth_user();

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'organizations',
    'organization_settings',
    'profiles',
    'departments',
    'teams',
    'roles',
    'memberships',
    'invitations',
    'plans',
    'plan_entitlements',
    'subscriptions',
    'feature_flags',
    'usage_limits',
    'usage_counters',
    'number_sequences',
    'support_access_grants',
    'notification_preferences'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function app_private.set_updated_at()',
      'set_' || table_name || '_updated_at',
      table_name
    );
  end loop;
end;
$$;

commit;
