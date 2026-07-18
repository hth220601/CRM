# Kiến trúc BioCRM

## Mục tiêu

BioCRM là ứng dụng SaaS multi-tenant dùng chung một schema PostgreSQL. Kiến
trúc ưu tiên ba thuộc tính:

1. lỗi ở UI hoặc server action không thể dễ dàng đọc/ghi dữ liệu tenant khác;
2. lịch sử thương mại và tài chính không bị sửa âm thầm;
3. email, AI và billing có thể tắt mà CRM lõi vẫn chạy.

Migration trong `supabase/migrations/` là nguồn chân lý của database. TypeScript
không thay thế các ràng buộc SQL/RLS.

## Sơ đồ thành phần

```mermaid
flowchart LR
    B["Trình duyệt"] --> N["Next.js App Router"]
    N --> SC["Server Components"]
    N --> SA["Server Actions / Route Handlers"]
    SC --> SSR["Supabase SSR client"]
    SA --> SSR
    SA --> ADM["Service-role client<br/>chỉ workflow tin cậy"]
    SSR --> A["Supabase Auth"]
    SSR --> P["PostgreSQL + RLS"]
    SSR --> S["Supabase Storage"]
    ADM --> P
    ADM --> S
    SA --> E["Email adapter"]
    SA --> AI["AI adapter"]
    SA --> BILL["Billing adapter"]
    P --> O["Audit log / Outbox"]
```

Không có backend REST riêng. Các trang đọc qua Server Components/queries; thao
tác ghi đi qua Server Actions hoặc RPC PostgreSQL. Ba route handler hiện hữu
phục vụ export khách hàng, tải tệp lỗi import và tải attachment sau khi kiểm
tra quyền.

## Luồng một request có tenant

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant N as Next.js
    participant C as Tenant resolver
    participant D as Supabase/PostgreSQL

    U->>N: Request + cookie phiên
    N->>D: getUser()
    D-->>N: Auth user
    N->>C: resolveTenantSession()
    C->>D: get_my_membership_context()
    D-->>C: membership + role + scope + permissions
    N->>N: kiểm tra permission ở server
    N->>D: query/RPC với JWT người dùng
    D->>D: RLS và guard kiểm tra lại
    D-->>N: chỉ dữ liệu được phép
    N-->>U: HTML/kết quả hành động
