# Changelog

Tài liệu theo tinh thần [Keep a Changelog](https://keepachangelog.com/), nhưng
repository chưa có tag release. Version hiện tại trong `package.json` là
`0.1.0`; mọi mục dưới đây vẫn thuộc **Unreleased**.

## [Unreleased]

### Added

- Luồng đăng ký email có trạng thái chờ/xử lý lỗi rõ ràng, callback hỗ trợ PKCE và
  token hash, structured auth telemetry và workspace provisioning idempotent có thể
  phục hồi trên thiết bị khác.
- Runbook xác thực, SMTP, bảo mật, biến môi trường và performance baseline/optimization.

- Bắt đầu đợt nâng cấp Customer Intelligence & Product Import: audit kiến trúc,
  Tax Code Normalizer có cấu trúc, chính sách MST theo workspace/loại khách hàng và
  migration nền tảng chống trùng MST theo tenant.
- Validation MST bắt buộc tại form, server action, import và PostgreSQL trigger;
  thêm loại khách hàng Cá nhân và cấu hình workspace riêng cho tổ chức/cá nhân.
- Partial unique index MST theo tenant, kiểm thử race condition và hợp đồng cho phép
  hai tenant dùng cùng một mã số thuế.
- Tra cứu doanh nghiệp theo MST qua provider abstraction server-side, cache theo
  tenant, timeout/rate limit, manual fallback, tự điền không ghi đè và cảnh báo hồ sơ
  trùng đã tồn tại.
- Permission `customer.tax_lookup.use`, RLS cho cache và audit metadata nguồn tra cứu
  trên hồ sơ khách hàng.
- Phát hiện exact/potential duplicate theo tenant, gồm MST chính/chi nhánh và các tín
  hiệu tên, liên hệ, website, địa chỉ; tự động lưu gợi ý đối soát sau khi tạo.
- Luồng override duplicate dành cho permission `customer.duplicate.override`, bắt
  buộc hồ sơ tham chiếu và lý do, lưu đầy đủ người thực hiện/thời điểm và audit.
- Customer Workspace với 10 Quick Actions được lọc theo quyền, Customer Context
  server-side và tự điền khách hàng/liên hệ chính vào các form nghiệp vụ.
- Permission `customer.quick_action.use` và audit `quick_create` xác minh quan hệ giữa
  khách hàng với liên hệ, cơ hội, báo giá hoặc hoạt động mới.
- Tìm kiếm khách hàng thông minh tenant-aware, ranking mã/MST/liên hệ/tên, chuẩn hóa
  tiếng Việt, keyboard UX và component dùng chung trên các form nghiệp vụ.
- Customer Mini Card có API theo quyền, trường tài chính bảo vệ tại server, quick
  actions và trải nghiệm desktop/mobile.
- Global Search Dialog với Ctrl/Cmd+K, `/`, debounce/abort, lịch sử gần đây, điều
  hướng bàn phím và permission `global_search.use`.
- Import sản phẩm Excel/CSV end-to-end với chọn worksheet, mapping Việt/Anh,
  bốn chiến lược theo SKU, locale giá, VAT, dry-run, tiến độ và lịch sử theo tenant.
- File mẫu, file lỗi an toàn, permission import chi tiết, giá vốn, tự tạo
  hãng/danh mục có kiểm soát, audit và rollback create/update bằng snapshot.

- Nền tảng Next.js App Router, TypeScript strict, Supabase SSR và UI tiếng Việt.
- Auth mật khẩu/magic link/reset, onboarding atomic, lời mời và multi-workspace.
- Shared-schema multi-tenancy với composite tenant foreign key, RLS,
  role/permission/data scope, audit và rate limiting.
- Customer/contact CRUD, Customer 360, note/comment, duplicate review/merge,
  CSV/XLSX import dry-run/commit/rollback và export.
- Activity/workbench/calendar, opportunity pipeline/Kanban và product catalog.
- Schema quote-to-cash gồm versioned quotation, approval, order, delivery,
  receivable, payment, reconciliation và revenue recognition.
- Dashboard/search, quản trị tenant/role/team/member/custom field, entitlement,
  feature flag và Platform Admin metadata.
- Stripe adapter tùy chọn với checkout, Billing Portal, webhook HMAC,
  idempotency event và đồng bộ subscription/invoice status.
- Private file workflow với signed URL, magic-byte/SHA-256 validation và audit;
  public tenant branding tách riêng.
- Trigger thông báo, mention, nhắc hạn, email outbox có retry, cron bearer secret
  và Resend transactional adapter.
- AI adapter `rules`/OpenAI với sáu loại gợi ý, entitlement, rate limit và
  `ai_runs`.
- Unit test domain/security, integration fixture RLS tùy môi trường và cấu hình
  Playwright.
- Bộ tài liệu kiến trúc, setup, deploy, security, import, adapter, API, user,
  admin, backup và release bằng tiếng Việt.

### Security

- Callback xác thực chỉ redirect nội bộ; onboarding intent gắn với `auth.uid()`, RLS và
  RPC `SECURITY DEFINER` được thu hẹp quyền; secret không xuất hiện trong client/log.
- Customer Detail chỉ tải dữ liệu tab đang mở, đồng thời loại query tenant settings bị
  lặp và lazy-load biểu đồ nặng ở Dashboard/Báo cáo.

- CSP/HSTS/nosniff/frame denial/Permissions Policy.
- Token lời mời chỉ lưu SHA-256; callback chỉ redirect relative an toàn.
- RPC nhạy cảm revoke khỏi anon, `SECURITY DEFINER` có `search_path` cố định.
- Commercial/payment snapshot guards và soft-delete permission guards.
- Spreadsheet formula injection được chặn ở import và neutralize ở export.
- Platform role không tự bypass business RLS; support read cần grant có hạn.
- Sửa lỗi PostgreSQL ambiguous variable trong `accept_invitation` và
  `create_customer_comment_with_mentions`; bổ sung kiểm thử lời mời/mention
  tenant-aware.
- Khắc phục horizontal overflow của loading skeleton trên mobile và xác nhận
  header bảo mật/API permission trên Vercel production.

### Known limitations

- Stripe chưa có reconciliation job, refund/dispute model, webhook replay UI
  hoặc bằng chứng staging với credential ngoài.
- Notification cron/Resend cần scheduler, domain email và monitoring production;
  chưa có dashboard DLQ chung cho mọi outbox.
- `SENTRY_DSN` có validation nhưng chưa tích hợp Sentry SDK.
- Chưa có cache phân tán hoặc worker liên tục cho outbox ngoài notification.
- Chưa có bằng chứng deployment production/tag release trong repository.

Chi tiết và tiêu chí đóng giới hạn:
[Release và giới hạn](docs/operations/RELEASE_AND_LIMITATIONS.md). Kết quả
quality gate gần nhất, nếu có, được ghi riêng trong `PROGRESS.md`; changelog
không coi một build local là release.
