begin;

create table public.quotations (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  number text not null,
  customer_id uuid not null,
  contact_id uuid,
  opportunity_id uuid,
  owner_membership_id uuid not null,
  team_id uuid,
  current_version_id uuid,
  status text not null default 'draft'
    check (status in (
      'draft', 'pending_approval', 'approved', 'sent', 'viewed',
      'accepted', 'rejected', 'expired', 'cancelled'
    )),
  accepted_at timestamptz,
  rejected_at timestamptz,
  cancelled_at timestamptz,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(number, ''))
  ) stored,
  unique (organization_id, id),
  unique (organization_id, number),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, contact_id)
    references public.contacts(organization_id, id) on delete restrict,
  foreign key (organization_id, opportunity_id)
    references public.opportunities(organization_id, id) on delete restrict,
  foreign key (organization_id, owner_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create index quotations_status_expiry_idx
  on public.quotations (organization_id, status, updated_at desc)
  where deleted_at is null;
create index quotations_owner_idx
  on public.quotations (organization_id, owner_membership_id, created_at desc)
  where deleted_at is null;
create index quotations_team_idx
  on public.quotations (organization_id, team_id, created_at desc)
  where deleted_at is null;
create index quotations_customer_idx
  on public.quotations (organization_id, customer_id, created_at desc)
  where deleted_at is null;
create index quotations_search_idx on public.quotations using gin (search_vector);

create table public.quotation_versions (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  quotation_id uuid not null,
  version_number integer not null check (version_number > 0),
  lifecycle_state text not null default 'draft'
    check (lifecycle_state in ('draft', 'finalized', 'superseded')),
  issue_date date not null,
  valid_until date,
  currency_code text not null default 'VND' check (currency_code ~ '^[A-Z]{3}$'),
  exchange_rate numeric(20,8) not null default 1 check (exchange_rate > 0),
  seller_snapshot jsonb not null check (jsonb_typeof(seller_snapshot) = 'object'),
  customer_snapshot jsonb not null check (jsonb_typeof(customer_snapshot) = 'object'),
  contact_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(contact_snapshot) = 'object'),
  billing_address_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(billing_address_snapshot) = 'object'),
  shipping_address_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(shipping_address_snapshot) = 'object'),
  subtotal numeric(20,4) not null default 0 check (subtotal >= 0),
  discount_total numeric(20,4) not null default 0 check (discount_total >= 0),
  shipping_amount numeric(20,4) not null default 0 check (shipping_amount >= 0),
  tax_total numeric(20,4) not null default 0 check (tax_total >= 0),
  grand_total numeric(20,4) not null default 0 check (grand_total >= 0),
  base_currency_total numeric(20,4) not null default 0 check (base_currency_total >= 0),
  rounding_adjustment numeric(20,4) not null default 0,
  payment_terms text,
  delivery_terms text,
  delivery_lead_time text,
  notes text,
  internal_notes text,
  finalized_at timestamptz,
  finalized_by uuid references auth.users(id) on delete restrict,
  superseded_at timestamptz,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, quotation_id, id),
  unique (organization_id, quotation_id, version_number),
  check (valid_until is null or valid_until >= issue_date),
  check (
    (lifecycle_state = 'draft' and finalized_at is null)
    or (lifecycle_state in ('finalized', 'superseded') and finalized_at is not null)
  ),
  foreign key (organization_id, quotation_id)
    references public.quotations(organization_id, id) on delete restrict
);

alter table public.quotations
  add constraint quotations_current_version_fk
  foreign key (organization_id, id, current_version_id)
  references public.quotation_versions(organization_id, quotation_id, id)
  on delete restrict
  deferrable initially deferred;

create index quotation_versions_quote_idx
  on public.quotation_versions (organization_id, quotation_id, version_number desc);
create index quotation_versions_expiry_idx
  on public.quotation_versions (organization_id, valid_until)
  where lifecycle_state = 'finalized';

