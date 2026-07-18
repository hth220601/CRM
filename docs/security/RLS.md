# Row Level Security và guard database

RLS là lớp authorization cuối cùng. Kiểm tra menu, Server Component và Server
Action giúp UX tốt hơn nhưng không thay thế policy.

## Nguyên tắc policy

- Bảng public chứa dữ liệu tenant bật RLS.
- Không có `USING (true)`/`WITH CHECK (true)` cho business data authenticated.
- Policy luôn dùng `organization_id` và helper kiểm tra JWT membership.
- Read support tách khỏi write; support grant không cho mutation.
- Child kế thừa access từ parent entity.
- Direct write bị bỏ ở nơi lifecycle cần RPC transactional.

Helper chính:

```sql
is_active_member(uuid)
has_permission(uuid, text)
can_read_scoped_record(uuid, text, uuid, uuid)
can_write_scoped_record(uuid, text, uuid, uuid)
can_read_customer(uuid, uuid, text)
can_read_entity(uuid, text, uuid)
```

Các hàm `SECURITY DEFINER` đặt `search_path = pg_catalog, public` và dùng tên
schema đầy đủ để giảm search-path injection.

## Scope

`can_read_scoped_record`:

1. support grant active có thể read;
2. normal user phải có permission;
3. `all` cho toàn tenant;
4. `team` cho owner hoặc team membership explicit;
5. `own` chỉ owner membership.

`can_write_scoped_record` không có nhánh support. Organization status phải thuộc
`trial`, `active`, `past_due`; membership phải `active`.

## Nhóm policy

### Identity/config

- Organization/settings: member được đọc metadata cần thiết; update chỉ qua RPC
  allowlist.
- Membership/role/team: read/manage theo permission; role permission replacement
  qua RPC.
- Quy tắc và các bước duyệt báo giá chỉ mutation qua RPC tenant-bound; direct
  write bị revoke. Quy tắc có yêu cầu đang chờ được khóa, và submit/config dùng
  chung organization row lock để nhất quán khi chạy đồng thời.
- Invitation: admin quản lý; invitee không search theo email; accept bằng token
  hash.
- Billing/usage/flags: `billing.read/manage`.
- Billing webhook envelope: không có authenticated policy; table và claim/
  complete RPC chỉ service role.
- Audit: `audit.read`; client không insert/update/delete trực tiếp.

### Business entity

- Customer, contact, opportunity, activity, quotation, order: permission + data
  scope.
- Product catalog: `products.read/write/delete`; cost riêng
  `products.cost_read`.
- Payment/receivable/allocation: `payments.read/write`.
- Delivery: `deliveries.read/write`, kế thừa order.
- Sales target: read report theo scope, write cần `targets.write`.

### Child và polymorphic

- Address/tag/history kế thừa customer/contact.
- Opportunity product/history kế thừa opportunity.
- Activity assignee/watcher/checklist/reminder kế thừa activity.
- Quote version/item/approval/send history kế thừa quotation.
- Order item/delivery/schedule kế thừa order.
- Note/discussion/custom field/file link gọi resolver entity permission-aware.
- Saved view chỉ owner đọc/sửa, hoặc người được share đọc; share cần
  `reports.share`.

## Storage

### `crm-private`

Read object cần attachment available và quyền ít nhất một entity link, hoặc
uploader của pending object. Insert cần:

- bucket đúng;
- path bắt đầu UUID tenant;
- attachment metadata pending cùng path/uploader;
- `files.write`;
- path depth/extension hợp lệ.

Authenticated không được insert/update/delete trực tiếp metadata attachment
hoặc link. Server đã xác thực user gọi RPC chỉ dành cho service role để đặt chỗ
theo advisory lock + quota, cấp signed upload, tải lại object để kiểm tra magic
bytes/dung lượng/SHA-256 rồi mới finalize. Hủy phiên xóa object trước khi
soft-delete metadata. Download tạo signed URL 60 giây sau khi kiểm tra lại
access.

### `tenant-branding`

Public read; insert/update/delete chỉ thành viên cùng tenant có
`organization.manage`, path tenant đúng và object ảnh tối đa 2 MiB. Không dùng
cho business attachment.

## Guard mutation

- `prevent_tenant_change`: không đổi `organization_id` sau insert.
- `guard_soft_delete`: yêu cầu permission delete.
- Quote version/item/cost finalized bất biến.
- Quote status/lifecycle chỉ đổi khi session flag nội bộ do RPC đặt.
- Order confirmed khóa header/item/cost thương mại; status history append.
- Payment posted/reversed, allocation, reconciliation và revenue event bất biến.
- Merge chỉ relink foreign key cho phép, không đổi giá trị snapshot.
- Number sequence cấp dưới row lock.

Session setting `app.allow_*` chỉ được đặt trong trusted transaction/function;
không phải feature flag cho client.

## Audit

Trigger `audit_row_change` ghi row mutation quan trọng với old/new đã lược bỏ.
Explicit:

```sql
write_audit_event(
  p_organization_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid default null,
  p_changes jsonb default null,
  p_reason text default null,
  p_metadata jsonb default null
)
```

RPC có allowlist action → permission, yêu cầu lý do cho action nhạy cảm, redacts
secret phổ biến và giới hạn payload 64 KiB. Login, export, AI và support read
không tự xuất hiện từ row trigger; server phải ghi explicit event.

## Rate limit

```sql
consume_rate_limit(text, text, integer, integer)
```

Bucket được policy giới hạn cho auth/import/search/AI/export/billing. RPC chỉ
service role được gọi; key là HMAC SHA-256 bằng secret server, và auth ghép
account với fingerprint mạng. Mỗi lần consume dọn một batch counter hết hạn;
`purge_expired_rate_limits()` dành cho tác vụ bảo trì.

## RLS review checklist

Khi thêm bảng:

1. Có `organization_id NOT NULL`?
2. Có `UNIQUE (organization_id,id)`?
3. Mọi FK tenant là composite?
4. Đã `ENABLE ROW LEVEL SECURITY`?
5. Read/write/delete dùng permission nào và scope nào?
6. Child có thể resolve parent đã soft-delete không?
7. Support read có vô tình cho write không?
8. Service-role workflow có validate tenant/entity không?
9. Lifecycle có cần RPC/lock/immutability?
10. Audit và integration cross-tenant test đã có?

Phát hiện policy thiếu không được sửa bằng filter ứng dụng. Thêm migration RLS
và test database.

## Integration test

Test hiện có: `tests/integration/rls-isolation.test.ts`. Nó chỉ chạy khi có:

- `SUPABASE_URL` hoặc `NEXT_PUBLIC_SUPABASE_URL`;
- `SUPABASE_ANON_KEY` hoặc anon key tương ứng;
- `SUPABASE_SERVICE_ROLE_KEY`.

Test skip không phải pass. Dùng project disposable vì fixture tạo/xóa Auth user,
organization và dữ liệu tenant.
