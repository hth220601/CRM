# Tìm kiếm toàn hệ thống

Tìm kiếm nhanh mở bằng `Ctrl/Cmd + K` hoặc phím `/` khi con trỏ không nằm trong
ô nhập liệu. Dialog tìm trên khách hàng, liên hệ, hàng hóa, cơ hội, báo giá và đơn
hàng; có điều hướng bàn phím, giới hạn kết quả và liên kết sang trang chi tiết.

Endpoint và RPC đều kiểm tra `global_search.use`. Kết quả tiếp tục chịu RLS,
workspace, permission xem module và data scope. Bản ghi đã xóa mềm không được
trả về. Lịch sử năm từ khóa gần nhất chỉ được lưu trong trình duyệt của người dùng
và không dùng chung giữa các tài khoản/trình duyệt.

Owner và Admin hiện hữu được cấp permission mới khi migration chạy. Vai trò tùy
chỉnh cần quản trị viên chủ động cấp quyền để tránh mở rộng dữ liệu ngoài ý muốn.

Migration: `202607300007_global_search_and_mini_card.sql`.
