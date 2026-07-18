-- Small, deterministic local demo dataset.
-- All people, organizations, email addresses and commercial events are fictional.
-- The two Auth users receive random, non-recoverable passwords on every reset.
-- Set usable local passwords through the Supabase Admin API when interactive login
-- is needed; no demo credential is committed to the repository.

begin;
select set_config('app.audit_disabled', 'on', true);

create or replace function pg_temp.demo_uuid(p_label text)
returns uuid
language sql
immutable
as $$
  select (
    substr(md5('biocrm-base-seed:' || p_label), 1, 8) || '-' ||
    substr(md5('biocrm-base-seed:' || p_label), 9, 4) || '-4' ||
    substr(md5('biocrm-base-seed:' || p_label), 14, 3) || '-8' ||
    substr(md5('biocrm-base-seed:' || p_label), 18, 3) || '-' ||
    substr(md5('biocrm-base-seed:' || p_label), 21, 12)
  )::uuid;
$$;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select
  '00000000-0000-0000-0000-000000000000'::uuid,
  pg_temp.demo_uuid('user:' || g),
  'authenticated',
  'authenticated',
  case g
    when 1 then 'owner.biosciences@example.invalid'
    else 'owner.nova@example.invalid'
  end,
  extensions.crypt(
    encode(extensions.gen_random_bytes(32), 'hex'),
    extensions.gen_salt('bf')
  ),
  statement_timestamp(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object(
    'full_name',
    case g when 1 then 'Biosciences Demo Owner' else 'Nova Demo Owner' end
  ),
  statement_timestamp(),
  statement_timestamp(),
  '', '', '', ''
from generate_series(1, 2) g
on conflict (id) do nothing;

insert into auth.identities (
  id, provider_id, user_id, identity_data, provider,
  last_sign_in_at, created_at, updated_at
)
select
  pg_temp.demo_uuid('identity:' || g),
  case g
    when 1 then 'owner.biosciences@example.invalid'
    else 'owner.nova@example.invalid'
  end,
  pg_temp.demo_uuid('user:' || g),
  jsonb_build_object(
    'sub', pg_temp.demo_uuid('user:' || g)::text,
    'email',
    case g
      when 1 then 'owner.biosciences@example.invalid'
      else 'owner.nova@example.invalid'
    end
  ),
  'email',
  statement_timestamp(),
  statement_timestamp(),
  statement_timestamp()
from generate_series(1, 2) g
on conflict (provider_id, provider) do nothing;

insert into public.organizations (
  id, slug, name, legal_name, industry, status, created_by
)
values
  (
    pg_temp.demo_uuid('org:1'),
    'biosciences-demo',
    'Biosciences Demo',
    'Công ty Biosciences Demo',
    'Biotechnology',
    'active',
    pg_temp.demo_uuid('user:1')
  ),
  (
    pg_temp.demo_uuid('org:2'),
    'nova-distribution-demo',
    'Nova Distribution Demo',
    'Nova Distribution Demo Company',
    'Distribution',
    'active',
    pg_temp.demo_uuid('user:2')
  )
on conflict (id) do nothing;

insert into public.organization_settings (
  organization_id, workspace_name, legal_name, currency_code, timezone,
  default_vat_rate, created_by
)
select
  o.id, o.name, o.legal_name, 'VND', 'Asia/Ho_Chi_Minh', 10, o.created_by
from public.organizations o
where o.id in (pg_temp.demo_uuid('org:1'), pg_temp.demo_uuid('org:2'))
on conflict (organization_id) do nothing;

insert into public.roles (
  id, organization_id, key, name, is_system, created_by
)
select
  pg_temp.demo_uuid('role:' || g || ':owner'),
  pg_temp.demo_uuid('org:' || g),
  'owner',
  'Organization Owner',
  true,
  pg_temp.demo_uuid('user:' || g)
from generate_series(1, 2) g
on conflict (organization_id, key) do nothing;

insert into public.role_permissions (
  id, organization_id, role_id, permission_id, created_by
)
select
  pg_temp.demo_uuid('role-permission:' || g || ':' || p.key),
  pg_temp.demo_uuid('org:' || g),
  pg_temp.demo_uuid('role:' || g || ':owner'),
  p.id,
  pg_temp.demo_uuid('user:' || g)
from generate_series(1, 2) g
cross join public.permissions p
on conflict (organization_id, role_id, permission_id) do nothing;

insert into public.memberships (
  id, organization_id, user_id, role_id, data_scope, status,
  joined_at, created_by
)
select
  pg_temp.demo_uuid('membership:' || g),
  pg_temp.demo_uuid('org:' || g),
  pg_temp.demo_uuid('user:' || g),
  pg_temp.demo_uuid('role:' || g || ':owner'),
  'all',
  'active',
  statement_timestamp(),
  pg_temp.demo_uuid('user:' || g)
from generate_series(1, 2) g
on conflict (organization_id, user_id) do nothing;

insert into public.departments (
  id, organization_id, code, name, manager_user_id, created_by
)
select
  pg_temp.demo_uuid('department:' || g),
  pg_temp.demo_uuid('org:' || g),
  'SALES',
  'Kinh doanh',
  pg_temp.demo_uuid('user:' || g),
  pg_temp.demo_uuid('user:' || g)
from generate_series(1, 2) g
on conflict (organization_id, code) do nothing;

insert into public.teams (
  id, organization_id, department_id, code, name, manager_user_id, created_by
)
select
  pg_temp.demo_uuid('team:' || g),
  pg_temp.demo_uuid('org:' || g),
  pg_temp.demo_uuid('department:' || g),
  'SALES-01',
  'Sales Team 01',
  pg_temp.demo_uuid('user:' || g),
  pg_temp.demo_uuid('user:' || g)
from generate_series(1, 2) g
on conflict (organization_id, code) do nothing;

insert into public.team_members (
  id, organization_id, team_id, membership_id, is_manager, created_by
)
select
  pg_temp.demo_uuid('team-member:' || g),
  pg_temp.demo_uuid('org:' || g),
  pg_temp.demo_uuid('team:' || g),
  pg_temp.demo_uuid('membership:' || g),
  true,
  pg_temp.demo_uuid('user:' || g)
from generate_series(1, 2) g
on conflict (organization_id, team_id, membership_id) do nothing;

insert into public.customer_types (
  id, organization_id, key, name, sort_order, created_by
)
select
  pg_temp.demo_uuid('customer-type:' || org_no || ':' || t.key),
  pg_temp.demo_uuid('org:' || org_no),
  t.key,
  t.name,
  t.sort_order,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join (
  values
    ('hospital', 'Bệnh viện', 10),
    ('pharma_factory', 'Nhà máy dược', 20),
    ('testing_center', 'Trung tâm kiểm nghiệm', 30),
    ('molecular_biology', 'Công ty sinh học phân tử', 40),
    ('research_institute', 'Viện nghiên cứu', 50),
    ('university', 'Trường đại học', 60),
    ('food_lab', 'Phòng lab thực phẩm', 70)
) t(key, name, sort_order)
on conflict (organization_id, key) do nothing;

insert into public.customer_sources (
  id, organization_id, key, name, sort_order, created_by
)
select
  pg_temp.demo_uuid('customer-source:' || org_no || ':' || s.key),
  pg_temp.demo_uuid('org:' || org_no),
  s.key,
  s.name,
  s.sort_order,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join (
  values ('referral', 'Giới thiệu', 10), ('website', 'Website', 20),
         ('event', 'Hội thảo', 30), ('outbound', 'Outbound', 40)
) s(key, name, sort_order)
on conflict (organization_id, key) do nothing;

insert into public.pipelines (
  id, organization_id, key, name, is_default, created_by
)
select
  pg_temp.demo_uuid('pipeline:' || g),
  pg_temp.demo_uuid('org:' || g),
  'default',
  'Quy trình bán hàng',
  true,
  pg_temp.demo_uuid('user:' || g)
from generate_series(1, 2) g
on conflict (organization_id, key) do nothing;

insert into public.pipeline_stages (
  id, organization_id, pipeline_id, key, name, probability,
  stage_type, sort_order, created_by
)
select
  pg_temp.demo_uuid('stage:' || org_no || ':' || s.key),
  pg_temp.demo_uuid('org:' || org_no),
  pg_temp.demo_uuid('pipeline:' || org_no),
  s.key,
  s.name,
  s.probability,
  s.stage_type,
  s.sort_order,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join (
  values
    ('lead', 'Lead', 10::numeric, 'open', 10),
    ('qualified', 'Đã xác minh', 20::numeric, 'open', 20),
    ('needs', 'Đã tìm hiểu nhu cầu', 35::numeric, 'open', 30),
    ('solution', 'Đề xuất giải pháp', 50::numeric, 'open', 40),
    ('quoted', 'Đã gửi báo giá', 65::numeric, 'open', 50),
    ('negotiation', 'Đàm phán', 75::numeric, 'open', 60),
    ('decision', 'Chờ quyết định', 85::numeric, 'open', 70),
    ('won', 'Won', 100::numeric, 'won', 80),
    ('lost', 'Lost', 0::numeric, 'lost', 90)
) s(key, name, probability, stage_type, sort_order)
on conflict (organization_id, pipeline_id, key) do nothing;

insert into public.activity_types (
  id, organization_id, key, name, sort_order, created_by
)
select
  pg_temp.demo_uuid('activity-type:' || org_no || ':' || a.key),
  pg_temp.demo_uuid('org:' || org_no),
  a.key,
  a.name,
  a.sort_order,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join (
  values ('task', 'Nhiệm vụ', 10), ('call', 'Cuộc gọi', 20),
         ('meeting', 'Cuộc họp', 30), ('email_follow_up', 'Email follow-up', 40)
) a(key, name, sort_order)
on conflict (organization_id, key) do nothing;

insert into public.units_of_measure (id, organization_id, code, name)
select
  pg_temp.demo_uuid('uom:' || org_no || ':' || u.code),
  pg_temp.demo_uuid('org:' || org_no),
  u.code,
  u.name
from generate_series(1, 2) org_no
cross join (
  values ('EA', 'Cái'), ('BOX', 'Hộp'), ('KIT', 'Bộ'), ('PACK', 'Gói'), ('BTL', 'Chai')
) u(code, name)
on conflict (organization_id, code) do nothing;

insert into public.number_sequences (
  id, organization_id, entity_type, prefix, date_pattern, created_by
)
select
  pg_temp.demo_uuid('sequence:' || org_no || ':' || s.entity_type),
  pg_temp.demo_uuid('org:' || org_no),
  s.entity_type,
  s.prefix,
  'YYYY',
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join (
  values ('customer', 'CUS'), ('opportunity', 'OPP'),
         ('quotation', 'QUO'), ('order', 'ORD')
) s(entity_type, prefix)
on conflict (organization_id, entity_type) do nothing;

insert into public.brands (
  id, organization_id, code, name, country_code, created_by
)
select
  pg_temp.demo_uuid('brand:' || org_no || ':' || brand_no),
  pg_temp.demo_uuid('org:' || org_no),
  'BR' || lpad(brand_no::text, 2, '0'),
  'Fictional Bioscience Brand ' || brand_no,
  case brand_no % 4 when 0 then 'VN' when 1 then 'US' when 2 then 'DE' else 'JP' end,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join generate_series(1, 5) brand_no
on conflict (organization_id, code) do nothing;

insert into public.product_categories (
  id, organization_id, code, name, sort_order, created_by
)
select
  pg_temp.demo_uuid('category:' || org_no || ':' || c.code),
  pg_temp.demo_uuid('org:' || org_no),
  c.code,
  c.name,
  c.sort_order,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join (
  values
    ('STER', 'Sterilization Monitoring', 10),
    ('MICRO', 'Microbiology', 20),
    ('MOLBIO', 'Molecular Biology', 30),
    ('CELL', 'Cell Culture', 40),
    ('CONS', 'Laboratory Consumables', 50)
) c(code, name, sort_order)
on conflict (organization_id, code) do nothing;

insert into public.products (
  id, organization_id, sku, name, brand_id, category_id,
  unit_of_measure_id, packaging, lead_time_days, sale_price,
  currency_code, vat_rate, created_by
)
select
  pg_temp.demo_uuid('product:' || org_no || ':' || product_no),
  pg_temp.demo_uuid('org:' || org_no),
  'SKU-' || org_no || '-' || lpad(product_no::text, 4, '0'),
  'Fictional Laboratory Product ' || product_no,
  pg_temp.demo_uuid('brand:' || org_no || ':' || (((product_no - 1) % 5) + 1)),
  pg_temp.demo_uuid(
    'category:' || org_no || ':' ||
    (array['STER', 'MICRO', 'MOLBIO', 'CELL', 'CONS'])[((product_no - 1) % 5) + 1]
  ),
  pg_temp.demo_uuid(
    'uom:' || org_no || ':' ||
    (array['EA', 'BOX', 'KIT', 'PACK', 'BTL'])[((product_no - 1) % 5) + 1]
  ),
  'Hộp ' || (((product_no - 1) % 10) + 1),
  ((product_no - 1) % 30) + 1,
  (250000 + product_no * 175000)::numeric(20,4),
  'VND',
  10,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join generate_series(1, 15) product_no
on conflict (id) do nothing;

insert into public.customers (
  id, organization_id, code, customer_type_id, source_id,
  owner_membership_id, team_id, name, short_name, tax_id, phone, email,
  industry, status, estimated_revenue, country_code, province,
  last_interaction_at, last_purchase_at, total_revenue, total_receivable,
  created_by
)
select
  pg_temp.demo_uuid('customer:' || org_no || ':' || customer_no),
  pg_temp.demo_uuid('org:' || org_no),
  'CUS-' || org_no || '-' || lpad(customer_no::text, 4, '0'),
  pg_temp.demo_uuid(
    'customer-type:' || org_no || ':' ||
    (array[
      'hospital', 'pharma_factory', 'testing_center', 'molecular_biology',
      'research_institute', 'university', 'food_lab'
    ])[((customer_no - 1) % 7) + 1]
  ),
  pg_temp.demo_uuid(
    'customer-source:' || org_no || ':' ||
    (array['referral', 'website', 'event', 'outbound'])[((customer_no - 1) % 4) + 1]
  ),
  pg_temp.demo_uuid('membership:' || org_no),
  pg_temp.demo_uuid('team:' || org_no),
  (array[
    'Bệnh viện', 'Nhà máy Dược', 'Trung tâm Kiểm nghiệm',
    'Viện Nghiên cứu', 'Trường Đại học', 'Phòng thí nghiệm'
  ])[((customer_no - 1) % 6) + 1] || ' Demo ' || org_no || '-' || customer_no,
  'Demo ' || org_no || '-' || customer_no,
  'TAX' || org_no || lpad(customer_no::text, 8, '0'),
  '090' || org_no || lpad(customer_no::text, 6, '0'),
  'customer.' || org_no || '.' || customer_no || '@example.invalid',
  (array['Healthcare', 'Pharmaceutical', 'Research', 'Education', 'Food'])[((customer_no - 1) % 5) + 1],
  case when customer_no % 8 = 0 then 'inactive' else 'active' end,
  (100000000 + customer_no * 7500000)::numeric(20,4),
  'VN',
  (array['Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'Cần Thơ'])[((customer_no - 1) % 4) + 1],
  statement_timestamp() - ((customer_no * 3) || ' days')::interval,
  case when customer_no % 5 = 0 then null else statement_timestamp() - ((customer_no * 9) || ' days')::interval end,
  case when customer_no % 5 = 0 then 0 else customer_no * 25000000 end,
  case when customer_no % 4 = 0 then customer_no * 3500000 else 0 end,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join generate_series(1, 24) customer_no
on conflict (id) do nothing;

insert into public.contacts (
  id, organization_id, customer_id, owner_membership_id, team_id,
  full_name, job_title, phone, email, is_decision_maker,
  is_influencer, is_primary, created_by
)
select
  pg_temp.demo_uuid('contact:' || org_no || ':' || contact_no),
  pg_temp.demo_uuid('org:' || org_no),
  pg_temp.demo_uuid('customer:' || org_no || ':' || (((contact_no - 1) % 24) + 1)),
  pg_temp.demo_uuid('membership:' || org_no),
  pg_temp.demo_uuid('team:' || org_no),
  'Nguyễn Demo ' || org_no || '-' || contact_no,
  (array['Giám đốc', 'Trưởng phòng Lab', 'Mua hàng', 'QA Manager'])[((contact_no - 1) % 4) + 1],
  '091' || org_no || lpad(contact_no::text, 6, '0'),
  'contact.' || org_no || '.' || contact_no || '@example.invalid',
  contact_no % 4 = 0,
  contact_no % 3 = 0,
  contact_no <= 24,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join generate_series(1, 48) contact_no
on conflict (id) do nothing;

insert into public.opportunities (
  id, organization_id, code, name, customer_id, primary_contact_id,
  pipeline_id, stage_id, owner_membership_id, team_id, expected_value,
  currency_code, probability, expected_close_date, source, next_action,
  last_activity_at, created_by
)
select
  pg_temp.demo_uuid('opportunity:' || org_no || ':' || opportunity_no),
  pg_temp.demo_uuid('org:' || org_no),
  'OPP-' || org_no || '-' || lpad(opportunity_no::text, 4, '0'),
  'Cơ hội Biosciences ' || org_no || '-' || opportunity_no,
  pg_temp.demo_uuid('customer:' || org_no || ':' || (((opportunity_no - 1) % 24) + 1)),
  pg_temp.demo_uuid('contact:' || org_no || ':' || (((opportunity_no - 1) % 48) + 1)),
  pg_temp.demo_uuid('pipeline:' || org_no),
  pg_temp.demo_uuid(
    'stage:' || org_no || ':' ||
    (array['lead', 'qualified', 'needs', 'solution', 'quoted', 'negotiation', 'decision', 'won', 'lost'])[((opportunity_no - 1) % 9) + 1]
  ),
  pg_temp.demo_uuid('membership:' || org_no),
  pg_temp.demo_uuid('team:' || org_no),
  (50000000 + opportunity_no * 17000000)::numeric(20,4),
  'VND',
  (array[10, 20, 35, 50, 65, 75, 85, 100, 0])[((opportunity_no - 1) % 9) + 1],
  current_date + opportunity_no * 5,
  (array['referral', 'website', 'event', 'outbound'])[((opportunity_no - 1) % 4) + 1],
  'Xác nhận yêu cầu kỹ thuật',
  statement_timestamp() - ((opportunity_no * 2) || ' days')::interval,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join generate_series(1, 18) opportunity_no
on conflict (id) do nothing;

insert into public.activities (
  id, organization_id, activity_type_id, owner_membership_id, team_id,
  customer_id, contact_id, opportunity_id, title, status, priority,
  starts_at, due_at, created_by
)
select
  pg_temp.demo_uuid('activity:' || org_no || ':' || activity_no),
  pg_temp.demo_uuid('org:' || org_no),
  pg_temp.demo_uuid(
    'activity-type:' || org_no || ':' ||
    (array['task', 'call', 'meeting', 'email_follow_up'])[((activity_no - 1) % 4) + 1]
  ),
  pg_temp.demo_uuid('membership:' || org_no),
  pg_temp.demo_uuid('team:' || org_no),
  pg_temp.demo_uuid('customer:' || org_no || ':' || (((activity_no - 1) % 24) + 1)),
  pg_temp.demo_uuid('contact:' || org_no || ':' || (((activity_no - 1) % 48) + 1)),
  pg_temp.demo_uuid('opportunity:' || org_no || ':' || (((activity_no - 1) % 18) + 1)),
  'Hoạt động chăm sóc Demo ' || activity_no,
  case when activity_no % 4 = 0 then 'completed' else 'open' end,
  case when activity_no % 7 = 0 then 'high' else 'normal' end,
  statement_timestamp() + ((activity_no - 10) || ' days')::interval,
  statement_timestamp() + ((activity_no - 9) || ' days')::interval,
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
cross join generate_series(1, 30) activity_no
on conflict (id) do nothing;

insert into public.feature_flags (
  id, organization_id, key, enabled, created_by, updated_by
)
select
  pg_temp.demo_uuid('feature:' || org_no || ':ai'),
  pg_temp.demo_uuid('org:' || org_no),
  'ai',
  false,
  pg_temp.demo_uuid('user:' || org_no),
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
on conflict (organization_id, key) do update
set enabled = excluded.enabled,
    updated_by = excluded.updated_by,
    updated_at = statement_timestamp();

insert into public.subscriptions (
  id, organization_id, plan_id, provider, status, current_period_start,
  current_period_end, created_by
)
select
  pg_temp.demo_uuid('subscription:' || org_no),
  pg_temp.demo_uuid('org:' || org_no),
  p.id,
  'internal',
  'active',
  statement_timestamp(),
  statement_timestamp() + interval '1 year',
  pg_temp.demo_uuid('user:' || org_no)
from generate_series(1, 2) org_no
join public.plans p on p.key = 'professional'
on conflict (id) do nothing;

analyze public.customers;
analyze public.contacts;
analyze public.products;
analyze public.opportunities;
analyze public.activities;

commit;
