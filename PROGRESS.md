# BioCRM — Tiến độ triển khai

Cập nhật gần nhất: 03/08/2026 (Asia/Ho_Chi_Minh)

## Đợt ổn định Authentication & Performance — 03/08/2026

| Milestone | Trạng thái | Kết quả hiện tại |
| --- | --- | --- |
| 0 — Repository và environment audit | Hoàn thành | Worktree sạch trên `main`; Next.js 16.2.11/React 19/Supabase SSR. Đã rà auth action, callback, proxy, cookie, onboarding RPC, trigger profile, RLS, migrations và biến môi trường mà không in secret. |
| 1 — Authentication reproduction | Hoàn thành | Đã tái hiện lỗi đăng ký trên production: server action trả lỗi chung và không tạo Auth User. Trigger `auth.users -> profiles` đã được kiểm chứng riêng và hoạt động; dữ liệu thử đã được xóa. |
| 2 — Authentication fix | Hoàn thành, đã deploy | URL production đã chuẩn hóa; lỗi provider được ánh xạ rõ; resend/cooldown, callback PKCE/token hash, session verification và trang chờ xác thực đã hoạt động. Production đã xác nhận mã lỗi thật là `over_email_send_rate_limit` từ email provider mặc định của Supabase. |
| 3 — Workspace provisioning | Hoàn thành, đã migrate production | Onboarding intent được lưu server-side; RPC transaction có row lock/idempotency, tự xử lý slug xung đột và tạo đúng một workspace + owner membership sau xác thực. |
| 4–6 — UX, observability, security | Hoàn thành | Structured log có correlation ID/duration/error code; callback chỉ redirect nội bộ; rate limit, recovery UX và bộ tài liệu vận hành/bảo mật đã được bổ sung. |
| 7–9 — Performance và quality gate | Hoàn thành, đã deploy | Đã đo baseline, giảm khoảng 34% entry JS Dashboard và 33% Báo cáo, bỏ query tenant settings lặp, chỉ tải tab đang mở ở Customer Detail. Quality gate và production smoke test desktop/mobile đạt. |

### Audit và root cause ban đầu

- `.env.local` vẫn trỏ `NEXT_PUBLIC_APP_URL` tới miền ChatGPT Site cũ, không phải
  production Vercel. Đây là cấu hình có thể sinh verification callback sai miền.
- Vercel project hiện không lưu environment variables ở cấp project; deployment đang
  chạy là bản production prebuilt. Cấu hình runtime vì vậy không bền vững cho lần deploy
  tiếp theo và cần được chuẩn hóa trước khi phát hành bản sửa.
- Production `POST /dang-ky` đã được chạy bằng tài khoản thử: UI trả
  “Chưa thể tạo tài khoản”, Auth User không được tạo, nhưng code hiện nuốt provider
  error code và không ghi structured log nên chưa phân biệt được delivery/rate-limit ở
  log Vercel.
- Supabase Auth hiện có 4 user, 1 user chưa xác thực; toàn bộ 4 user đều có profile,
  chứng minh trigger tạo profile đang hoạt động. Có 2 user đã xác thực nhưng chưa có
  membership, cho thấy luồng hiện tại có thể dừng sau xác thực mà chưa hoàn tất Workspace.
- Form đăng ký chưa thu tên Workspace. Ý định onboarding không được lưu server-side;
  callback chỉ tạo session rồi chuyển sang form `/onboarding`. Vì vậy Workspace không
  được provisioning tự động và callback mở ở thiết bị khác không có cơ chế phục hồi
  onboarding intent.
- `create_organization_with_owner` chạy transaction trong PostgreSQL, nhưng callback
  chưa gọi RPC này và chưa có idempotency key/row lock cho registration provisioning.
- Callback đã hỗ trợ cả PKCE `code` và `token_hash`, đồng thời redirect nội bộ đã có
  allowlist; phần còn thiếu là error recovery, provisioning, correlation ID và template
  email dùng token hash cho kiểm thử khác thiết bị.

### Kết quả khắc phục và giới hạn kiểm thử

- Migration `202608030001_auth_onboarding_state_machine.sql` đã được áp dụng production;
  DB lint đạt, chỉ còn một warning có sẵn trong fixture integration không thuộc luồng Auth.
- Bản Auth đã deploy tại `https://biocrm-vn.vercel.app`. Smoke test xác nhận form nhận
  tên workspace, trang chờ email, callback lỗi an toàn và structured log production.
