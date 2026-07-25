# BioCRM — Tiến độ triển khai

Cập nhật gần nhất: 25/07/2026 (Asia/Ho_Chi_Minh)

## Trạng thái tổng thể

| Milestone | Trạng thái | Ghi chú |
| --- | --- | --- |
| 0 — Khảo sát repository | Hoàn thành | Repository ban đầu trống; đã khởi tạo Git, kiểm tra Node.js, package manager, tài liệu yêu cầu và môi trường xem trước. |
| 1 — Foundation | Hoàn thành | Next.js App Router, TypeScript strict, Tailwind, design system, Supabase SSR, validation, logging, error states và nền tảng test đã hoạt động. |
| 2 — Auth & multi-tenancy | Hoàn thành và đã kết nối | Auth, onboarding, lời mời, tenant resolver, organization switcher, migrations và RLS đã chạy thành công trên Supabase production. |
| 3 — Customer CRM | Hoàn thành và đã kết nối | CRUD khách hàng/liên hệ, Customer 360, trùng lặp, merge, import/export CSV/XLSX, rollback và file lỗi đã qua unit/build/integration trên database thật. |
| 4 — Sales workflow | Hoàn thành trong mã nguồn | Hoạt động, lịch, pipeline, catalog/price list và báo giá → đơn hàng → giao hàng → thanh toán đã có migration, UI và test hợp đồng. |
| 5 — Dashboard & reports | Hoàn thành trong mã nguồn | Dashboard, report center, timezone tenant, mục tiêu, saved filter và export có entitlement. |
| 6 — SaaS & white-label | Hoàn thành trong mã nguồn | Tenant, role/permission, plan/entitlement, feature flag, billing Stripe an toàn và Platform Admin đã có; provider thật chờ staging. |
| 7 — AI module | Hoàn thành trong mã nguồn | Provider rules/OpenAI Responses, 6 loại phân tích, rate limit server-only, audit, entitlement và UI đã có; OpenAI thật chờ credential staging. |
| 8 — Hardening | Hoàn thành trong mã nguồn | Upload tin cậy có quota/kiểm tra nội dung, lifecycle RPC, webhook lease/order guard, PDF tương thích Cloudflare Worker, OG và quality gate đã đạt. |

## Milestone 0 — Kết quả khảo sát

- Repository ban đầu không có file nguồn và chưa phải Git repository.
- Đã khởi tạo dự án App Router từ starter Sites, giữ cấu trúc tương thích Next.js và bổ sung luồng build Vercel riêng.
- Node.js: `v24.18.0`.
- Package manager: npm; chưa có pnpm, Yarn hoặc Bun.
- Ảnh tham khảo được nhắc trong yêu cầu không có trong tệp đính kèm; thiết kế sẽ dựa trên đặc tả màu sắc và trải nghiệm đã cung cấp.
- Bản xem trước nội bộ đã chạy tại `http://localhost:3000`.

## Quyết định kiến trúc

1. **Ứng dụng:** Next.js App Router, React, TypeScript strict; Server Components mặc định.
2. **Dữ liệu:** Supabase PostgreSQL là nguồn dữ liệu nghiệp vụ duy nhất; SQL migrations và RLS nằm trong repository.
3. **Multi-tenant:** mọi truy vấn nghiệp vụ lấy organization đang hoạt động từ membership đã xác thực; không tin `organization_id` từ client.
4. **Tiền:** dùng `numeric(19,4)` trong PostgreSQL và decimal string ở biên API; làm tròn theo tiền tệ tại lớp domain, không dùng floating point cho phép tính tiền.
5. **Phân quyền:** permission + data scope (`own`, `team`, `organization`) được kiểm tra ở UI, server và RLS.
6. **Triển khai:** Vercel + Supabase là đường production chính; Sites cung cấp bản triển khai xem trước tương thích Cloudflare.
7. **Tích hợp:** email, billing và AI nằm sau adapter, tắt được bằng biến môi trường; ứng dụng vẫn hoạt động khi chưa cấu hình.

## Quality gate

- Lint: đạt (`npm run lint`, 25/07/2026).
- Typecheck: đạt (`npm run typecheck`, 25/07/2026).
- Unit tests: đạt 109/109, gồm kiểm thử tạo PDF báo giá và báo cáo nhiều
  trang (`npm run test:unit`, 25/07/2026).
- Integration tests: đạt 10/10 trên Supabase production (`npm run test:integration`, 18/07/2026).
- E2E tests: 9 public tests đạt, 9 authenticated tests skip do chưa có tài
  khoản kiểm thử chuyên dụng; tiến trình Playwright còn treo sau khi hoàn tất
  test và cần được tách xử lý.
- Production build: đạt với Next.js và Sites/Vinext (`npm run build`,
  `npm run build:sites`, 25/07/2026).
- Dependency audit: đã nâng Next.js lên `16.2.11` để vá các advisory trực tiếp
  liên quan App Router/Server Actions. Còn advisory high trong dependency bắc
  cầu của ExcelJS và các gói PostCSS/Sharp đóng kèm Next.js; chưa có đường nâng
  tương thích không phá vỡ và đang được theo dõi upstream. Không có advisory
  critical.

## Vấn đề còn tồn tại

- Supabase production đã được kết nối; secret chỉ nằm trong môi trường cục bộ và
  cấu hình runtime của Sites, không được ghi vào repository.
- Stripe/Resend/OpenAI production chưa được cấu hình; các adapter mặc định tắt
  hoặc trả trạng thái cấu hình an toàn.
- Tác vụ nền gửi thông báo cần `CRON_SECRET` và lịch gọi endpoint production;
  hiện chưa được cấu hình trên Sites.
- Đã thay React PDF renderer bằng `pdf-lib` thuần JavaScript sau khi log
  production xác nhận lỗi 500 khi tải PDF và lỗi Server Action ở nhóm báo giá.
