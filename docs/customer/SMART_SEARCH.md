# Tìm kiếm khách hàng thông minh

## Phạm vi

`CustomerSearch` là ô chọn khách hàng dùng chung cho liên hệ, cơ hội, báo giá,
hoạt động, thanh toán và bộ lọc báo cáo. Dữ liệu luôn được tìm ở server, giới hạn
20 kết quả và tuân thủ RLS, workspace, permission cùng data scope hiện tại.

## Cách xếp hạng

Thứ tự ưu tiên gồm mã khách hàng, MST, điện thoại, email, tên chính xác, tiền tố,
từ khóa không dấu, độ tương đồng tên và khách hàng do người dùng phụ trách.
Chuỗi tìm kiếm được chuẩn hóa Unicode, bỏ dấu, quy về chữ thường và chuẩn hóa
khoảng trắng. Điện thoại được so sánh bằng chữ số.

## Trải nghiệm và hiệu năng

- Debounce 300 ms, hủy yêu cầu cũ và không tải toàn bộ danh sách về trình duyệt.
- Hỗ trợ phím mũi tên, Home, End, Enter và Escape.
- Khi chưa nhập từ khóa, API trả các hồ sơ gần đây trong phạm vi được xem.
- Các cột tìm kiếm được tạo sẵn và có chỉ mục tenant-aware/trigram.
- Thẻ hồ sơ nhanh được dùng ngay trong danh sách kết quả.

Migration: `202607300006_customer_smart_search.sql`.