- Lần đăng ký production trả chính xác `over_email_send_rate_limit`; cần cấu hình Custom
  SMTP trong Supabase để phục vụ người dùng thật, không phải thay đổi database/Vercel.
- Lint, typecheck, 140 unit test và production build đã đạt trước vòng tối ưu cuối.
- Test race/idempotency có fixture tự dọn nhưng chưa chạy trên production vì có thao tác
  tạo/xóa Auth User và workspace. Chỉ chạy trên staging riêng hoặc sau phê duyệt rủi ro
  rõ ràng; không coi suite bị skip là bằng chứng production đã qua integration test.
- Bản cuối đã alias tại `https://biocrm-vn.vercel.app`; Vercel remote build đạt. Lint,
  typecheck, 140/140 unit test, local production build và 9/9 public E2E áp dụng trên
  production đạt; 1 ca desktop được skip đúng thiết kế vì chỉ kiểm tra mobile.
- Smoke test phát hiện rồi đã sửa focus bàn phím trên mobile bằng skip link tới nội dung
  Auth. Callback có `next=https://evil.example` vẫn quay về trang lỗi nội bộ, không có
  open redirect.


## Đợt nâng cấp Customer Intelligence & Product Import — 30/07/2026

| Milestone | Trạng thái | Kết quả |
| --- | --- | --- |
| 0 — Audit repository | Hoàn thành | Đã rà soát Git, Next.js/npm, schema và 41 migration, RLS, permission, tenant resolver, Customer, Product, Search, Customer Import và toàn bộ test hiện có. |
| 1 — Tax Code Foundation | Hoàn thành, đã migrate production | Normalizer có cấu trúc, chính sách theo loại khách hàng/workspace, trigger + unique index và validation tại form/server/import đã hoạt động. |
| 2 — Tax Lookup | Hoàn thành, đã migrate production | Provider abstraction, API server-side, timeout/cache/rate limit, tự điền không ghi đè, cảnh báo trùng, manual fallback và audit metadata đã hoạt động. |
| 3 — Duplicate Customer | Hoàn thành, đã migrate production | Exact/potential duplicate, cảnh báo tại form và hồ sơ, override có quyền/lý do/audit, unique index an toàn và race-condition contract đã hoạt động. |
| 4 — Customer Workspace | Hoàn thành, đã migrate production | 10 Quick Actions theo quyền, Customer Context server-side, form khóa khách hàng/liên hệ chính, upload context và audit quick-create đã hoạt động. |
| 5 — Smart Customer Search | Hoàn thành, đã migrate production | Ranking tenant-aware, chuẩn hóa tiếng Việt, component dùng chung, recent result, keyboard UX và chỉ mục tối ưu đã hoạt động. |
| 6 — Customer Mini Card | Hoàn thành | API theo RLS/quyền, trường tài chính có permission riêng, quick actions, cache và UX desktop/mobile đã hoạt động. |
| 7 — Global Search | Hoàn thành, đã migrate production | Dialog Ctrl/Cmd+K, debounce/abort, keyboard navigation, recent search, trang chi tiết và permission server/database đã hoạt động. |
| 8 — Product Import | Hoàn thành, đã migrate production | Wizard Excel/CSV, sheet selection, mapping, strategy, dry-run, tiến độ, lịch sử, file mẫu/lỗi, giá vốn và rollback có snapshot đã hoạt động. |
| 9 — Hardening | Hoàn thành | Đã rà security/RLS/tenant, DB lint, dependency, responsive/accessibility, sửa invitation/mention RPC và mobile overflow; quality gate cuối đạt. |

### Kết quả Milestone 0

- Nhánh làm việc: `main`; worktree sạch trước khi bắt đầu đợt nâng cấp.
- Runtime: Node.js 24, npm, Next.js App Router 16.2.11, React 19, TypeScript strict.
- Database: Supabase PostgreSQL shared-schema multi-tenant; `organization_id` được xác
  định từ authenticated membership, RLS và scoped RPC đã có.
- Customer: CRUD atomic, soft delete, audit, duplicate scoring, merge, import/export
  và rollback khách hàng đã có; MST vẫn là optional và chưa có unique index riêng.
- Product: CRUD/catalog/price list đã có; chưa có Product Import.
- Search: đã có `pg_trgm`, GIN `search_vector`, normalization không dấu và RPC global
  search; UI dùng chung/keyboard workflow chưa hoàn thiện.
- Dữ liệu production được kiểm tra chỉ đọc trước migration: 79 MST đang hoạt động,
  không có nhóm trùng trong cùng workspace.
