begin;

create table public.customer_types (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  key text not null,
  name text not null,
  color text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, key)
);

create table public.customer_sources (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  key text not null,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, key)
);

create table public.customers (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null,
  customer_type_id uuid,
  source_id uuid,
  owner_membership_id uuid,
  team_id uuid,
  name text not null,
  short_name text,
  trading_name text,
  normalized_name text generated always as (
    lower(regexp_replace(name, '[^[:alnum:]]+', '', 'g'))
  ) stored,
  normalized_short_name text generated always as (
    lower(regexp_replace(coalesce(short_name, ''), '[^[:alnum:]]+', '', 'g'))
  ) stored,
  tax_id text,
  normalized_tax_id text generated always as (
    upper(regexp_replace(coalesce(tax_id, ''), '[^[:alnum:]]+', '', 'g'))
  ) stored,
  phone text,
  normalized_phone text generated always as (
    regexp_replace(coalesce(phone, ''), '[^0-9]+', '', 'g')
  ) stored,
  email text,
  normalized_email text generated always as (lower(btrim(coalesce(email, '')))) stored,
  website text,
  industry text,
  status text not null default 'prospect',
  tags_cache text[] not null default '{}'::text[],
  estimated_revenue numeric(20,4) not null default 0 check (estimated_revenue >= 0),
  company_size text,
  notes_plain text,
  country_code text default 'VN',
  province text,
  district text,
  ward text,
  postal_code text,
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  last_interaction_at timestamptz,
  last_purchase_at timestamptz,
  first_purchase_at timestamptz,
  total_revenue numeric(20,4) not null default 0 check (total_revenue >= 0),
  total_receivable numeric(20,4) not null default 0 check (total_receivable >= 0),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  search_vector tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(code, '') || ' ' ||
      coalesce(name, '') || ' ' ||
      coalesce(short_name, '') || ' ' ||
      coalesce(trading_name, '') || ' ' ||
      coalesce(tax_id, '') || ' ' ||
      coalesce(phone, '') || ' ' ||
      coalesce(email, '')
    )
  ) stored,
  unique (organization_id, id),
  foreign key (organization_id, customer_type_id)
    references public.customer_types(organization_id, id) on delete restrict,
  foreign key (organization_id, source_id)
    references public.customer_sources(organization_id, id) on delete restrict,
  foreign key (organization_id, owner_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create unique index customers_code_active_unique
  on public.customers (organization_id, lower(code))
  where deleted_at is null;
create index customers_list_idx
  on public.customers (organization_id, status, created_at desc)
  where deleted_at is null;
create index customers_owner_idx
  on public.customers (organization_id, owner_membership_id, updated_at desc)
  where deleted_at is null;
create index customers_team_idx
  on public.customers (organization_id, team_id, updated_at desc)
  where deleted_at is null;
create index customers_type_location_idx
  on public.customers (organization_id, customer_type_id, province)
  where deleted_at is null;
create index customers_search_idx on public.customers using gin (search_vector);
create index customers_name_trgm_idx
  on public.customers using gin (name extensions.gin_trgm_ops);
create index customers_normalized_name_trgm_idx
  on public.customers using gin (normalized_name extensions.gin_trgm_ops);
create index customers_tax_phone_email_idx
  on public.customers (organization_id, normalized_tax_id, normalized_phone, normalized_email)
  where deleted_at is null;

create table public.customer_addresses (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid not null,
  address_type text not null check (address_type in ('billing', 'shipping', 'office', 'other')),
  label text,
  recipient_name text,
  phone text,
  line1 text not null,
  line2 text,
  ward text,
  district text,
  province text,
  postal_code text,
  country_code text not null default 'VN',
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  is_primary boolean not null default false,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict
);

create unique index customer_addresses_one_primary_idx
  on public.customer_addresses (organization_id, customer_id, address_type)
  where is_primary and deleted_at is null;
create index customer_addresses_customer_idx
  on public.customer_addresses (organization_id, customer_id)
  where deleted_at is null;

create table public.contacts (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid not null,
  owner_membership_id uuid,
  team_id uuid,
  full_name text not null,
  job_title text,
  department_name text,
  phone text,
  normalized_phone text generated always as (
    regexp_replace(coalesce(phone, ''), '[^0-9]+', '', 'g')
  ) stored,
  email text,
  normalized_email text generated always as (lower(btrim(coalesce(email, '')))) stored,
  communication_channels jsonb not null default '{}'::jsonb
    check (jsonb_typeof(communication_channels) = 'object'),
  birth_date date,
  is_decision_maker boolean not null default false,
  is_influencer boolean not null default false,
  is_primary boolean not null default false,
  status text not null default 'active',
  notes_plain text,
  communication_preferences jsonb not null default '{}'::jsonb
    check (jsonb_typeof(communication_preferences) = 'object'),
  consent_status text check (consent_status in ('unknown', 'granted', 'withdrawn', 'not_required')),
  consent_updated_at timestamptz,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  search_vector tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(full_name, '') || ' ' ||
      coalesce(job_title, '') || ' ' ||
      coalesce(phone, '') || ' ' ||
      coalesce(email, '')
    )
  ) stored,
  unique (organization_id, id),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, owner_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create unique index contacts_one_primary_idx
  on public.contacts (organization_id, customer_id)
  where is_primary and deleted_at is null;
