# Nhập sản phẩm từ Excel / CSV

## Quy trình

Người dùng có `product.import` mở **Hàng hóa → Nhập sản phẩm từ Excel**:

1. Tải `.xlsx` hoặc `.csv` (tối đa 20 MB, 10.000 dòng).
2. Chọn worksheet và xem trước dữ liệu.
3. Kiểm tra/điều chỉnh ánh xạ cột.
4. Chọn chiến lược và locale số của tệp.
5. Chạy dry-run, xem lỗi/cảnh báo và xác nhận import.
6. Theo dõi kết quả, tải file lỗi hoặc rollback nếu đủ điều kiện.

File mẫu có sheet **Hướng dẫn** và **Sản phẩm**, chỉ chứa dữ liệu hư cấu.

## Chiến lược

- `create_only`: chỉ tạo mới; SKU đã có là lỗi.
- `skip_existing`: bỏ qua SKU đã tồn tại.
- `update_existing`: cập nhật sản phẩm theo SKU; cần `product.import.update`.
- `update_empty`: chỉ điền các trường đang trống; cần `product.import.update`.

SKU được chuẩn hóa và unique theo workspace, không unique toàn hệ thống. Dry-run
đối chiếu thêm barcode và part number nhưng không tự hợp nhất chỉ vì tên giống.
Hãng/danh mục mới chỉ được tạo khi vai trò có permission tương ứng.

## Giá, thuế và dữ liệu mở rộng

Giá được parse theo locale người dùng chọn và truyền dưới dạng decimal string.
Các định dạng `1500000`, `1.500.000`, `1,500,000` được nhận diện rõ ràng; trường
hợp mơ hồ bị từ chối. Giá âm là lỗi, giá bán thấp hơn giá vốn là cảnh báo.
VAT chấp nhận `10`, `10%` và `0.1` theo quy tắc quy về phần trăm.

Giá vốn được ghi vào lịch sử `product_costs`. Tên tiếng Anh, model, xuất xứ và
tags được lưu trong specifications khi schema sản phẩm không có cột riêng.

## An toàn và rollback

Tệp được kiểm tra MIME, extension, magic bytes, dung lượng, workbook hỏng/mật
khẩu, số sheet, số dòng và công thức spreadsheet. Staging, lịch sử và file lỗi
đều chịu RLS theo workspace.

Rollback khôi phục snapshot của dòng cập nhật và lưu trữ mềm dòng tạo mới. Dòng
đã có cơ hội/báo giá/đơn hàng tham chiếu hoặc bị người dùng sửa sau import sẽ bị
chặn thay vì ghi đè im lặng. Giá vốn cũng chỉ được khôi phục nếu chưa bị thay đổi
sau import. Commit, rollback và tải file lỗi đều có audit.

Migrations:

- `202607300008_product_import.sql`
- `202607300009_fix_customer_import_counter_conflict.sql`
- `202607300010_product_import_costs_and_audit.sql`
