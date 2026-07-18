# Mô hình multi-tenancy

BioCRM dùng shared PostgreSQL schema với row-level tenant isolation. Một
organization là một workspace; một user có thể có membership ở nhiều
organization với role, data scope và team khác nhau.

## Tenant context

URL, cookie chọn workspace hoặc `organization_id` trong form không phải nguồn
cấp quyền. Ứng dụng gọi:

```sql
get_my_membership_context(p_organization_id uuid default null)
```

Kết quả gồm profile an toàn cho shell, organization/settings, membership,
role, data scope, team IDs và permission keys. Mỗi query tiếp theo vẫn chịu RLS.

Tenant đang chọn được giữ như preference trải nghiệm; resolver chỉ chấp nhận ID
nằm trong danh sách membership active của JWT user. Cache context nếu bổ sung
phải key theo user + organization và invalidated khi membership/role/team/quyền
thay đổi.

## Onboarding atomic

```sql
create_organization_with_owner(
  p_name text,
  p_slug text,
  p_industry text,
  p_currency char(3),
  p_timezone text,
  p_default_tax_rate numeric
)
```

RPC tạo trong một transaction:

- organization + settings;
- bảy role hệ thống và permission baseline;
- owner membership active;
- pipeline/stage, customer type, activity type, unit mặc định;
- number sequence customer/opportunity/quotation/order;
- subscription free-trial nội bộ.

Không có policy cho authenticated insert trực tiếp organization. Điều này tránh
khoảng trống organization tồn tại mà chưa có owner.

## Khóa tenant và quan hệ

Mọi parent tenant có `UNIQUE (organization_id, id)`. Child dùng khóa ngoại:

```sql
foreign key (organization_id, customer_id)
  references customers (organization_id, id)
  on delete restrict
```

Ngay cả service lỗi logic cũng không thể commit relation customer tenant B vào
order tenant A. Unique nghiệp vụ gồm `organization_id`: role key, customer code,
SKU, pipeline key, quote/order number, custom field key.

## Ownership và scope

Assignable row lưu `owner_membership_id` và tùy chọn `team_id`.

- `own`: membership hiện tại là owner.
- `team`: owner hoặc row thuộc team mà membership tham gia explicit.
- `all` ở database, ánh xạ thành `organization` trong TypeScript: toàn tenant.

Department tree chỉ để tổ chức/report; không tự mở quyền. Support access chỉ
read và không được dùng trong `can_write_*`.

## Dữ liệu global

Chỉ các khái niệm sau là global:

- Supabase Auth users;
- profiles trình bày xuyên workspace;
- permission definitions;
- SaaS plans và plan entitlements.

Role, membership, team, config, flag, limit, counter và toàn bộ business record
là tenant-owned.

## Subscription và entitlement

Plan: Free trial, Starter, Professional, Enterprise. Onboarding tạo
`subscriptions.provider = internal`. `plan_entitlements` là baseline;
`usage_limits`, `usage_counters`, `feature_flags` là trạng thái tenant.

AI dùng:

```sql
is_feature_enabled(p_organization_id uuid, p_feature_key text)
```

RPC chỉ trả boolean và không lộ chi tiết billing. Feature flag không thể nâng
tenant vượt plan. Stripe adapter có thể đồng bộ plan/status qua webhook đã xác
minh, nhưng entitlement vẫn được tính từ database. Xem
[BILLING_AND_AI.md](../integrations/BILLING_AND_AI.md).

## Platform và support

Platform Admin có thể:

- list metadata/status/plan/user count/usage aggregate;
- đổi tenant sang `active`, `suspended`, `closed` qua RPC có lý do/audit.

Platform role không bypass business RLS. Support read cần
`support_access_grants` do tenant duyệt, read-only, còn hạn, chưa revoke và tối
đa 30 ngày. PostgreSQL row trigger không audit arbitrary `SELECT`; endpoint
support phải ghi explicit event/correlation trước khi đọc.

Suspension chặn normal business access qua helper membership nhưng không xóa dữ
liệu. Closed tenant không mở lại qua RPC hiện tại.

## Storage

Path private canonical:

```text
{organization_uuid}/{entity_type}/{entity_uuid}/{opaque_file_uuid-or-name}
```

Object path không chứa tên tenant/user do client tự chọn. Original filename nằm
trong metadata. Storage policy kiểm tra bucket, UUID tenant đầu path, uploader,
attachment pending và `files.write`; download còn kiểm tra link entity.

Branding public cũng dùng prefix organization UUID và chỉ policy tenant được
ghi.

## Search, report, export

Các aggregate không được dùng view `security_invoker=false` để né RLS. RPC
report/search `SECURITY DEFINER` phải tự:

1. kiểm tra active membership + permission;
2. resolve scope own/team/all;
3. validate owner/team filter cùng tenant;
4. giới hạn khoảng ngày/số row;
5. audit export nhạy cảm.

`get_sales_dashboard` và `get_sales_report` không được trả dữ liệu rộng hơn
caller khi user gửi filter tùy ý.

## Background job

Ngoài notification cron/email queue hiện có, các background job/outbox khác khi
triển khai phải tuân thủ:

- payload luôn có organization ID và idempotency key;
- worker tải job bằng service role nhưng validate tenant/entity trước mutation;
- mỗi event có retry count/DLQ;
- cache/lock/metric mang tenant dimension;
- cron notification không gửi lặp và tôn trọng preference;
- không dùng một lỗi tenant để dừng batch tenant khác.

## Kiểm thử bắt buộc

`tests/integration/rls-isolation.test.ts` tạo hai tenant/user trên project
disposable, kiểm tra select/insert/update/delete/RPC cross-tenant rồi dọn fixture.
Suite skip nếu thiếu URL/anon/service role.

Khi thêm table/RPC:

- user A đọc/ghi được row A theo permission/scope;
- user A không thấy/không sửa row B dù biết UUID;
- relation A → parent B bị foreign key/guard chặn;
- service role kiểm tra row B không đổi;
- support access không cho write;
- suspended membership/tenant mất quyền;
- export/aggregate không rò theo filter.

Không chạy fixture phá hủy trên production.