create index contacts_customer_idx
  on public.contacts (organization_id, customer_id, full_name)
  where deleted_at is null;
create index contacts_owner_idx
  on public.contacts (organization_id, owner_membership_id, updated_at desc)
  where deleted_at is null;
create index contacts_search_idx on public.contacts using gin (search_vector);
create index contacts_name_trgm_idx
  on public.contacts using gin (full_name extensions.gin_trgm_ops);
create index contacts_duplicate_idx
  on public.contacts (organization_id, normalized_email, normalized_phone)
  where deleted_at is null;

create table public.tags (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null,
  color text,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id)
);

create unique index tags_name_active_unique
  on public.tags (organization_id, lower(name))
  where deleted_at is null;

create table public.customer_tags (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid not null,
  tag_id uuid not null,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, customer_id, tag_id),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, tag_id)
    references public.tags(organization_id, id) on delete restrict
);

create table public.contact_tags (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  contact_id uuid not null,
  tag_id uuid not null,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, contact_id, tag_id),
  foreign key (organization_id, contact_id)
    references public.contacts(organization_id, id) on delete restrict,
  foreign key (organization_id, tag_id)
    references public.tags(organization_id, id) on delete restrict
);

create table public.customer_status_history (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid not null,
  from_status text,
  to_status text not null,
  changed_by uuid references auth.users(id) on delete restrict,
  reason text,
  changed_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict
);

create table public.customer_assignment_history (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid not null,
  from_membership_id uuid,
  to_membership_id uuid,
  from_team_id uuid,
  to_team_id uuid,
  changed_by uuid references auth.users(id) on delete restrict,
  reason text,
  changed_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, from_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, to_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, from_team_id)
    references public.teams(organization_id, id) on delete restrict,
  foreign key (organization_id, to_team_id)
    references public.teams(organization_id, id) on delete restrict
);

create table public.brands (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  website text,
  country_code text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, code)
);

create table public.product_categories (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  parent_id uuid,
  code text not null,
  name text not null,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, code),
  foreign key (organization_id, parent_id)
    references public.product_categories(organization_id, id) on delete restrict
);

create table public.units_of_measure (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, code)
);

create table public.products (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  sku text not null,
  name text not null,
  trade_name text,
  brand_id uuid,
  category_id uuid,
  unit_of_measure_id uuid,
  product_type text,
  description text,
  packaging text,
  specifications jsonb not null default '{}'::jsonb
    check (jsonb_typeof(specifications) = 'object'),
  storage_conditions text,
  shelf_life_days integer check (shelf_life_days is null or shelf_life_days >= 0),
  lead_time_days integer check (lead_time_days is null or lead_time_days >= 0),
  sale_price numeric(20,4) not null default 0 check (sale_price >= 0),
  currency_code text not null default 'VND' check (currency_code ~ '^[A-Z]{3}$'),
  vat_rate numeric(7,4) not null default 0 check (vat_rate between 0 and 100),
  business_status text not null default 'active',
  barcode text,
  image_path text,
  sales_notes text,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  search_vector tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(sku, '') || ' ' ||
      coalesce(name, '') || ' ' ||
      coalesce(trade_name, '') || ' ' ||
      coalesce(barcode, '')
    )
  ) stored,
  unique (organization_id, id),
  foreign key (organization_id, brand_id)
    references public.brands(organization_id, id) on delete restrict,
  foreign key (organization_id, category_id)
    references public.product_categories(organization_id, id) on delete restrict,
  foreign key (organization_id, unit_of_measure_id)
    references public.units_of_measure(organization_id, id) on delete restrict
);