- Không phát hiện secret được commit vào Git; credential vẫn nằm trong môi trường cục
  bộ/Vercel.

### Kết quả Milestone 1

- `TaxCodeNormalizer` chuẩn hóa Unicode, khoảng trắng, dấu gạch ngang, MST chính và
  mã đơn vị phụ thuộc; lưu đồng thời dạng hiển thị và các cột generated phục vụ tìm
  kiếm.
- MST bắt buộc mặc định với loại khách hàng tổ chức; loại `Cá nhân` dùng chính sách
  riêng và mặc định không bắt buộc.
- Quản trị workspace có thể cấu hình hai chính sách tại màn hình Cấu hình; mutation
  đi qua RPC có permission `organization.manage` và audit log.
- Validation đã áp dụng ở form tạo/sửa, server action, customer import và trigger
  PostgreSQL. API/RPC trực tiếp không thể bỏ qua business rule.
- Partial unique index
  `customers_tax_code_active_unique (organization_id, normalized_tax_code)` chặn
  exact duplicate và race condition, nhưng vẫn cho phép hai tenant dùng cùng MST.
- Migration production đã áp:
  `202607300001_customer_tax_foundation.sql` và
  `202607300002_customer_tax_policy_rpc.sql`.
- Quality gate: lint đạt; typecheck đạt; 114/114 unit test đạt; 11/11 integration
  test Supabase đạt; production build Next.js đạt ngày 30/07/2026.

### Kết quả Milestone 2

- Tra cứu MST đi qua provider abstraction phía server; hỗ trợ provider HTTP JSON hợp
  pháp bằng biến môi trường và mặc định `disabled` để ứng dụng vẫn nhập tay bình thường.
- Endpoint tenant-aware kiểm tra permission `customer.tax_lookup.use`, giới hạn tần
  suất, cache theo workspace/MST/provider và không đưa API key xuống trình duyệt.
- Form tự tra cứu sau debounce hoặc theo nút bấm, chỉ điền các ô đang trống, báo rõ
  trường có xung đột và dẫn tới hồ sơ đã tồn tại nếu phát hiện exact duplicate.
- Customer lưu provider, trạng thái, reference, thời điểm và danh sách trường được
  điền; thao tác được ghi audit. Cache và metadata đều có RLS/permission.
- Không scraping `masothue.com` hoặc nguồn không có hợp đồng; khi provider lỗi, timeout
  hay chưa cấu hình, người dùng tiếp tục nhập thủ công.
- Migration production đã áp dụng:
  `202607300003_customer_tax_lookup.sql`.
- Quality gate tại mốc này: lint đạt; typecheck đạt; 120/120 unit test đạt;
  11/11 integration test Supabase đạt.

### Kết quả Milestone 3

- `DuplicateCustomerService` kiểm tra exact duplicate theo tenant/MST chuẩn hóa trước
  khi lưu; database partial unique index vẫn là lớp bảo vệ cuối cho race condition.
- Scoring potential duplicate hỗ trợ MST chính/chi nhánh, tên có/không dấu, tên viết
  tắt, tên giao dịch, email, điện thoại, website và địa chỉ.
- Form cảnh báo hồ sơ exact duplicate, cho mở hồ sơ hiện hữu; mặc định chặn tạo mới.
- Chỉ user có `customer.duplicate.override` mới thấy luồng tiếp tục tạo; lý do, hồ sơ
  tham chiếu, người duyệt và thời điểm là bắt buộc, được kiểm tra tại RPC và ghi audit.
- Hệ thống không tự merge. Gợi ý potential được lưu vào hàng đợi đối soát để mở, hợp
  nhất có lý do hoặc đánh dấu không trùng.
- Migration production đã áp dụng:
  `202607300004_customer_duplicate_override.sql`.
- Quality gate tại mốc này: lint đạt; typecheck đạt; 122/122 unit test đạt;
  11/11 integration test Supabase đạt, gồm exact duplicate, override và race condition.

### Kết quả Milestone 4

- Customer Detail có khu vực **Thao tác nhanh** responsive với 10 hành động thật:
  liên hệ, cơ hội, báo giá, nhiệm vụ, lịch hẹn, cuộc gọi, email follow-up, phiếu chăm
  sóc, ghi chú và upload tài liệu.
- `CustomerQuickActionService` chỉ trả hành động khi user có cả
  `customer.quick_action.use` và permission module tương ứng; không tạo nút giả hoặc
  nút dẫn tới route chưa tồn tại.
