# Hướng dẫn quản trị workspace

Khu vực `/app/quan-tri` hiển thị theo permission. Owner không nên dùng tài khoản
quyền cao cho công việc hàng ngày; hãy tạo role tối thiểu cần thiết cho từng
nhóm.

## Checklist khởi tạo

1. Hoàn tất tên pháp lý, mã số thuế, địa chỉ, email/điện thoại và múi giờ.
2. Đặt locale, tiền tệ, VAT mặc định và prefix số chứng từ.
3. Upload logo/favicon đúng tenant; kiểm tra bản PDF/chứng từ có branding.
4. Tạo phòng ban và đội bán hàng.
5. Review role mặc định, data scope và permission chi phí/tài chính.
6. Mời từng thành viên bằng email đúng; chọn role, team và scope trước khi gửi.
7. Cấu hình pipeline, loại khách hàng, nguồn, tag, hãng, danh mục, đơn vị tính.
8. Cấu hình custom field cần thiết trước khi import dữ liệu lớn.
9. Review gói/entitlement/feature flag; giữ billing/AI tắt nếu chưa được duyệt.
10. Chạy thử với hai user có scope khác nhau và kiểm tra audit.

## Doanh nghiệp và branding

Trang `/app/quan-tri/cau-hinh` dùng RPC `update_organization_profile`; client
không update trực tiếp organization/settings.

Các nhóm cấu hình gồm:

- tên workspace, tên pháp lý, ngành;
- tax/contact/address;
- locale, currency, timezone, VAT;
- màu thương hiệu, logo, favicon;
- prefix customer/opportunity/quotation/order;
- PDF template và sender name khi field tương ứng được UI hỗ trợ.

Logo/favicon tối đa 2 MiB, chỉ nhận định dạng ảnh được validator cho phép. Bucket
branding là public, vì vậy không upload tài liệu chứa dữ liệu cá nhân hoặc bí
mật. Khi thay asset, xác nhận URL mới hoạt động rồi mới dọn object cũ.

Đổi currency sau khi đã có chứng từ không tự quy đổi lịch sử. Nếu nghiệp vụ đa
tiền tệ phát sinh, phải giữ currency trên từng quote/order/payment và có chính
sách tỷ giá riêng.

## Thành viên, đội và lời mời

Trang `/app/quan-tri/thanh-vien` cần `members.read`; thao tác cần
`members.manage`.

- `own`: chỉ bản ghi membership đó phụ trách.
- `team`: bản ghi do user phụ trách hoặc thuộc team mà user là thành viên.
- `all` trong database (`organization` ở lớp TypeScript): toàn workspace.

Team visibility chỉ theo membership explicit, không tự mở rộng theo cây phòng
ban. Khi chuyển nhân viên:

1. chuyển owner của customer/opportunity/activity quan trọng;
2. bỏ khỏi team cũ, thêm vào team mới;
3. đổi role/scope;
4. kiểm tra hàng đợi duyệt và công việc mở;
5. sau cùng mới `suspended`.

Không xóa Auth user để thu hồi quyền tenant. Suspension membership bảo toàn audit
và lịch sử.

Lời mời chỉ lưu SHA-256 token. Token phải đúng email, còn hạn và status pending.
Nếu gửi nhầm, revoke rồi tạo lời mời mới; không chuyển tiếp URL token.

## Vai trò và permission

Trang `/app/quan-tri/phan-quyen` thay toàn bộ permission của role bằng RPC
transactional. Owner role hệ thống không được sửa. Các role onboarding mặc định:

- Owner: toàn bộ permission;
- Admin: gần toàn bộ, không có `billing.manage`;
- Sales Manager: customer/contact/activity/opportunity/quote/order/report theo
  scope team, có approval và export;
- Sales Representative: CRUD bán hàng theo scope own, không approval/cost;
- Accountant: read thương mại, quản lý payment, report/export;
- Warehouse/Operations: product/order/delivery/file;
- Viewer: read cơ bản theo scope own.

Danh sách này là baseline tại thời điểm tạo tenant; role của tenant cũ không tự
nhận permission mới nếu migration không có backfill. Sau mỗi release thêm
permission, review từng role hiện hữu.

Không chỉ dựa vào tên role. UI/server/RLS đều dùng permission key. Xem
[PERMISSIONS.md](../security/PERMISSIONS.md).

## Trường tùy chỉnh

Trang `/app/quan-tri/truong-tuy-chinh` cần `settings.manage`. Entity hỗ trợ:
customer, contact, opportunity, product, quotation và order. Kiểu dữ liệu gồm
text, textarea, number, currency, percentage, date, datetime, boolean, select,
multi-select, email, phone và URL.

Trước khi đánh dấu required:

1. kiểm tra các bản ghi cũ đã có giá trị;
2. chuẩn hóa options của select;
3. không đổi ý nghĩa key sau khi đã tích hợp/report;
4. archive definition thay vì tái sử dụng key cho dữ liệu khác.

Custom field không thay thế column chuẩn cho dữ liệu cần constraint, join hoặc
tính toán tài chính.

## Gói, usage và feature flag

Trang `/app/quan-tri/goi-dich-vu`:

- `billing.read` xem plan/subscription/entitlement/usage;
- `billing.manage` đổi feature flag và mở checkout/portal khi Stripe bật.

Feature flag là kill switch, không phải cách cấp thêm entitlement. Giữ billing
disabled đến khi Stripe test-mode checkout, portal, webhook/replay và price map
đã được vận hành phê duyệt. Xem
[BILLING_AND_AI.md](../integrations/BILLING_AND_AI.md).

## Nhật ký audit

Trang `/app/quan-tri/nhat-ky` cần `audit.read`. Khi điều tra:

1. lọc organization, actor, action, entity và khoảng thời gian;
2. ghi lại correlation/request context nếu có;
3. phân biệt row trigger với explicit server event;
4. không sửa/xóa audit row;
5. export nhạy cảm phải có lý do và retention.

PostgreSQL row trigger không tự audit mọi `SELECT`. Support read, export, login
và AI cần explicit event ở server. Việc không thấy row-change không chứng minh
không có truy cập đọc.

## Platform Admin

`/platform` chỉ dành cho `profiles.platform_role = super_admin`. Mặc định chỉ
hiển thị metadata tenant, plan, trạng thái, số user và usage aggregate. Platform
role không bypass business RLS.

Đọc dữ liệu tenant để support cần `support_access_grants`:

- tenant admin phê duyệt;
- có lý do;
- read-only;
- chưa revoke, đúng thời gian, tối đa 30 ngày;
- có audit tương ứng.

Không tự cấp support access chỉ vì cần xử lý ticket. Đổi trạng thái tenant qua
RPC platform và bắt buộc lý do; tenant `closed` không mở lại qua RPC hiện tại.

## Kiểm tra định kỳ

Hàng tháng hoặc sau release:

- membership inactive/suspended và lời mời hết hạn;
- role có permission quá rộng;
- support grant còn hiệu lực;
- usage/entitlement/feature flag;
- audit event bất thường và export số lượng lớn;
- attachment pending/orphan và dung lượng;
- activity/receivable quá hạn;
- backup restore drill;
- secret/key cần rotate;
- migration/RLS integration test trên staging.
