# Customer Workspace và Customer Context

## Thao tác nhanh

Customer Detail hiển thị các hành động mà user thực sự có quyền dùng:

- tạo liên hệ, cơ hội, báo giá;
- nhiệm vụ, lịch hẹn, cuộc gọi, email follow-up, phiếu chăm sóc;
- thêm ghi chú và upload tài liệu.

Hệ thống không hiển thị hành động cho module chưa có form tạo độc lập. Mỗi hành động
cần `customer.quick_action.use` và permission ghi của module tương ứng.

## Customer Context

ID khách hàng trên query string chỉ là gợi ý đầu vào. Server resolve lại trong
workspace hiện tại qua RLS và tạo context gồm:

- customer ID/name;
- primary contact;
- billing/shipping address mặc định;
- owner, team;
- currency và organization server-side.

Nếu ID không thuộc phạm vi được xem, form từ chối context và quay về danh sách. Khi
context hợp lệ, trường khách hàng được chọn sẵn và khóa để tránh đổi nhầm; server
action vẫn xác minh quan hệ qua RLS/RPC.

## Sau khi tạo

Contact, Opportunity, Quotation và Activity revalidate Customer Detail tương ứng.
Database RPC `record_customer_quick_action` kiểm tra permission, quyền đọc khách hàng
và quan hệ entity/customer trước khi ghi audit `quick_create`.

Upload tài liệu chỉ chọn sẵn target nếu target đó nằm trong danh sách upload được phép
của user.
