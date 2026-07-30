# Phát hiện khách hàng trùng

## Exact duplicate

Exact duplicate là hai khách hàng chưa xóa trong cùng workspace có
`normalized_tax_code` giống nhau. BioCRM kiểm tra trước khi lưu và dùng partial unique
index tại PostgreSQL làm lớp bảo vệ cuối cho hai request đồng thời. Workspace khác vẫn
có thể dùng cùng MST.

Mặc định hệ thống chặn tạo và hiển thị hồ sơ hiện có. Lỗi database được chuyển thành
thông báo nghiệp vụ, không trả raw SQL cho người dùng.

## Potential duplicate

Điểm tin cậy được tính ở server từ các tín hiệu:

- cùng MST chính nhưng khác mã chi nhánh;
- tên doanh nghiệp có/không dấu hoặc gần giống;
- tên viết tắt, tên giao dịch;
- email, điện thoại, website domain;
- địa chỉ gần giống.

BioCRM không tự động merge. Các cặp đủ điểm được lưu vào `duplicate_candidates` để
người dùng mở so sánh, hợp nhất có lý do hoặc đánh dấu không trùng.

## Override

Chỉ user có `customer.duplicate.override` được tiếp tục tạo exact duplicate. Họ phải
chọn đúng hồ sơ tham chiếu và nhập lý do từ 3–500 ký tự. Database kiểm tra lại
permission, MST tham chiếu và lý do; hồ sơ lưu:

- `duplicate_reference_id`;
- `duplicate_override_reason`;
- `duplicate_override_by`;
- `duplicate_override_at`.

Audit log ghi hành động `duplicate_override`. Không thể giả lập quyền chỉ bằng cách
thêm field ở trình duyệt.

Quyền `customer.duplicate.view` kiểm soát tab đối soát. Vai trò tùy chỉnh phải được
quản trị viên cấp quyền chủ động; hệ thống không tự động mở rộng quyền cho vai trò mới.
