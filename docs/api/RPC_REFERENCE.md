# Tham chiếu API và RPC chính

## Phạm vi ổn định

BioCRM chưa công bố REST API versioned cho bên thứ ba. Route handler trong
`app/api/` là endpoint nội bộ dùng cookie Supabase và có thể thay đổi cùng UI.
Hợp đồng database đáng tin cậy hơn nằm trong migration SQL, nhưng vẫn là API
nội bộ của phiên bản `0.x`.

Mọi RPC nhận `p_organization_id` vẫn xác thực organization đó với `auth.uid()`;
tham số không cấp quyền. Các RPC mutation nhạy cảm là `SECURITY DEFINER`, đặt
`search_path` cố định, revoke khỏi `anon` và kiểm tra permission/scope.

## Identity, tenant và authorization

| RPC | Kết quả / mục đích |
| --- | --- |
| `get_my_membership_context(uuid default null)` | membership, role, scope, team và permissions của user |
| `create_organization_with_owner(text,text,text,char,text,numeric)` | tạo tenant + owner + cấu hình mặc định + trial |
| `accept_invitation(text)` | hash token, kiểm tra email/expiry, tạo/activate membership |
| `is_active_member(uuid)` | membership và trạng thái organization hợp lệ |
| `has_permission(uuid,text)` | permission hiệu lực trong tenant |
| `can_read_*`, `can_write_*` | kiểm tra entity/scope cho customer/contact/activity/opportunity/quote/order |
| `is_feature_enabled(uuid,text)` | entitlement boolean; hiện hỗ trợ `ai` |

Không gọi `create_organization(...)` hoặc `next_document_number(...)` từ client;
execute đã bị revoke cho authenticated và được dùng bên trong workflow tin cậy.

## CRM và import

```sql
create_customer(p_organization_id uuid, p_customer jsonb)
  returns customers
```

Yêu cầu `customers.write`; cấp mã theo sequence nếu payload không có code và
validate owner/team/relation cùng tenant.

```sql
merge_customers(
  p_organization_id uuid,
  p_survivor_customer_id uuid,
  p_merged_customer_id uuid,
  p_field_values jsonb,
  p_reason text
) returns uuid
```

Yêu cầu quyền ghi/delete phù hợp và lý do; relink dữ liệu được phép, archive bản
ghi merged, giữ operation log.

```sql
commit_customer_import(uuid, uuid)
  returns table(imported_rows integer, failed_rows integer)

rollback_customer_import(uuid, uuid, text)
  returns table(rolled_back_rows integer, blocked boolean, detail text)
```

Chỉ commit row staging hợp lệ. Rollback có thể bị chặn khi customer đã phát sinh
liên kết nghiệp vụ.

## Sales và quote-to-cash

```sql
transition_opportunity_stage(
  p_organization_id uuid,
  p_opportunity_id uuid,
  p_stage_id uuid,
  p_reason text default null
) returns opportunities
```

Ghi stage history, xác suất và thời điểm đóng. Won/lost cần lý do theo guard.

```sql
create_quotation(
  p_organization_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_contact_id uuid default null,
  p_opportunity_id uuid default null,
  p_valid_until date default null,
  p_currency_code text default 'VND',
  p_shipping_amount numeric default 0,
  p_payment_terms text default null,
  p_delivery_terms text default null,
  p_notes text default null
)
```

Trả `quotation_id`, `quotation_version_id`, số báo giá và tổng. RPC snapshot
item/cost rồi finalize version.

Lifecycle:

- `submit_quotation(uuid,uuid,text default null)`;
- `approve_quotation(uuid,uuid,text default null)`;
- `reject_quotation(uuid,uuid,text)`;
- `convert_quotation_to_order(uuid,uuid,date default null)`;
- `finalize_quotation_version(uuid)` là helper có guard, không dùng để bỏ qua UI
  approval.

Payment:

```sql
post_payment(
  p_organization_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_currency_code text,
  p_received_at timestamptz,
  p_payment_method text,
  p_reference_number text,
  p_allocations jsonb default '[]',
  p_notes text default null
) returns uuid
```

Yêu cầu `payments.write`; lock receivable, kiểm tra tổng allocation và cập nhật
trạng thái liên quan trong một transaction.

## Search và report

```sql
global_search(uuid, text, integer default 20)
```

Query tối thiểu 2 ký tự; kết quả customer/contact/opportunity/quotation/order
đã lọc qua RLS/scope.

