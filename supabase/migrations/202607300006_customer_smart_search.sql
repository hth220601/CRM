begin;

create or replace function app_private.normalize_search_text(p_value text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, extensions
as $$
  select regexp_replace(
    lower(extensions.unaccent(coalesce(p_value, ''))),
    '[^[:alnum:]@.+-]+',
    ' ',
    'g'
  );
$$;

alter table public.customers
  add column if not exists normalized_trade_name text generated always as (
    app_private.normalize_search_text(coalesce(trading_name, ''))
  ) stored,
  add column if not exists search_text text generated always as (
    btrim(app_private.normalize_search_text(
      coalesce(code, '') || ' ' ||
      coalesce(name, '') || ' ' ||
      coalesce(short_name, '') || ' ' ||
      coalesce(trading_name, '') || ' ' ||
      coalesce(tax_id, '') || ' ' ||
      coalesce(phone, '') || ' ' ||
      coalesce(email, '') || ' ' ||
      coalesce(website, '') || ' ' ||
      coalesce(province, '') || ' ' ||
      coalesce(district, '') || ' ' ||
      coalesce(ward, '')
    ))
  ) stored;

create index if not exists customers_search_text_trgm_idx
  on public.customers using gin (search_text extensions.gin_trgm_ops)
  where deleted_at is null;
create index if not exists customers_trade_name_trgm_idx
  on public.customers using gin (normalized_trade_name extensions.gin_trgm_ops)
  where deleted_at is null;

create or replace function public.search_customers(
  p_organization_id uuid,
  p_query text default '',
  p_limit integer default 20
)
returns table (
  id uuid,
  code text,
  name text,
  short_name text,
  tax_id text,
  phone text,
  email text,
  province text,
  status text,
  owner_name text,
  tags text[],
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
      regexp_replace(coalesce(p_query, ''), '[^0-9]+', '', 'g') as digits,
      greatest(1, least(coalesce(p_limit, 20), 20)) as row_limit
  )
  select
    customer.id,
    customer.code,
    customer.name,
    customer.short_name,
    customer.tax_id,
    customer.phone,
    customer.email,
    customer.province,
    customer.status,
    profile.display_name as owner_name,
    customer.tags_cache as tags,
    (
      case
        when lower(customer.code) = lower(p_query) then 1000
        when customer.normalized_tax_code = input.digits and input.digits <> '' then 950
        when customer.normalized_phone = input.digits and input.digits <> '' then 900
        when customer.normalized_email = lower(btrim(p_query)) then 850
        when app_private.normalize_search_text(customer.name) = input.query then 800
        when app_private.normalize_search_text(customer.name) like input.query || '%' then 700
        when app_private.normalize_search_text(customer.short_name) like input.query || '%' then 650
        when customer.normalized_trade_name like input.query || '%' then 625
        when customer.search_text like '%' || input.query || '%' then 500
        else greatest(
          extensions.similarity(
            app_private.normalize_search_text(customer.name),
            input.query
          ) * 400,
          extensions.word_similarity(input.query, customer.search_text) * 350
        )
      end
      + case when customer.owner_membership_id =
          app_private.current_membership_id(p_organization_id, auth.uid())
        then 10 else 0 end
    )::real as relevance
  from public.customers customer
  cross join input
  left join public.memberships owner
    on owner.organization_id = customer.organization_id
   and owner.id = customer.owner_membership_id
  left join public.profiles profile on profile.id = owner.user_id
  where customer.organization_id = p_organization_id
    and customer.deleted_at is null
    and public.can_read_customer(customer.organization_id, customer.id)
    and (
      input.query = ''
      or customer.search_text like '%' || input.query || '%'
      or extensions.similarity(
        app_private.normalize_search_text(customer.name),
        input.query
      ) >= 0.22
      or extensions.word_similarity(input.query, customer.search_text) >= 0.35
      or (input.digits <> '' and (
        customer.normalized_tax_code = input.digits
        or customer.normalized_phone = input.digits
      ))
    )
  order by
    case when input.query = '' then 0 else 1 end desc,
    relevance desc,
    customer.last_interaction_at desc nulls last,
    customer.updated_at desc
  limit (select row_limit from input);
$$;

revoke all on function public.search_customers(uuid, text, integer)
  from public, anon;
grant execute on function public.search_customers(uuid, text, integer)
  to authenticated;

commit;