create table public.quotation_items (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  quotation_version_id uuid not null,
  product_id uuid,
  line_number integer not null check (line_number > 0),
  sku_snapshot text,
  product_name_snapshot text not null,
  trade_name_snapshot text,
  brand_snapshot text,
  packaging_snapshot text,
  unit_snapshot text,
  description_snapshot text,
  specification_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(specification_snapshot) = 'object'),
  quantity numeric(20,4) not null check (quantity > 0),
  list_unit_price numeric(20,4) not null default 0 check (list_unit_price >= 0),
  unit_price numeric(20,4) not null check (unit_price >= 0),
  discount_type text check (discount_type in ('percentage', 'amount')),
  discount_value numeric(20,4) not null default 0 check (discount_value >= 0),
  discount_amount numeric(20,4) not null default 0 check (discount_amount >= 0),
  vat_rate numeric(7,4) not null default 0 check (vat_rate between 0 and 100),
  net_amount numeric(20,4) not null default 0 check (net_amount >= 0),
  tax_amount numeric(20,4) not null default 0 check (tax_amount >= 0),
  gross_amount numeric(20,4) not null default 0 check (gross_amount >= 0),
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, quotation_version_id, line_number),
  foreign key (organization_id, quotation_version_id)
    references public.quotation_versions(organization_id, id) on delete restrict,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict
);

create index quotation_items_version_idx
  on public.quotation_items (organization_id, quotation_version_id, sort_order);

create table public.quotation_item_cost_snapshots (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  quotation_item_id uuid not null,
  unit_cost numeric(20,4) not null check (unit_cost >= 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  exchange_rate numeric(20,8) not null default 1 check (exchange_rate > 0),
  total_cost numeric(20,4) not null check (total_cost >= 0),
  margin_amount numeric(20,4) not null,
  margin_percentage numeric(9,4),
  source text,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, quotation_item_id),
  foreign key (organization_id, quotation_item_id)
    references public.quotation_items(organization_id, id) on delete restrict
);

create table public.approval_rules (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null,
  applies_to text not null default 'quotation'
    check (applies_to = 'quotation'),
  minimum_discount_percentage numeric(7,4)
    check (minimum_discount_percentage between 0 and 100),
  maximum_margin_percentage numeric(9,4),
  minimum_total numeric(20,4) check (minimum_total is null or minimum_total >= 0),
  currency_code text check (currency_code is null or currency_code ~ '^[A-Z]{3}$'),
  priority integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id)
);

create table public.approval_rule_steps (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  approval_rule_id uuid not null,
  step_number integer not null check (step_number > 0),
  approver_role_id uuid,
  approver_membership_id uuid,
  required_approvals smallint not null default 1 check (required_approvals > 0),
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, approval_rule_id, step_number),
  check (num_nonnulls(approver_role_id, approver_membership_id) = 1),
  foreign key (organization_id, approval_rule_id)
    references public.approval_rules(organization_id, id) on delete restrict,
  foreign key (organization_id, approver_role_id)
    references public.roles(organization_id, id) on delete restrict,
  foreign key (organization_id, approver_membership_id)
    references public.memberships(organization_id, id) on delete restrict
);

create table public.approval_requests (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  quotation_id uuid not null,
  quotation_version_id uuid not null,
  approval_rule_id uuid,
  current_step integer not null default 1 check (current_step > 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled', 'superseded')),
  requested_by uuid not null references auth.users(id) on delete restrict,
  requested_at timestamptz not null default statement_timestamp(),
  resolved_at timestamptz,
  reason text,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, quotation_id)
    references public.quotations(organization_id, id) on delete restrict,
  foreign key (organization_id, quotation_version_id)
    references public.quotation_versions(organization_id, id) on delete restrict,
  foreign key (organization_id, approval_rule_id)
    references public.approval_rules(organization_id, id) on delete restrict
);

create index approval_requests_pending_idx
  on public.approval_requests (organization_id, status, requested_at)
  where status = 'pending';

create table public.approval_decisions (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  approval_request_id uuid not null,
  step_number integer not null check (step_number > 0),
  approver_membership_id uuid not null,
  decision text not null check (decision in ('approved', 'rejected')),
  comment text,
  decided_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, approval_request_id, step_number, approver_membership_id),
  foreign key (organization_id, approval_request_id)
    references public.approval_requests(organization_id, id) on delete restrict,
  foreign key (organization_id, approver_membership_id)
    references public.memberships(organization_id, id) on delete restrict
);

create table public.quotation_send_history (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  quotation_id uuid not null,
  quotation_version_id uuid not null,
  channel text not null default 'email' check (channel in ('email', 'download', 'link')),
  recipient text,
  provider_message_id text,
  status text not null check (status in ('queued', 'sent', 'delivered', 'failed', 'downloaded')),
  document_attachment_id uuid,
  sent_by uuid references auth.users(id) on delete restrict,
  sent_at timestamptz not null default statement_timestamp(),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  unique (organization_id, id),
  foreign key (organization_id, quotation_id)
    references public.quotations(organization_id, id) on delete restrict,
  foreign key (organization_id, quotation_version_id)
    references public.quotation_versions(organization_id, id) on delete restrict
);

