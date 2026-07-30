# Thẻ hồ sơ khách hàng nhanh

Thẻ hồ sơ nhanh xuất hiện tại danh sách khách hàng, ô chọn khách hàng, tìm kiếm
toàn hệ thống và trang kết quả tìm kiếm. Desktop mở sau khi rê chuột 400 ms hoặc
focus; mobile mở bằng chạm và hiển thị dạng thẻ cố định ở cạnh dưới.

API chỉ trả khách hàng mà phiên hiện tại được phép xem. Tóm tắt tài chính chỉ
được đưa vào phản hồi khi người dùng có permission
`customer_financial_summary.view`; việc ẩn trường không chỉ thực hiện bằng CSS.
Các thao tác nhanh tiếp tục được lọc tại server theo permission của từng module.

Dữ liệu đã tải được cache trong phiên trình duyệt theo ID khách hàng. Thẻ có trạng
thái tải, lỗi, nút đóng và hỗ trợ Escape.