create unique index products_sku_active_unique
  on public.products (organization_id, lower(sku))
  where deleted_at is null;
create index products_catalog_idx
  on public.products (organization_id, category_id, brand_id, business_status)
  where deleted_at is null;
create index products_search_idx on public.products using gin (search_vector);
create index products_name_trgm_idx
  on public.products using gin (name extensions.gin_trgm_ops);

create table public.product_costs (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  product_id uuid not null,
  amount numeric(20,4) not null check (amount >= 0),
  currency_code text not null default 'VND' check (currency_code ~ '^[A-Z]{3}$'),
  effective_from date not null,
  effective_to date,
  source text,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, product_id, effective_from),
  check (effective_to is null or effective_to >= effective_from),
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict
);

create index product_costs_current_idx
  on public.product_costs (organization_id, product_id, effective_from desc);

create table public.product_documents (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  product_id uuid not null,
  document_type text not null,
  title text not null,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  checksum_sha256 text,
  expires_on date,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, storage_path),
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict
);

create table public.product_equivalents (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  product_id uuid not null,
  equivalent_product_id uuid,
  competitor_brand text,
  competitor_product_name text,
  competitor_sku text,
  relationship_type text not null
    check (relationship_type in ('equivalent', 'alternative', 'competitor')),
  comparison jsonb not null default '{}'::jsonb
    check (jsonb_typeof(comparison) = 'object'),
  confidence numeric(5,2) check (confidence between 0 and 100),
  notes text,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  check (equivalent_product_id is not null or competitor_product_name is not null),
  check (equivalent_product_id is null or equivalent_product_id <> product_id),
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict,
  foreign key (organization_id, equivalent_product_id)
    references public.products(organization_id, id) on delete restrict
);

create table public.price_lists (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  currency_code text not null default 'VND' check (currency_code ~ '^[A-Z]{3}$'),
  customer_type_id uuid,
  valid_from date,
  valid_to date,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, code),
  check (valid_to is null or valid_from is null or valid_to >= valid_from),
  foreign key (organization_id, customer_type_id)
    references public.customer_types(organization_id, id) on delete restrict
);

create unique index price_lists_one_default_idx
  on public.price_lists (organization_id, currency_code)
  where is_default and is_active and deleted_at is null;

create table public.price_list_items (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  price_list_id uuid not null,
  product_id uuid not null,
  unit_price numeric(20,4) not null check (unit_price >= 0),
  minimum_quantity numeric(20,4) not null default 1 check (minimum_quantity > 0),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, price_list_id, product_id, minimum_quantity),
  foreign key (organization_id, price_list_id)
    references public.price_lists(organization_id, id) on delete restrict,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict
);

create table public.product_price_history (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  product_id uuid not null,
  price_list_id uuid,
  old_price numeric(20,4) check (old_price is null or old_price >= 0),
  new_price numeric(20,4) not null check (new_price >= 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  reason text,
  changed_by uuid references auth.users(id) on delete restrict,
  changed_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict,
  foreign key (organization_id, price_list_id)
    references public.price_lists(organization_id, id) on delete restrict
);

create table public.pipelines (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  key text not null,
  name text not null,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, key)
);

create unique index pipelines_one_default_idx
  on public.pipelines (organization_id)
  where is_default and is_active and deleted_at is null;

create table public.pipeline_stages (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  pipeline_id uuid not null,
  key text not null,
  name text not null,
  probability numeric(7,4) not null default 0 check (probability between 0 and 100),
  stage_type text not null default 'open'
    check (stage_type in ('open', 'won', 'lost')),
  color text,
  sort_order integer not null,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, pipeline_id, key),
  unique (organization_id, pipeline_id, sort_order),
  foreign key (organization_id, pipeline_id)
    references public.pipelines(organization_id, id) on delete restrict
);

