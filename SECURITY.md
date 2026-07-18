# Chính sách bảo mật

## Phiên bản được hỗ trợ

BioCRM đang ở nhánh phát triển `0.x` và chưa có release/tag production. Chỉ
commit hiện tại của nhánh được đội duy trì chỉ định mới được xem xét vá lỗi;
không có cam kết backport cho snapshot cũ.

## Báo cáo lỗ hổng

Không mở issue công khai chứa payload khai thác, token, dữ liệu khách hàng,
database URL hoặc ảnh chụp có thông tin nhạy cảm.

Hãy liên hệ chủ repository/đội duy trì qua kênh riêng đã được tổ chức phê duyệt.
Nếu repository được host trên nền tảng hỗ trợ private security advisory, ưu tiên
kênh đó. Báo cáo nên gồm:

- commit/version và môi trường;
- thành phần/URL bị ảnh hưởng;
- điều kiện tiên quyết và bước tái hiện tối thiểu;
- tác động đến confidentiality/integrity/availability;
- tenant/user role được dùng;
- log đã lược secret/PII;
- đề xuất giảm thiểu nếu có.

Không gửi dữ liệu production thật nếu có thể tái hiện bằng fixture hư cấu. Đội
duy trì chưa công bố SLA phản hồi trong repository; mức ưu tiên được đánh giá
theo khả năng cross-tenant access, auth bypass, payment/data mutation, secret
exposure và phạm vi ảnh hưởng.

## Quy tắc nghiên cứu an toàn

- Chỉ thử trên local/staging hoặc tenant được phép.
- Không quét/DoS, gửi email hàng loạt, làm tăng chi phí AI hoặc tải dữ liệu của
  người khác.
- Không giữ, chia sẻ hoặc sửa dữ liệu ngoài mức cần chứng minh.
- Dừng ngay khi thấy dữ liệu tenant khác và ghi lại ID/thời điểm tối thiểu.
- Không dùng service-role key trong browser hoặc công cụ bên thứ ba không được
  phê duyệt.

## Mô hình đe dọa chính

### Cross-tenant data access

Giảm thiểu bằng `organization_id`, composite foreign key, active membership,
permission + data scope, RLS và integration test hai tenant. Mọi aggregate,
search, export, custom field, file link và polymorphic entity mới phải review
tenant isolation.

### Broken object-level authorization

Biết UUID không đủ quyền. Server và database resolve entity cùng tenant/scope.
Signed URL chỉ được tạo sau authorization và có thời hạn ngắn.

### Privilege escalation

Role permission replacement qua RPC; Owner/system role có guard. Platform Admin
không tự có business access. Support grant read-only, có lý do và expiry.

### Injection/XSS/file upload

Input Zod + plain-text sanitization; CSP; spreadsheet formula rejection/
neutralization; upload allowlist MIME/extension/magic bytes/checksum. Bucket
private không public và không cho overwrite/delete trực tiếp.

### Commercial/financial tampering

Quote version/item/cost snapshot, confirmed order fields, posted payment,
allocation/reconciliation/revenue event được guard/immutable. Mutation lifecycle
dùng RPC transaction và row lock.

### Billing webhook spoof/replay

Stripe webhook dùng raw payload, HMAC SHA-256, timestamp tolerance 5 phút,
timing-safe compare và event ID + payload hash idempotency. Event table/RPC chỉ
service role truy cập. Signing secret tách theo môi trường và phải rotate khi
nghi lộ.

### Secret/token leakage

`.env*`, key, signed URL, invitation token và provider secret không commit/log.
Invitation token lưu hash. Service role chỉ ở trusted server workflow.

### AI data leakage/prompt risk

AI query chạy dưới RLS, feature/permission/rate limit; output là gợi ý. OpenAI
payload có thể chứa dữ liệu CRM nên cần DPA/retention review. Không tự thực thi
action từ output.

## Quản lý secret

- Public: chỉ Supabase publishable/anon key; vẫn phải có RLS.
- Server-only: service role, AI key, Stripe secret/webhook secret, SMTP/API key,
  cron bearer secret, database password.
- Lưu secret ở Vercel/Supabase/secret manager, phân tách staging/production.
- Rotate ngay khi nghi lộ; xóa khỏi Git không thu hồi secret đã phát tán.
- Sau rotate, redeploy và kiểm tra audit/log/provider.

Không đặt secret trong `NEXT_PUBLIC_*`, client bundle, migration, seed, tệp mẫu,
test snapshot hoặc issue.

## Xử lý sự cố

1. xác nhận và phân loại severity;
2. cô lập tenant/tính năng/credential bị ảnh hưởng;
3. bảo toàn log/audit và mốc thời gian;
4. rotate secret hoặc tắt feature flag/provider;
5. vá trên staging, thêm regression test;
6. deploy theo runbook có rollback;
7. đánh giá phạm vi dữ liệu và nghĩa vụ thông báo;
8. postmortem, cập nhật threat model/runbook.

Với nghi ngờ cross-tenant, ưu tiên chặn truy cập trước khi tối ưu availability.

## Baseline trước production

- chạy lint/typecheck/unit/build trên commit deploy;
- chạy RLS integration trên Supabase staging/disposable;
- E2E Auth/tenant/CRUD/import/file/financial flow phù hợp release;
- dependency audit + secret scan;
- review CSP/Auth redirect/Storage policy/service-role usages;
- backup/PITR và restore drill;
- SMTP/AI/billing provider review;
- log redaction và retention;
- penetration test độc lập khi dữ liệu/rủi ro yêu cầu.

Xem [RLS](docs/security/RLS.md),
[permissions](docs/security/PERMISSIONS.md) và
[backup/restore](docs/operations/BACKUP_RESTORE.md).