create table public.quotation_acceptance_events (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  quotation_id uuid not null,
  quotation_version_id uuid not null,
  event_type text not null check (event_type in ('viewed', 'accepted', 'rejected', 'expired')),
  actor_name text,
  actor_email text,
  occurred_at timestamptz not null default statement_timestamp(),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  unique (organization_id, id),
  foreign key (organization_id, quotation_id)
    references public.quotations(organization_id, id) on delete restrict,
  foreign key (organization_id, quotation_version_id)
    references public.quotation_versions(organization_id, id) on delete restrict
);

create table public.orders (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  number text not null,
  source_quotation_id uuid,
  source_quotation_version_id uuid,
  customer_id uuid not null,
  contact_id uuid,
  owner_membership_id uuid not null,
  team_id uuid,
  status text not null default 'draft'
    check (status in (
      'draft', 'confirmed', 'processing', 'partially_delivered',
      'delivered', 'completed', 'cancelled'
    )),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'partially_paid', 'paid', 'overdue', 'cancelled')),
  delivery_status text not null default 'pending'
    check (delivery_status in ('pending', 'partially_delivered', 'delivered', 'cancelled')),
  order_date date not null,
  expected_delivery_date date,
  currency_code text not null default 'VND' check (currency_code ~ '^[A-Z]{3}$'),
  exchange_rate numeric(20,8) not null default 1 check (exchange_rate > 0),
  seller_snapshot jsonb not null check (jsonb_typeof(seller_snapshot) = 'object'),
  customer_snapshot jsonb not null check (jsonb_typeof(customer_snapshot) = 'object'),
  contact_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(contact_snapshot) = 'object'),
  billing_address_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(billing_address_snapshot) = 'object'),
  shipping_address_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(shipping_address_snapshot) = 'object'),
  subtotal numeric(20,4) not null default 0 check (subtotal >= 0),
  discount_total numeric(20,4) not null default 0 check (discount_total >= 0),
  shipping_amount numeric(20,4) not null default 0 check (shipping_amount >= 0),
  tax_total numeric(20,4) not null default 0 check (tax_total >= 0),
  grand_total numeric(20,4) not null default 0 check (grand_total >= 0),
  base_currency_total numeric(20,4) not null default 0 check (base_currency_total >= 0),
  payment_terms text,
  delivery_terms text,
  notes text,
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users(id) on delete restrict,
  cancelled_at timestamptz,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(number, ''))
  ) stored,
  unique (organization_id, id),
  unique (organization_id, number),
  foreign key (organization_id, source_quotation_id)
    references public.quotations(organization_id, id) on delete restrict,
  foreign key (organization_id, source_quotation_version_id)
    references public.quotation_versions(organization_id, id) on delete restrict,
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, contact_id)
    references public.contacts(organization_id, id) on delete restrict,
  foreign key (organization_id, owner_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create index orders_status_idx
  on public.orders (organization_id, status, order_date desc)
  where deleted_at is null;
create index orders_payment_due_idx
  on public.orders (organization_id, payment_status, expected_delivery_date)
  where deleted_at is null;
create index orders_owner_idx
  on public.orders (organization_id, owner_membership_id, order_date desc)
  where deleted_at is null;
create index orders_customer_idx
  on public.orders (organization_id, customer_id, order_date desc)
  where deleted_at is null;
create index orders_search_idx on public.orders using gin (search_vector);

create table public.order_items (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  order_id uuid not null,
  product_id uuid,
  source_quotation_item_id uuid,
  line_number integer not null check (line_number > 0),
  sku_snapshot text,
  product_name_snapshot text not null,
  trade_name_snapshot text,
  brand_snapshot text,
  packaging_snapshot text,
  unit_snapshot text,
  description_snapshot text,
  specification_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(specification_snapshot) = 'object'),
  quantity numeric(20,4) not null check (quantity > 0),
  delivered_quantity numeric(20,4) not null default 0
    check (delivered_quantity >= 0 and delivered_quantity <= quantity),
  unit_price numeric(20,4) not null check (unit_price >= 0),
  discount_amount numeric(20,4) not null default 0 check (discount_amount >= 0),
  vat_rate numeric(7,4) not null default 0 check (vat_rate between 0 and 100),
  net_amount numeric(20,4) not null default 0 check (net_amount >= 0),
  tax_amount numeric(20,4) not null default 0 check (tax_amount >= 0),
  gross_amount numeric(20,4) not null default 0 check (gross_amount >= 0),
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, order_id, line_number),
  foreign key (organization_id, order_id)
    references public.orders(organization_id, id) on delete restrict,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete restrict,
  foreign key (organization_id, source_quotation_item_id)
    references public.quotation_items(organization_id, id) on delete restrict
);