create table public.opportunities (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  customer_id uuid not null,
  primary_contact_id uuid,
  pipeline_id uuid not null,
  stage_id uuid not null,
  owner_membership_id uuid not null,
  team_id uuid,
  expected_value numeric(20,4) not null default 0 check (expected_value >= 0),
  currency_code text not null default 'VND' check (currency_code ~ '^[A-Z]{3}$'),
  probability numeric(7,4) not null default 0 check (probability between 0 and 100),
  weighted_value numeric(20,4) generated always as (
    round(expected_value * probability / 100, 4)
  ) stored,
  expected_close_date date,
  source text,
  competitors jsonb not null default '[]'::jsonb
    check (jsonb_typeof(competitors) = 'array'),
  outcome_reason text,
  next_action text,
  last_activity_at timestamptz,
  closed_at timestamptz,
  notes_plain text,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(code, '') || ' ' || coalesce(name, ''))
  ) stored,
  unique (organization_id, id),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, primary_contact_id)
    references public.contacts(organization_id, id) on delete restrict,
  foreign key (organization_id, pipeline_id)
    references public.pipelines(organization_id, id) on delete restrict,
  foreign key (organization_id, stage_id)
    references public.pipeline_stages(organization_id, id) on delete restrict,
  foreign key (organization_id, owner_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create unique index opportunities_code_active_unique
  on public.opportunities (organization_id, lower(code))
  where deleted_at is null;
create index opportunities_pipeline_idx
  on public.opportunities (organization_id, pipeline_id, stage_id, expected_close_date)
  where deleted_at is null;
create index opportunities_owner_idx
  on public.opportunities (organization_id, owner_membership_id, updated_at desc)
  where deleted_at is null;
create index opportunities_team_idx
  on public.opportunities (organization_id, team_id, updated_at desc)
  where deleted_at is null;
create index opportunities_search_idx on public.opportunities using gin (search_vector);

create table public.opportunity_products (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  opportunity_id uuid not null,
  product_id uuid not null,
  quantity numeric(20,4) not null default 1 check (quantity > 0),
  estimated_unit_price numeric(20,4) check (estimated_unit_price is null or estimated_unit_price >= 0),
  notes text,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, opportunity_id, product_id),
  foreign key (organization_id, opportunity_id)
    references public.opportunities(organization_id, id) on delete restrict,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict
);

create table public.opportunity_stage_history (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  opportunity_id uuid not null,
  from_stage_id uuid,
  to_stage_id uuid not null,
  entered_at timestamptz not null default statement_timestamp(),
  exited_at timestamptz,
  changed_by uuid references auth.users(id) on delete restrict,
  reason text,
  unique (organization_id, id),
  check (exited_at is null or exited_at >= entered_at),
  foreign key (organization_id, opportunity_id)
    references public.opportunities(organization_id, id) on delete restrict,
  foreign key (organization_id, from_stage_id)
    references public.pipeline_stages(organization_id, id) on delete restrict,
  foreign key (organization_id, to_stage_id)
    references public.pipeline_stages(organization_id, id) on delete restrict
);

create index opportunity_stage_history_aging_idx
  on public.opportunity_stage_history (organization_id, opportunity_id, entered_at desc);

create table public.activity_types (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  key text not null,
  name text not null,
  color text,
  icon_key text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, key)
);

create table public.activities (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  activity_type_id uuid not null,
  owner_membership_id uuid not null,
  team_id uuid,
  customer_id uuid,
  contact_id uuid,
  opportunity_id uuid,
  title text not null,
  content_plain text,
  content_rich jsonb,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'completed', 'cancelled')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  starts_at timestamptz,
  due_at timestamptz,
  completed_at timestamptz,
  recurrence_summary text,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  check (due_at is null or starts_at is null or due_at >= starts_at),
  foreign key (organization_id, activity_type_id)
    references public.activity_types(organization_id, id) on delete restrict,
  foreign key (organization_id, owner_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict,
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, contact_id)
    references public.contacts(organization_id, id) on delete restrict,
  foreign key (organization_id, opportunity_id)
    references public.opportunities(organization_id, id) on delete restrict
);

