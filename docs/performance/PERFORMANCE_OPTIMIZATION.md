# Tối ưu hiệu năng

## Thay đổi đã thực hiện

- Recharts ở Dashboard và Báo cáo được tách dynamic chunk, chỉ tải khi phần biểu đồ
  được render; skeleton giữ kích thước để hạn chế layout shift.
- Dashboard giảm từ 1,114.7 xuống 735.5 KiB (−379.2 KiB, khoảng 34%).
- Báo cáo giảm từ 1,132.2 xuống 754.3 KiB (−377.9 KiB, khoảng 33%).
- Tenant layout tái sử dụng settings đã nằm trong request-scoped cached context, loại
  hai query lặp cho favicon và primary color.
- Customer Detail chỉ tải quan hệ của tab đang mở: overview/contacts/opportunities/
  activities/quotations/orders/finance/files/notes. Tab custom/duplicates chỉ gọi dịch
  vụ riêng khi thực sự mở.

## Giới hạn và bước đo tiếp

Dashboard hiện tổng hợp nhiều nhóm truy vấn song song nhưng một số báo cáo vẫn phân
trang toàn bộ hàng rồi tổng hợp ở Node. Chỉ thay bằng RPC/materialized aggregate sau
khi có EXPLAIN ANALYZE và dữ liệu staging đại diện; không thêm index theo phỏng đoán.

Sau khi có staging, đo p50/p95 cho Dashboard, Customer List/Detail, Quote, Order,
Reports và Import; kiểm tra Web Vitals trên mobile; lưu query plan trước/sau cho mọi
index hoặc RPC mới.