```

Tenant đang chọn là ngữ cảnh trải nghiệm, không phải nguồn cấp quyền. Database
luôn suy ra người dùng từ JWT và đối chiếu membership đang hoạt động.

## Các lớp mã nguồn

| Vị trí | Trách nhiệm |
| --- | --- |
| `app/` | route, layout, loading/error boundary, route handler |
| `src/components/` | UI theo domain; component client chỉ khi cần tương tác |
| `src/server/queries/` | truy vấn đọc có tenant, ánh xạ dữ liệu cho UI |
| `src/server/actions/` | validate input, authorize, mutation, revalidate |
| `src/server/services/` | workflow import, email, AI và adapter |
| `src/lib/tenant/` | resolve phiên và workspace đang hoạt động |
| `src/lib/permissions/` | permission và data-scope phía TypeScript |
| `src/lib/security/` | rate limit, sanitize và kiểm tra nội dung tệp |
| `supabase/migrations/` | schema, constraint, trigger, RPC, RLS, Storage policy |
| `tests/` | unit, integration RLS và E2E khi có fixture phù hợp |

## Miền nghiệp vụ

- **Identity/SaaS:** profile, organization, membership, team, role, permission,
  plan, subscription, entitlement, feature flag, usage, support grant, audit.
- **CRM:** customer, address, contact, tag, lịch sử trạng thái/phân công.
- **Catalog:** brand, category, unit, product, cost, tài liệu, hàng tương đương,
  price list và lịch sử giá.
- **Sales:** pipeline, stage, opportunity, sản phẩm cơ hội, activity, checklist,
  recurrence, reminder và target.
- **Quote-to-cash:** quotation/version/item, approval, order, delivery,
  receivable, payment, allocation, reconciliation và revenue recognition.
- **Collaboration:** note, discussion, comment, mention, attachment, custom
  field, saved view, import/export, email history và notification.
- **AI/integration:** `ai_runs`, source audit, confirmation, outbox event.

Xem quan hệ tại [ERD.md](ERD.md).

## Quyết định dữ liệu

### Tenant và khóa ngoại

Mỗi bảng nghiệp vụ có `organization_id`. Parent tenant có
`UNIQUE (organization_id, id)`; child dùng khóa ngoại kép. Vì vậy một ID hợp lệ
ở tenant B vẫn không thể gắn vào row tenant A.

### Tiền và thời gian

- Số tiền dùng `numeric(20,4)` ở database và decimal string tại biên form/RPC.
- Không dùng floating point cho tính tổng thương mại.
- Instant dùng `timestamptz`; ngày nghiệp vụ dùng `date`.
- UI mặc định `vi-VN`, `Asia/Ho_Chi_Minh`, `VND` nhưng workspace có thể đổi.

### Lịch sử bất biến

Báo giá có identity ổn định và nhiều version. Khi finalize, version/item bị
khóa; thay đổi thương mại tạo version mới. Order snapshot dữ liệu từ đúng
quotation version. Payment đã post, allocation, reconciliation và revenue event
không được ghi đè tùy ý; thay đổi phải dùng sự kiện/reversal phù hợp.

### Soft delete

Khách hàng, liên hệ, hàng hóa và cơ hội dùng `deleted_at`. Trigger yêu cầu
permission delete tương ứng. Dữ liệu thương mại/tài chính lịch sử không cascade
delete khi nhân viên rời workspace hoặc subscription kết thúc.

## File và branding

`crm-private` là bucket riêng tư. Object path bắt đầu bằng UUID organization;
metadata nằm trong `attachments` và link nghiệp vụ nằm trong
`attachment_links`.

Luồng upload:

1. server tạo attachment `pending` và signed upload URL;
2. trình duyệt upload đúng object path đã cấp;
3. server tải lại để kiểm tra kích thước, extension, MIME, magic bytes và
   SHA-256;
4. RPC finalize chuyển trạng thái thành khả dụng;
5. download cấp signed URL ngắn hạn sau khi kiểm tra quyền entity.

`tenant-branding` là bucket public chỉ dành cho logo/favicon tối đa 2 MiB; ghi
vẫn bị policy giới hạn theo tenant. Không dùng bucket này cho tài liệu khách
hàng.

## Tích hợp và khả năng suy giảm

- **Email:** `supabase` gửi magic link/lời mời; `resend` gửi email giao dịch qua
  HTTP API; `console` chỉ log metadata đã lược bỏ; `disabled` không gửi.
- **Notification:** trigger tạo in-app/outbox; cron được bảo vệ bằng bearer
  `CRON_SECRET`, claim batch và retry email idempotent.
- **AI:** `rules` chạy nội bộ, `openai` gọi Responses API phía server,
  `disabled` tắt module. Mọi kết quả là gợi ý.
- **Billing:** `disabled` an toàn hoặc Stripe REST adapter có checkout, portal,
  webhook HMAC/idempotency và đồng bộ subscription/invoice status.
- **Observability:** logger có structured event; `SENTRY_DSN` được validate
  nhưng chưa có SDK Sentry trong dependencies.

Chi tiết tại [BILLING_AND_AI.md](../integrations/BILLING_AND_AI.md).

## Bảo mật theo chiều sâu

- Header CSP, HSTS, `nosniff`, `DENY` frame và Permissions Policy được cấu hình
  trong `next.config.ts`.
- Server action validate bằng Zod và sanitize plain text.
- RPC nhạy cảm là `SECURITY DEFINER` với `search_path` cố định, tự kiểm tra
  permission/scope và revoke khỏi `anon`.
- Rate limit PostgreSQL dùng bucket `auth`, `import`, `search`, `ai`, `export`;
  key phải là SHA-256 do server tin cậy tạo.
- Audit log không cho client ghi trực tiếp.
- Platform Admin không tự động có quyền đọc dữ liệu tenant.

RLS là lớp bắt buộc cuối cùng; việc ẩn nút trong UI chỉ là trải nghiệm.

## Cache và background job

Mã hiện tại chủ yếu dựa vào Next.js revalidation, chưa có cache phân tán hay
worker production đã nối outbox. Khi bổ sung:

- cache key phải chứa organization ID và scope người dùng;
- job payload phải chứa organization ID nhưng worker phải xác thực lại;
- service role chỉ chạy sau khi kiểm tra tenant/job;
- consumer outbox phải idempotent;
- không lưu signed URL dài hạn.

## Ranh giới triển khai

`npm run build` tạo Next.js build cho đường Vercel. `npm run build:sites` dùng
vinext/Vite cho môi trường Sites/Cloudflare tương thích. D1/R2 trong
`.openai/hosting.json` đang để `null`; Supabase vẫn là datastore nghiệp vụ.
Không giả định hai runtime có hành vi hoàn toàn giống nhau: phải smoke test
đăng nhập, cookie, Server Actions, export, PDF và signed URL trên runtime đích.
