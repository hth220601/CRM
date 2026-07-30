begin;

insert into public.permissions (key, name, description)
values
  (
    'global_search.use',
    'Dùng tìm kiếm toàn hệ thống',
    'Tìm các entity CRM trong phạm vi dữ liệu được phép'
  ),
  (
    'customer_financial_summary.view',
    'Xem tài chính tóm tắt khách hàng',
    'Xem doanh thu và công nợ trong Customer Mini Card'
  )
on conflict (key) do update
set name = excluded.name,
    description = excluded.description;

insert into public.role_permissions (
  organization_id,
  role_id,
  permission_id,
  created_by
)
select role.organization_id, role.id, permission.id, role.created_by
from public.roles role
join public.permissions permission
  on permission.key in (
    'global_search.use',
    'customer_financial_summary.view'
  )
where role.deleted_at is null
  and role.key in ('owner', 'admin')
on conflict (organization_id, role_id, permission_id) do nothing;

create or replace function public.global_search_v2(
  p_organization_id uuid,
  p_query text,
  p_limit integer default 20
)
returns table (
  entity_type text,
  entity_id uuid,
  title text,
  subtitle text,
  relevance real
)
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $$
  with input as (
    select
      btrim(app_private.normalize_search_text(p_query)) as query,
      greatest(1, least(coalesce(p_limit, 20), 50)) as row_limit
  ),
  customer_results as (
    select
      'customer'::text as entity_type,
      customer.id as entity_id,
      customer.name as title,
      concat_ws(' · ', customer.code, customer.tax_id, customer.phone, customer.email) as subtitle,
      (
        case
          when lower(customer.code) = lower(btrim(p_query)) then 10
          when customer.normalized_tax_code =
            regexp_replace(p_query, '[^0-9]+', '', 'g') then 9.5
          when app_private.normalize_search_text(customer.name) = input.query then 9
          when app_private.normalize_search_text(customer.name) like input.query || '%' then 8
          when customer.search_text like '%' || input.query || '%' then 6
          else greatest(
            extensions.similarity(
              app_private.normalize_search_text(customer.name),
              input.query
            ) * 5,
            extensions.word_similarity(input.query, customer.search_text) * 4
          )
        end
      )::real as relevance
    from public.customers customer
    cross join input
    where customer.organization_id = p_organization_id
      and customer.deleted_at is null
      and public.can_read_customer(customer.organization_id, customer.id)
      and (
        customer.search_text like '%' || input.query || '%'
        or extensions.similarity(
          app_private.normalize_search_text(customer.name),
          input.query
        ) >= 0.22
        or extensions.word_similarity(input.query, customer.search_text) >= 0.35
      )
  ),
  other_results as (
    select search_result.*
    from public.global_search(
      p_organization_id,
      p_query,
      least(coalesce(p_limit, 20), 50)
    ) search_result
    where search_result.entity_type <> 'customer'
  ),
  combined as (
    select * from customer_results
    union all
    select * from other_results
  )
  select combined.*
  from combined
  cross join input
  where public.has_permission(p_organization_id, 'global_search.use')
    and length(input.query) >= 2
  order by combined.relevance desc, combined.title
  limit (select row_limit from input);
$$;

revoke all on function public.global_search_v2(uuid, text, integer)
  from public, anon;
grant execute on function public.global_search_v2(uuid, text, integer)
  to authenticated;

commit;