```sql
get_sales_dashboard(uuid, date, date) returns jsonb
```

Trả KPI, chuỗi sales over time và pipeline theo stage trong khoảng ngày hợp lệ.

```sql
get_sales_report(
  p_organization_id uuid,
  p_from date,
  p_to date,
  p_dimension text default 'month',
  p_owner_membership_id uuid default null,
  p_team_ids uuid[] default null
)
```

Trả `bucket_key`, label, số đơn, revenue, collected và receivable. Filter
owner/team không thể mở rộng vượt data scope của caller.

## Quản trị

```sql
upsert_quotation_approval_rule(uuid, uuid, jsonb) returns uuid
set_quotation_approval_rule_status(uuid, uuid, boolean) returns void
```

Lưu toàn bộ điều kiện và 1–10 bước duyệt trong một transaction. RPC xác minh
vai trò/thành viên thuộc đúng tenant, đang hoạt động và có
`quotations.approve`; không cho đổi quy tắc đang có yêu cầu chờ duyệt. Direct
insert/update/delete trên `approval_rules` và `approval_rule_steps` đã bị
revoke. `submit_quotation` lấy cùng organization row lock để không trộn điều
kiện cũ với chuỗi bước mới khi có cập nhật đồng thời.

```sql
set_role_permissions(uuid, uuid, text[]) returns void
```

Thay toàn bộ permission set atomically. Owner role và identity system role được
bảo vệ.

```sql
update_organization_profile(uuid, jsonb) returns void
```

Payload allowlist; validate currency/timezone/màu/prefix/VAT, update organization
+ settings và audit.

Platform-only:

- `get_platform_tenants(integer default 100, integer default 0)`;
- `set_platform_tenant_status(uuid,text,text)`.

Platform list chỉ trả metadata/plan/usage aggregate. Đổi trạng thái cần lý do;
không cấp quyền business data.

Billing service-role:

- `claim_billing_webhook_event(text,text,text) returns boolean`;
- `complete_billing_webhook_event(text,boolean,uuid,text)`.

Chỉ webhook server gọi hai RPC này. Checkout/portal là Server Action có
`billing.manage`, rate limit và audit; không có authenticated RPC công khai để
client tự cập nhật subscription.

## Tệp và branding

- `finalize_attachment_upload(uuid,uuid,text)`;
- `abandon_attachment_upload(uuid,uuid)`;
- `soft_delete_attachment(uuid,uuid,text)`;
- `set_organization_branding_asset(uuid,text,text)`.

Không gọi finalize trước khi server xác minh bytes/checksum. Download không có
RPC public; route handler kiểm tra entity access rồi tạo signed URL ngắn hạn.

## Hạ tầng bảo mật

```sql
consume_rate_limit(
  p_bucket text,
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
```

`p_key` phải là SHA-256 của identity thật do server tạo. Bucket: `auth`,
`import`, `search`, `ai`, `export`.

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

Action có allowlist/permission riêng, payload được lược secret và giới hạn kích
thước. Không dùng RPC này để giả lập một business mutation.

Notification/service-role:

- `generate_due_notifications(uuid default null)`;
- `claim_notification_email_events(integer default 25)`;
- `complete_notification_email_event(uuid,boolean,text,text,text)`.

Ba RPC này chỉ cấp cho service role, dùng bởi cron processor. User comment/mention
dùng `list_mentionable_members(uuid)` và
`create_customer_comment_with_mentions(uuid,uuid,text,uuid[])`, vẫn kiểm tra
customer access và recipient cùng tenant.

## Route handler nội bộ

| Method/path | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/customers/export` | `customers.export` | CSV/XLSX, cần lý do, rate limit, audit |
| `GET /api/customers/import/[id]/errors` | `customers.import` | workbook các dòng lỗi của import cùng tenant |
| `GET /api/files/[id]/download` | `files.read` + entity access | redirect signed URL 60 giây |
| `GET /api/jobs/notifications` | bearer `CRON_SECRET` + service role | tạo nhắc hạn, claim/gửi/complete email queue |
| `POST /api/webhooks/stripe` | chữ ký Stripe + service role | deduplicate và đồng bộ subscription/invoice status |
| `GET /auth/callback` | Auth flow | exchange code/OTP, chỉ redirect relative an toàn |

Không dùng các endpoint trên như API key integration. Nếu cần API ngoài, hãy
thiết kế versioning, OAuth/service account theo tenant, idempotency, rate limit,
audit và scope riêng.