create index activities_due_idx
  on public.activities (organization_id, status, due_at)
  where deleted_at is null and status in ('open', 'in_progress');
create index activities_owner_idx
  on public.activities (organization_id, owner_membership_id, starts_at)
  where deleted_at is null;
create index activities_team_idx
  on public.activities (organization_id, team_id, starts_at)
  where deleted_at is null;
create index activities_customer_timeline_idx
  on public.activities (organization_id, customer_id, created_at desc)
  where deleted_at is null;

create table public.activity_assignees (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  activity_id uuid not null,
  membership_id uuid not null,
  assigned_by uuid references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, activity_id, membership_id),
  foreign key (organization_id, activity_id)
    references public.activities(organization_id, id) on delete restrict,
  foreign key (organization_id, membership_id)
    references public.memberships(organization_id, id) on delete restrict
);

create index activity_assignees_member_idx
  on public.activity_assignees (organization_id, membership_id, activity_id);

create table public.activity_watchers (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  activity_id uuid not null,
  membership_id uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, activity_id, membership_id),
  foreign key (organization_id, activity_id)
    references public.activities(organization_id, id) on delete restrict,
  foreign key (organization_id, membership_id)
    references public.memberships(organization_id, id) on delete restrict
);

create table public.activity_checklist_items (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  activity_id uuid not null,
  title text not null,
  sort_order integer not null default 0,
  completed_at timestamptz,
  completed_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, activity_id)
    references public.activities(organization_id, id) on delete restrict
);

create table public.activity_recurrence_rules (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  activity_id uuid not null,
  rrule text not null,
  timezone text not null default 'Asia/Ho_Chi_Minh',
  next_occurrence_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, activity_id),
  foreign key (organization_id, activity_id)
    references public.activities(organization_id, id) on delete restrict
);

create table public.reminders (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  activity_id uuid not null,
  recipient_user_id uuid not null references auth.users(id) on delete restrict,
  remind_at timestamptz not null,
  delivery_channel text not null default 'in_app'
    check (delivery_channel in ('in_app', 'email')),
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'cancelled')),
  sent_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, activity_id)
    references public.activities(organization_id, id) on delete restrict
);

create index reminders_pending_idx
  on public.reminders (remind_at)
  where status = 'pending';

create table public.sales_targets (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  membership_id uuid,
  team_id uuid,
  department_id uuid,
  product_id uuid,
  brand_id uuid,
  product_category_id uuid,
  period_type text not null check (period_type in ('month', 'quarter', 'year')),
  period_start date not null,
  period_end date not null,
  target_amount numeric(20,4) not null check (target_amount >= 0),
  currency_code text not null default 'VND' check (currency_code ~ '^[A-Z]{3}$'),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  check (period_end >= period_start),
  check (num_nonnulls(membership_id, team_id, department_id, product_id, brand_id, product_category_id) = 1),
  foreign key (organization_id, membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict,
  foreign key (organization_id, department_id)
    references public.departments(organization_id, id) on delete restrict,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict,
  foreign key (organization_id, brand_id)
    references public.brands(organization_id, id) on delete restrict,
  foreign key (organization_id, product_category_id)
    references public.product_categories(organization_id, id) on delete restrict
);

create index sales_targets_period_idx
  on public.sales_targets (organization_id, period_start, period_end)
  where deleted_at is null;

insert into public.permissions (key, name, description)
values
  ('products.cost_read', 'View product costs', 'View restricted product cost and margin data')
on conflict (key) do update
set name = excluded.name,
    description = excluded.description;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'customer_types',
    'customer_sources',
    'customers',
    'customer_addresses',
    'contacts',
    'tags',
    'brands',
    'product_categories',
    'units_of_measure',
    'products',
    'product_documents',
    'product_equivalents',
    'price_lists',
    'price_list_items',
    'pipelines',
    'pipeline_stages',
    'opportunities',
    'opportunity_products',
    'activity_types',
    'activities',
    'activity_checklist_items',
    'activity_recurrence_rules',
    'reminders',
    'sales_targets'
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