create index order_items_order_idx
  on public.order_items (organization_id, order_id, sort_order);

create table public.order_item_cost_snapshots (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  order_item_id uuid not null,
  unit_cost numeric(20,4) not null check (unit_cost >= 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  exchange_rate numeric(20,8) not null default 1 check (exchange_rate > 0),
  total_cost numeric(20,4) not null check (total_cost >= 0),
  margin_amount numeric(20,4) not null,
  margin_percentage numeric(9,4),
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, order_item_id),
  foreign key (organization_id, order_item_id)
    references public.order_items(organization_id, id) on delete restrict
);

create table public.order_status_history (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  order_id uuid not null,
  from_status text,
  to_status text not null,
  reason text,
  changed_by uuid references auth.users(id) on delete restrict,
  changed_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, order_id)
    references public.orders(organization_id, id) on delete restrict
);

create table public.deliveries (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  order_id uuid not null,
  delivery_number text not null,
  status text not null default 'planned'
    check (status in ('planned', 'in_transit', 'delivered', 'failed', 'cancelled')),
  planned_date date,
  shipped_at timestamptz,
  delivered_at timestamptz,
  carrier text,
  tracking_number text,
  shipping_address_snapshot jsonb not null
    check (jsonb_typeof(shipping_address_snapshot) = 'object'),
  recipient_name text,
  notes text,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, delivery_number),
  foreign key (organization_id, order_id)
    references public.orders(organization_id, id) on delete restrict
);

create index deliveries_order_idx
  on public.deliveries (organization_id, order_id, created_at desc);

create table public.delivery_items (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  delivery_id uuid not null,
  order_item_id uuid not null,
  quantity numeric(20,4) not null check (quantity > 0),
  lot_number text,
  serial_numbers text[],
  expiry_date date,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, delivery_id, order_item_id, lot_number),
  foreign key (organization_id, delivery_id)
    references public.deliveries(organization_id, id) on delete restrict,
  foreign key (organization_id, order_item_id)
    references public.order_items(organization_id, id) on delete restrict
);

create table public.payment_schedules (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  order_id uuid not null,
  installment_number integer not null check (installment_number > 0),
  description text,
  due_date date not null,
  amount numeric(20,4) not null check (amount > 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  status text not null default 'pending'
    check (status in ('pending', 'partially_paid', 'paid', 'cancelled')),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, order_id, installment_number),
  foreign key (organization_id, order_id)
    references public.orders(organization_id, id) on delete restrict
);

create index payment_schedules_due_idx
  on public.payment_schedules (organization_id, status, due_date);

create table public.receivables (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  order_id uuid not null,
  payment_schedule_id uuid,
  customer_id uuid not null,
  due_date date not null,
  original_amount numeric(20,4) not null check (original_amount > 0),
  outstanding_amount numeric(20,4) not null
    check (outstanding_amount >= 0 and outstanding_amount <= original_amount),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  status text not null default 'open'
    check (status in ('open', 'partially_paid', 'paid', 'written_off', 'cancelled')),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, order_id)
    references public.orders(organization_id, id) on delete restrict,
  foreign key (organization_id, payment_schedule_id)
    references public.payment_schedules(organization_id, id) on delete restrict,
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict
);

create index receivables_aging_idx
  on public.receivables (organization_id, status, due_date)
  where status in ('open', 'partially_paid');
create index receivables_customer_idx
  on public.receivables (organization_id, customer_id, due_date);