- `CustomerContext` được resolve server-side theo tenant/RLS, gồm khách hàng, owner,
  team, currency, liên hệ chính và địa chỉ mặc định. ID từ URL không được tin trực tiếp.
- Form liên hệ, cơ hội, báo giá và hoạt động tự chọn/khóa khách hàng; liên hệ chính
  được điền sẵn khi có. Upload tài liệu tự chọn hồ sơ khách hàng đúng phạm vi.
- Sau mutation, các đường dẫn Customer Detail liên quan được revalidate; quick-create
  ghi audit `quick_create` với quan hệ entity/customer đã được database xác minh.
- Migration production đã áp dụng:
  `202607300005_customer_quick_actions.sql`.
- Quality gate tại mốc này: lint/typecheck đạt; 125/125 unit test đạt;
  11/11 integration test Supabase đạt, gồm audit Quick Action.

### Kết quả Milestone 5–7

- `CustomerSearch` dùng truy vấn server-side, normalization tiếng Việt không dấu và
  ranking theo mã/MST/liên hệ/tên/owner; đã thay các danh sách khách hàng lớn trong
  liên hệ, cơ hội, báo giá, hoạt động, thanh toán và báo cáo.
- Customer Mini Card hoạt động ở danh sách, ô chọn và tìm kiếm; dữ liệu tài chính
  không được gửi khỏi server nếu thiếu `customer_financial_summary.view`.
- Global Search mở bằng Ctrl/Cmd+K hoặc `/`, có debounce, hủy request cũ, recent
  search riêng trên trình duyệt, phím điều hướng và permission `global_search.use`.
- Migration production đã áp dụng:
  `202607300006_customer_smart_search.sql` và
  `202607300007_global_search_and_mini_card.sql`.
- Quality gate trước build: lint/typecheck đạt; 128/128 unit test đạt;
  12/12 integration test Supabase đạt, gồm tìm tiếng Việt không dấu và tenant isolation.

### Kết quả Milestone 8

- Entry point tại danh mục hàng hóa, file mẫu hai sheet, upload `.xlsx`/`.csv`,
  kiểm tra MIME/signature/dung lượng/workbook và staging nhiều worksheet theo tenant.
- Wizard hỗ trợ chọn sheet, preview, ánh xạ cột Việt/Anh, locale số, bốn chiến
  lược tạo/cập nhật, dry-run và xác nhận rõ trước khi commit.
- Validation bao phủ SKU bắt buộc/unique trong workspace, barcode/part number,
  giá/giá vốn/VAT, trạng thái, hãng/danh mục/đơn vị và cảnh báo giá bán dưới giá vốn.
- Lịch sử import, tiến độ, file lỗi chống spreadsheet injection, audit tải file,
  snapshot cập nhật và rollback có kiểm tra dependency/thay đổi mới hơn đã hoạt động.
- Migration production đã áp dụng:
  `202607300008_product_import.sql`,
  `202607300009_fix_customer_import_counter_conflict.sql` và
  `202607300010_product_import_costs_and_audit.sql`.
- Quality gate trước build: lint/typecheck đạt; 132/132 unit test đạt;
  13/13 integration test Supabase đạt, gồm tạo/cập nhật sản phẩm, giá vốn,
  tenant isolation và rollback snapshot.

### Kết quả Milestone 9

- DB lint phát hiện và đã sửa lỗi tên biến/cột mơ hồ trong chấp nhận lời mời và
  bình luận có nhắc tên; kiểm thử thật xác nhận cả happy path và cross-tenant rejection.
- Rà soát RLS/permission/API xác nhận dữ liệu Customer Search, Mini Card, Global
  Search, Product Import, file mẫu/lỗi và lịch sử đều được bảo vệ tại server/database.
- Header production đạt CSP/HSTS/nosniff/frame denial/referrer/permissions/COOP;
  quét secret không phát hiện credential commit.
- Dependency audit offline cho production báo 0 vulnerability trong advisory
  metadata hiện có. Không gửi inventory dependency ra dịch vụ ngoài.
- Public E2E production đạt 9/9 trường hợp áp dụng trên desktop/mobile; đã sửa
  loading skeleton tràn ngang 14 px và keyboard focus trên iPhone 13.
  Authenticated Playwright vẫn skip khi chưa có credential E2E chuyên dụng.
- Quality gate cuối: lint/typecheck/build đạt; 132/132 unit test đạt;
  15/15 integration test Supabase đạt. Chi tiết tại
  `docs/operations/HARDENING_2026-07-30.md`.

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
