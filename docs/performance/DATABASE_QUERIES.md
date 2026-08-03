# Nguyên tắc truy vấn dữ liệu

- Mọi query nghiệp vụ phải khóa `organization_id` từ tenant context và để RLS là lớp
  bảo vệ cuối.
- Trang danh sách dùng phân trang, select cột cần thiết và sort ổn định; không tải toàn
  bộ bảng về trình duyệt.
- Các query độc lập được chạy song song; dữ liệu của tab ẩn không được tải trước nếu
  không cần cho UI.
- `resolveTenantSession` dùng request-scoped cache để metadata/layout/page không lặp
  auth và membership query trong cùng render.
- Chỉ tạo index khi query production/staging đã có plan chứng minh scan/sort là nút
  thắt. Mọi index/schema thay đổi qua migration mới.
- File Excel/PDF được xử lý ở server route, không đưa thư viện nặng vào client bundle.