create table public.payments (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  payment_number text not null,
  customer_id uuid not null,
  received_at timestamptz not null,
  amount numeric(20,4) not null check (amount > 0),
  unallocated_amount numeric(20,4) not null
    check (unallocated_amount >= 0 and unallocated_amount <= amount),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  exchange_rate numeric(20,8) not null default 1 check (exchange_rate > 0),
  payment_method text,
  reference_number text,
  status text not null default 'draft'
    check (status in ('draft', 'posted', 'reversed')),
  notes text,
  evidence_attachment_id uuid,
  posted_at timestamptz,
  posted_by uuid references auth.users(id) on delete restrict,
  reversed_at timestamptz,
  reversed_by uuid references auth.users(id) on delete restrict,
  reversal_of_payment_id uuid,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, payment_number),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, reversal_of_payment_id)
    references public.payments(organization_id, id) on delete restrict
);

create index payments_customer_date_idx
  on public.payments (organization_id, customer_id, received_at desc);
create index payments_status_date_idx
  on public.payments (organization_id, status, received_at desc);

create table public.payment_allocations (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  payment_id uuid not null,
  receivable_id uuid not null,
  amount numeric(20,4) not null check (amount > 0),
  allocated_by uuid references auth.users(id) on delete restrict,
  allocated_at timestamptz not null default statement_timestamp(),
  reversed_at timestamptz,
  reversed_by uuid references auth.users(id) on delete restrict,
  unique (organization_id, id),
  unique (organization_id, payment_id, receivable_id, allocated_at),
  foreign key (organization_id, payment_id)
    references public.payments(organization_id, id) on delete restrict,
  foreign key (organization_id, receivable_id)
    references public.receivables(organization_id, id) on delete restrict
);

create index payment_allocations_payment_idx
  on public.payment_allocations (organization_id, payment_id)
  where reversed_at is null;
create index payment_allocations_receivable_idx
  on public.payment_allocations (organization_id, receivable_id)
  where reversed_at is null;

create table public.reconciliation_events (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  payment_id uuid,
  receivable_id uuid,
  event_type text not null
    check (event_type in ('posted', 'allocated', 'unallocated', 'reversed', 'written_off', 'adjusted')),
  amount numeric(20,4),
  reason text,
  performed_by uuid references auth.users(id) on delete restrict,
  occurred_at timestamptz not null default statement_timestamp(),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  unique (organization_id, id),
  check (payment_id is not null or receivable_id is not null),
  foreign key (organization_id, payment_id)
    references public.payments(organization_id, id) on delete restrict,
  foreign key (organization_id, receivable_id)
    references public.receivables(organization_id, id) on delete restrict
);

create table public.revenue_recognition_events (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  order_id uuid not null,
  delivery_id uuid,
  recognition_date date not null,
  amount numeric(20,4) not null check (amount > 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  policy_key text not null,
  reversal_of_event_id uuid,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, order_id)
    references public.orders(organization_id, id) on delete restrict,
  foreign key (organization_id, delivery_id)
    references public.deliveries(organization_id, id) on delete restrict,
  foreign key (organization_id, reversal_of_event_id)
    references public.revenue_recognition_events(organization_id, id) on delete restrict
);

create index revenue_recognition_period_idx
  on public.revenue_recognition_events (organization_id, recognition_date, order_id);

alter table public.activities
  add column quotation_id uuid,
  add column order_id uuid,
  add constraint activities_quotation_fk
    foreign key (organization_id, quotation_id)
    references public.quotations(organization_id, id) on delete restrict,
  add constraint activities_order_fk
    foreign key (organization_id, order_id)
    references public.orders(organization_id, id) on delete restrict;

create table public.file_categories (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  key text not null,
  name text not null,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, key)
);

create table public.attachments (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  category_id uuid,
  storage_bucket text not null default 'crm-private',
  storage_path text not null,
  original_file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0 and size_bytes <= 26214400),
  checksum_sha256 text,
  status text not null default 'pending'
    check (status in ('pending', 'available', 'quarantined', 'deleted')),
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  uploaded_at timestamptz,
  deleted_by uuid references auth.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, storage_bucket, storage_path),
  check (split_part(storage_path, '/', 1) = organization_id::text),
  foreign key (organization_id, category_id)
    references public.file_categories(organization_id, id) on delete restrict
);

create index attachments_org_status_idx
  on public.attachments (organization_id, status, created_at desc);

alter table public.quotation_send_history
  add constraint quotation_send_attachment_fk
  foreign key (organization_id, document_attachment_id)
  references public.attachments(organization_id, id) on delete restrict;

alter table public.payments
  add constraint payments_evidence_attachment_fk
  foreign key (organization_id, evidence_attachment_id)
  references public.attachments(organization_id, id) on delete restrict;

