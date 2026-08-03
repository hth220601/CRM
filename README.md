# BioCRM

BioCRM là CRM B2B đa doanh nghiệp dành cho đội kinh doanh, vận hành và tài
chính. Ứng dụng dùng Next.js App Router và Supabase PostgreSQL; dữ liệu của mỗi
workspace được cô lập bằng khóa `organization_id`, quan hệ khóa ngoại đồng
tenant và Row Level Security (RLS).

> Trạng thái: mã nguồn `0.1.0` đã qua lint, typecheck, unit test, public E2E và
> cả hai production build Next.js/Sites. Việc xác minh RLS, Auth, Stripe, Resend
> và AI trên hạ tầng thật vẫn cần credential staging. Xem
> [tiến độ và giới hạn đã biết](docs/operations/RELEASE_AND_LIMITATIONS.md).

## Phạm vi hiện có

- Đăng ký, đăng nhập mật khẩu/magic link, đặt lại mật khẩu, onboarding và lời
  mời thành viên.
- Nhiều workspace trên một tài khoản; role, permission và phạm vi dữ liệu
  `own`/`team`/`all`.
- Khách hàng, liên hệ, Customer 360, ghi chú/thảo luận, phát hiện và hợp nhất
  trùng lặp.
- Import khách hàng CSV/XLSX có ánh xạ, dry-run, tệp lỗi và rollback có kiểm
  soát; export khách hàng.
- Hoạt động, lịch, cơ hội/Kanban, danh mục hàng hóa, hãng, nhóm hàng và bảng
  giá.
- Báo giá có phiên bản/phê duyệt/PDF, chuyển đơn hàng, giao hàng, lịch thanh
  toán, công nợ và ghi nhận thanh toán theo workflow giao dịch.
- Trung tâm báo cáo, mục tiêu doanh số, bộ lọc lưu sẵn và export có entitlement.
- Dashboard, tìm kiếm toàn cục, quản trị workspace, trường tùy chỉnh, audit log,
  gói/entitlement và Platform Admin giới hạn ở metadata.
- Kho tệp riêng tư có signed upload/download, kiểm tra loại tệp, magic bytes,
  SHA-256, soft delete và audit.
- Thông báo in-app theo sự kiện, nhắc hạn định kỳ và hàng đợi email có retry;
  gửi email giao dịch qua Resend khi được cấu hình.
- Trợ lý AI dạng gợi ý với provider luật nội bộ hoặc OpenAI; không tự sửa dữ
  liệu hay gửi email.

## Kiến trúc ngắn gọn

| Lớp | Công nghệ và trách nhiệm |
| --- | --- |
| Giao diện | Next.js 16 App Router, React 19, Server Components mặc định |
| Hành động server | Xác thực phiên, resolve tenant, kiểm tra permission, validate Zod |
| Dữ liệu | Supabase PostgreSQL 17, migration SQL là nguồn chân lý |
| Phân quyền | RLS + hàm permission/scope + khóa ngoại `(organization_id, id)` |
| Tệp | Supabase Storage: `crm-private` và `tenant-branding` |
| Tích hợp | Supabase/Resend email, AI và Stripe checkout/portal/webhook tùy chọn |
| Kiểm thử | Vitest, integration test RLS tùy môi trường, Playwright |

Đọc [kiến trúc chi tiết](docs/architecture/ARCHITECTURE.md) và
[ERD](docs/architecture/ERD.md).

## Chạy local

Yêu cầu Node.js `24.x`, npm và Docker nếu chạy Supabase local.

```powershell
npm ci
Copy-Item .env.example .env.local
npx supabase start
npm run dev
```

Sau khi `npx supabase start`, điền URL và publishable/anon key local vào
`.env.local`. Không đưa service-role key vào biến `NEXT_PUBLIC_*`.

Hướng dẫn đầy đủ, reset database, seed và cách chạy kiểm thử nằm tại
[Cài đặt local](docs/setup/LOCAL_DEVELOPMENT.md).

## Lệnh chất lượng

```powershell
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:e2e
npm run build
```

Integration test tự bỏ qua khi thiếu Supabase URL/anon key/service-role key.
Việc lệnh kết thúc thành công khi toàn bộ suite bị skip không phải bằng chứng
RLS đã được kiểm thử trên database thật.

## Triển khai

Đường production được thiết kế cho Vercel + Supabase. Trình tự bắt buộc là:

1. tạo project Supabase không chứa dữ liệu production;
2. liên kết CLI và đẩy migration;
3. cấu hình Auth URL/redirect URL và Storage;
4. thêm biến môi trường vào Vercel;
5. chạy quality gate và smoke test trên preview;
6. mới promote production.

Không chạy `supabase/seed.sql` trên production. Chi tiết:
[Triển khai Vercel + Supabase](docs/deployment/VERCEL_SUPABASE.md).

## Tài liệu

- [Kiến trúc](docs/architecture/ARCHITECTURE.md)
- [ERD](docs/architecture/ERD.md)
- [Multi-tenancy](docs/saas/MULTI_TENANCY.md)
- [RLS](docs/security/RLS.md) và
  [ma trận permission](docs/security/PERMISSIONS.md)
- [Biến môi trường và chạy local](docs/setup/LOCAL_DEVELOPMENT.md)
- [Luồng xác thực](docs/auth/AUTHENTICATION_FLOW.md),
  [xác thực email](docs/auth/EMAIL_VERIFICATION.md) và
  [xử lý sự cố Auth](docs/auth/AUTH_TROUBLESHOOTING.md)
- [Biến Auth khi deploy](docs/deployment/AUTH_ENVIRONMENT_VARIABLES.md) và
  [cấu hình email provider](docs/deployment/EMAIL_PROVIDER.md)
- [Performance baseline](docs/performance/PERFORMANCE_BASELINE.md) và
  [các tối ưu đã áp dụng](docs/performance/PERFORMANCE_OPTIMIZATION.md)
- [Import khách hàng](docs/data/IMPORT_CUSTOMERS.md) và
  [trạng thái import sản phẩm](docs/data/IMPORT_PRODUCTS.md)
- [Billing, email và AI adapter](docs/integrations/BILLING_AND_AI.md)
- [API/RPC chính](docs/api/RPC_REFERENCE.md)
- [Hướng dẫn quản trị](docs/guides/ADMIN_GUIDE.md) và
  [hướng dẫn người dùng](docs/guides/USER_GUIDE.md)
- [Backup/restore](docs/operations/BACKUP_RESTORE.md)
- [Release và giới hạn](docs/operations/RELEASE_AND_LIMITATIONS.md)
- [Chính sách bảo mật](SECURITY.md), [đóng góp](CONTRIBUTING.md) và
  [license bên thứ ba](THIRD_PARTY_LICENSES.md)

## Nguyên tắc bảo mật

- Trình duyệt chỉ nhận publishable/anon key; service-role, AI key, Stripe secret
  và webhook secret chỉ tồn tại ở server.
- Không tin `organization_id`, role hoặc permission do client gửi lên.
- Không dùng service role để xử lý request người dùng thông thường.
- Không sửa migration đã chạy ở môi trường chia sẻ; tạo migration mới.
- Không log token lời mời, signed URL, nội dung AI nhạy cảm hay secret.

Nếu phát hiện lỗ hổng, làm theo [SECURITY.md](SECURITY.md), không mở issue công
khai chứa dữ liệu khai thác.
