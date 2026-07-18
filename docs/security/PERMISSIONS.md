# Permission và vai trò

Permission key được seed global; role và role-permission là dữ liệu theo tenant.
Authorization luôn là tổ hợp:

```text
active membership
+ organization status hợp lệ
+ permission key
+ data scope/entity relationship
+ entitlement/feature flag khi áp dụng
```

Tên role không được hard-code làm quyền.

## Danh mục permission

| Nhóm | Permission | Ý nghĩa |
| --- | --- | --- |
| Workspace | `organization.read` | xem metadata/cấu hình |
| Workspace | `organization.manage` | sửa cấu hình/branding |
| Thành viên | `members.read` | xem member/team/role |
| Thành viên | `members.manage` | mời, đổi role/scope/team |
| Billing | `billing.read` | xem plan/subscription/usage |
| Billing | `billing.manage` | feature flag, Stripe checkout và Billing Portal |
| Khách hàng | `customers.read` | đọc theo scope |
| Khách hàng | `customers.write` | tạo/sửa theo scope |
| Khách hàng | `customers.delete` | archive/restore |
| Khách hàng | `customers.import` | import, commit, rollback |
| Khách hàng | `customers.export` | export |
| Liên hệ | `contacts.read` | đọc theo scope |
| Liên hệ | `contacts.write` | tạo/sửa |
| Liên hệ | `contacts.delete` | archive/restore |
| Hoạt động | `activities.read` | đọc work/activity |
| Hoạt động | `activities.write` | tạo/sửa/hoàn tất |
| Cơ hội | `opportunities.read` | đọc pipeline |
| Cơ hội | `opportunities.write` | tạo/sửa/chuyển stage |
| Cơ hội | `opportunities.delete` | archive |
| Hàng hóa | `products.read` | đọc catalog/price list |
| Hàng hóa | `products.write` | quản lý catalog/price list |
| Hàng hóa | `products.delete` | archive/restore |
| Hàng hóa | `products.cost_read` | đọc cost/margin hạn chế |
| Báo giá | `quotations.read` | đọc theo scope |
| Báo giá | `quotations.write` | tạo/revise/submit |
| Báo giá | `quotations.approve` | approve/reject |
| Báo giá | `quotations.export` | PDF/export/send workflow |
| Đơn hàng | `orders.read` | đọc theo scope |
| Đơn hàng | `orders.write` | tạo/chuyển/update vận hành |
| Giao hàng | `deliveries.read` | xem giao hàng |
| Giao hàng | `deliveries.write` | thực hiện giao hàng |
| Thanh toán | `payments.read` | xem công nợ/payment |
| Thanh toán | `payments.write` | post/reconcile payment |
| Báo cáo | `reports.read` | dashboard/report theo scope |
| Báo cáo | `reports.export` | xuất báo cáo |
| Báo cáo | `reports.share` | share saved report view |
| Mục tiêu | `targets.write` | tạo/sửa sales target |
| Tệp | `files.read` | xem/tải file theo entity |
| Tệp | `files.write` | upload/delete file |
| Cấu hình | `settings.read` | xem pipeline/custom field/catalog cấu hình |
| Cấu hình | `settings.manage` | quản lý cấu hình dùng chung |
| Audit | `audit.read` | xem nhật ký tenant |
| AI | `ai.use` | dùng AI nếu entitlement bật |

## Data scope

| Database | TypeScript/UI | Quyền truy cập |
| --- | --- | --- |
| `own` | `own` | row do membership sở hữu |
| `team` | `team` | own hoặc team membership explicit |
| `all` | `organization` / “Toàn công ty” | toàn tenant |

Scope không cấp permission mới. User có `all` nhưng thiếu `payments.read` vẫn
không thấy payment. User có `customers.read` nhưng scope `own` không thấy customer
người khác.

## Role mặc định khi tạo tenant

| Role | Scope mặc định | Trọng tâm |
| --- | --- | --- |
| Owner | `all` | mọi permission, role hệ thống bất biến |
| Admin | `all` | mọi permission trừ `billing.manage` |
| Sales Manager | `team` | CRM/sales/report/export/approval, không payment/cost |
| Sales Representative | `own` | CRUD sales cá nhân, không approval/export report/cost |
| Accountant | `all` | read thương mại, payment write, report/export |
| Warehouse / Operations | `all` | product/order/delivery/file |
| Viewer | `own` | read cơ bản |

Đây là mapping lúc onboarding. Khi migration thêm permission, tenant đã tồn tại
cần backfill/review rõ ràng; không giả định role tự được cập nhật.

## Các tổ hợp nhạy cảm

- `members.manage` + `all`: có thể mở rộng quyền người khác; audit bắt buộc.
- `products.cost_read`: lộ cost/margin, không gán mặc định cho sales.
- `quotations.approve`: tách khỏi người lập báo giá khi quy mô yêu cầu.
- `payments.write`: không gán cho role chỉ bán hàng.
- `reports.export`/`customers.export`: có thể tạo file dữ liệu lớn; cần lý do,
  rate limit, audit và retention.
- `organization.manage`: có thể đổi branding/thông tin pháp lý.
- `billing.manage`: không đồng nghĩa platform billing admin.
- `ai.use`: còn cần server config + plan entitlement + tenant flag.

## Quản trị thay đổi

`set_role_permissions(organization_id, role_id, permission_keys[])` thay toàn bộ
set trong một transaction. Trước khi lưu:

1. xuất/chụp permission hiện tại để review;
2. xác nhận không bỏ quyền cần cho owner/admin recovery;
3. áp dụng role thử nghiệm;
4. đăng nhập bằng user thử để kiểm tra menu, server action và RLS;
5. review audit;
6. cập nhật runbook nếu thay separation of duties.

Không insert trực tiếp `role_permissions` từ browser.

## Test permission

Mỗi feature cần ít nhất:

- có permission + đúng scope → thành công;
- thiếu permission → UI ẩn và server/database từ chối;
- đúng permission nhưng ngoài scope → không thấy/không sửa;
- UUID tenant khác → từ chối;
- support access → read được trong thời hạn, write bị từ chối;
- suspended membership/tenant → từ chối;
- service role chỉ trong workflow tin cậy có tenant validation.