create table public.attachment_links (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  attachment_id uuid not null,
  entity_type text not null
    check (entity_type in (
      'customer', 'contact', 'opportunity', 'activity', 'product',
      'quotation', 'quotation_version', 'order', 'delivery', 'payment',
      'support_case', 'marketing_touchpoint'
    )),
  entity_id uuid not null,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, attachment_id, entity_type, entity_id),
  foreign key (organization_id, attachment_id)
    references public.attachments(organization_id, id) on delete restrict
);

create index attachment_links_entity_idx
  on public.attachment_links (organization_id, entity_type, entity_id);

create table public.notes (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity_type text not null,
  entity_id uuid not null,
  title text,
  content_plain text,
  content_rich jsonb,
  is_pinned boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id)
);

create index notes_entity_idx
  on public.notes (organization_id, entity_type, entity_id, created_at desc)
  where deleted_at is null;

create table public.discussion_threads (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity_type text not null,
  entity_id uuid not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  archived_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, entity_type, entity_id)
);

create table public.comments (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  thread_id uuid not null,
  parent_comment_id uuid,
  content_plain text not null,
  content_rich jsonb,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, thread_id)
    references public.discussion_threads(organization_id, id) on delete restrict,
  foreign key (organization_id, parent_comment_id)
    references public.comments(organization_id, id) on delete restrict
);

create index comments_thread_idx
  on public.comments (organization_id, thread_id, created_at)
  where deleted_at is null;

create table public.mentions (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  comment_id uuid not null,
  mentioned_user_id uuid not null references auth.users(id) on delete restrict,
  notified_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, comment_id, mentioned_user_id),
  foreign key (organization_id, comment_id)
    references public.comments(organization_id, id) on delete restrict
);

create table public.custom_field_definitions (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity_type text not null
    check (entity_type in ('customer', 'contact', 'opportunity', 'product', 'quotation', 'order')),
  internal_key text not null check (internal_key ~ '^[a-z][a-z0-9_]*$'),
  label text not null,
  data_type text not null
    check (data_type in (
      'text', 'long_text', 'number', 'currency', 'percentage', 'date',
      'datetime', 'checkbox', 'single_select', 'multi_select', 'url', 'email', 'phone'
    )),
  is_required boolean not null default false,
  default_value jsonb,
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  display_order integer not null default 0,
  is_active boolean not null default true,
  validation jsonb not null default '{}'::jsonb check (jsonb_typeof(validation) = 'object'),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, entity_type, internal_key)
);

create table public.custom_field_values (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  definition_id uuid not null,
  entity_id uuid not null,
  text_value text,
  number_value numeric(30,8),
  boolean_value boolean,
  date_value date,
  datetime_value timestamptz,
  json_value jsonb,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, definition_id, entity_id),
  check (num_nonnulls(text_value, number_value, boolean_value, date_value, datetime_value, json_value) <= 1),
  foreign key (organization_id, definition_id)
    references public.custom_field_definitions(organization_id, id) on delete restrict
);

create index custom_field_values_entity_idx
  on public.custom_field_values (organization_id, entity_id, definition_id);
create index custom_field_values_text_idx
  on public.custom_field_values (organization_id, definition_id, text_value)
  where text_value is not null;
create index custom_field_values_number_idx
  on public.custom_field_values (organization_id, definition_id, number_value)
  where number_value is not null;
create index custom_field_values_json_idx
  on public.custom_field_values using gin (json_value)
  where json_value is not null;

create table public.saved_views (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  entity_type text not null,
  name text not null,
  configuration jsonb not null check (jsonb_typeof(configuration) = 'object'),
  is_default boolean not null default false,
  is_shared boolean not null default false,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id)
);

create table public.saved_view_shares (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  saved_view_id uuid not null,
  role_id uuid,
  team_id uuid,
  shared_with_user_id uuid references auth.users(id) on delete restrict,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  check (num_nonnulls(role_id, team_id, shared_with_user_id) = 1),
  foreign key (organization_id, saved_view_id)
    references public.saved_views(organization_id, id) on delete restrict,
  foreign key (organization_id, role_id)
    references public.roles(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create table public.imports (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity_type text not null check (entity_type in ('customer', 'contact', 'product')),
  file_attachment_id uuid,
  file_name text not null,
  sheet_name text,
  status text not null default 'uploaded'
    check (status in (
      'uploaded', 'mapped', 'validated', 'dry_run_complete', 'committing',
      'completed', 'failed', 'rolled_back', 'rollback_blocked'
    )),
  total_rows integer not null default 0 check (total_rows >= 0),
  valid_rows integer not null default 0 check (valid_rows >= 0),
  invalid_rows integer not null default 0 check (invalid_rows >= 0),
  duplicate_rows integer not null default 0 check (duplicate_rows >= 0),
  committed_rows integer not null default 0 check (committed_rows >= 0),
  dry_run_summary jsonb not null default '{}'::jsonb
    check (jsonb_typeof(dry_run_summary) = 'object'),
  rollback_reason text,
  started_by uuid not null references auth.users(id) on delete restrict,
  started_at timestamptz not null default statement_timestamp(),
  completed_at timestamptz,
  rolled_back_at timestamptz,
  rolled_back_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, file_attachment_id)
    references public.attachments(organization_id, id) on delete restrict
);

create index imports_status_idx
  on public.imports (organization_id, status, started_at desc);

create table public.import_mappings (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  import_id uuid not null,
  source_column text not null,
  target_field text not null,
  transformation jsonb not null default '{}'::jsonb
    check (jsonb_typeof(transformation) = 'object'),
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, import_id, source_column),
  foreign key (organization_id, import_id)
    references public.imports(organization_id, id) on delete restrict
);

create table public.import_rows (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  import_id uuid not null,
  row_number integer not null check (row_number > 0),
  raw_data jsonb not null check (jsonb_typeof(raw_data) = 'object'),
  normalized_data jsonb check (normalized_data is null or jsonb_typeof(normalized_data) = 'object'),
  status text not null default 'pending'
    check (status in ('pending', 'valid', 'invalid', 'duplicate', 'imported', 'skipped', 'rolled_back')),
  errors jsonb not null default '[]'::jsonb check (jsonb_typeof(errors) = 'array'),
  warnings jsonb not null default '[]'::jsonb check (jsonb_typeof(warnings) = 'array'),
  matched_entity_id uuid,
  imported_entity_id uuid,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, import_id, row_number),
  foreign key (organization_id, import_id)
    references public.imports(organization_id, id) on delete restrict
);

create index import_rows_status_idx
  on public.import_rows (organization_id, import_id, status, row_number);

create table public.import_record_links (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  import_id uuid not null,
  import_row_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  dependency_count integer not null default 0 check (dependency_count >= 0),
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, import_id, import_row_id, entity_id),
  foreign key (organization_id, import_id)
    references public.imports(organization_id, id) on delete restrict,
  foreign key (organization_id, import_row_id)
    references public.import_rows(organization_id, id) on delete restrict
);

create table public.duplicate_candidates (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity_type text not null default 'customer' check (entity_type in ('customer', 'contact')),
  source_entity_id uuid not null,
  candidate_entity_id uuid not null,
  confidence numeric(5,2) not null check (confidence between 0 and 100),
  matched_fields jsonb not null check (jsonb_typeof(matched_fields) = 'array'),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'dismissed', 'merged')),
  reviewed_by uuid references auth.users(id) on delete restrict,
  reviewed_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, entity_type, source_entity_id, candidate_entity_id),
  check (source_entity_id <> candidate_entity_id)
);

create index duplicate_candidates_review_idx
  on public.duplicate_candidates (organization_id, entity_type, status, confidence desc);

create table public.customer_merge_operations (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  survivor_customer_id uuid not null,
  merged_customer_id uuid not null,
  status text not null default 'planned'
    check (status in ('planned', 'completed', 'failed', 'reverted')),
  requested_by uuid not null references auth.users(id) on delete restrict,
  requested_at timestamptz not null default statement_timestamp(),
  completed_at timestamptz,
  reason text,
  summary jsonb not null default '{}'::jsonb check (jsonb_typeof(summary) = 'object'),
  unique (organization_id, id),
  check (survivor_customer_id <> merged_customer_id),
  foreign key (organization_id, survivor_customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, merged_customer_id)
    references public.customers(organization_id, id) on delete restrict
);

create table public.customer_merge_field_decisions (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  merge_operation_id uuid not null,
  field_name text not null,
  selected_source text not null check (selected_source in ('survivor', 'merged', 'custom')),
  selected_value jsonb,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, merge_operation_id, field_name),
  foreign key (organization_id, merge_operation_id)
    references public.customer_merge_operations(organization_id, id) on delete restrict
);

create table public.export_jobs (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity_type text not null,
  format text not null check (format in ('csv', 'xlsx', 'pdf')),
  filters jsonb not null default '{}'::jsonb check (jsonb_typeof(filters) = 'object'),
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'failed', 'expired')),
  output_attachment_id uuid,
  requested_by uuid not null references auth.users(id) on delete restrict,
  requested_at timestamptz not null default statement_timestamp(),
  completed_at timestamptz,
  expires_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, output_attachment_id)
    references public.attachments(organization_id, id) on delete restrict
);

create table public.email_messages (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  related_entity_type text,
  related_entity_id uuid,
  provider text,
  provider_message_id text,
  from_name text,
  to_addresses text[] not null,
  cc_addresses text[] not null default '{}'::text[],
  subject text not null,
  body_text text,
  body_html_sanitized text,
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'delivered', 'bounced', 'failed')),
  sent_by uuid references auth.users(id) on delete restrict,
  queued_at timestamptz not null default statement_timestamp(),
  sent_at timestamptz,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  unique (organization_id, id)
);

create table public.support_cases (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid not null,
  contact_id uuid,
  owner_membership_id uuid,
  team_id uuid,
  subject text not null,
  description text,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'waiting', 'resolved', 'closed')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  opened_at timestamptz not null default statement_timestamp(),
  resolved_at timestamptz,
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, contact_id)
    references public.contacts(organization_id, id) on delete restrict,
  foreign key (organization_id, owner_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create table public.marketing_touchpoints (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid not null,
  contact_id uuid,
  owner_membership_id uuid,
  team_id uuid,
  campaign_name text,
  channel text not null,
  status text,
  occurred_at timestamptz not null,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_by uuid references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, customer_id)
    references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, contact_id)
    references public.contacts(organization_id, id) on delete restrict,
  foreign key (organization_id, owner_membership_id)
    references public.memberships(organization_id, id) on delete restrict,
  foreign key (organization_id, team_id)
    references public.teams(organization_id, id) on delete restrict
);

create table public.ai_runs (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  feature_key text not null,
  provider_key text,
  model_key text,
  status text not null default 'started'
    check (status in ('started', 'completed', 'failed', 'cancelled')),
  input_token_count integer check (input_token_count is null or input_token_count >= 0),
  output_token_count integer check (output_token_count is null or output_token_count >= 0),
  redacted_request_summary jsonb not null default '{}'::jsonb
    check (jsonb_typeof(redacted_request_summary) = 'object'),
  redacted_response_summary jsonb not null default '{}'::jsonb
    check (jsonb_typeof(redacted_response_summary) = 'object'),
  started_at timestamptz not null default statement_timestamp(),
  completed_at timestamptz,
  error_code text,
  unique (organization_id, id)
);

create index ai_runs_usage_idx
  on public.ai_runs (organization_id, feature_key, started_at desc);

create table public.ai_run_sources (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  ai_run_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  unique (organization_id, ai_run_id, entity_type, entity_id),
  foreign key (organization_id, ai_run_id)
    references public.ai_runs(organization_id, id) on delete restrict
);

create table public.ai_action_confirmations (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  ai_run_id uuid not null,
  proposed_action text not null,
  proposed_payload jsonb not null check (jsonb_typeof(proposed_payload) = 'object'),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'rejected', 'expired')),
  decided_by uuid references auth.users(id) on delete restrict,
  decided_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  unique (organization_id, id),
  foreign key (organization_id, ai_run_id)
    references public.ai_runs(organization_id, id) on delete restrict
);

create table public.outbox_events (
  id uuid primary key default extensions.gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete restrict,
  event_type text not null,
  aggregate_type text not null,
  aggregate_id uuid,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  idempotency_key text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'published', 'failed', 'dead_letter')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default statement_timestamp(),
  published_at timestamptz,
  last_error text,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create index outbox_events_pending_idx
  on public.outbox_events (available_at, created_at)
  where status in ('pending', 'failed');

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'quotations',
    'approval_rules',
    'approval_requests',
    'orders',
    'deliveries',
    'payment_schedules',
    'receivables',
    'payments',
    'file_categories',
    'attachments',
    'notes',
    'discussion_threads',
    'comments',
    'custom_field_definitions',
    'custom_field_values',
    'saved_views',
    'imports',
    'import_rows',
    'duplicate_candidates',
    'support_cases',
    'marketing_touchpoints',
    'outbox_events'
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
