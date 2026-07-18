# Import sản phẩm: trạng thái và cách xử lý hiện tại

## Trạng thái trung thực

Repository có file
`public/templates/product-import-template.xlsx`, schema staging/import dùng
chung và CRUD sản phẩm. Tuy nhiên mã hiện tại **chưa có**:

- route `/app/hang-hoa/import`;
- parser/mapping/dry-run chuyên cho sản phẩm;
- RPC commit/rollback product import;
- báo cáo lỗi import sản phẩm.

Vì vậy file mẫu chỉ là đặc tả dữ liệu tham khảo, chưa phải lời hứa rằng upload
file sẽ tạo sản phẩm. Không nạp file trực tiếp bằng SQL hoặc service role để né
RLS/audit.

## Cách nhập dữ liệu được hỗ trợ

Trong `/app/hang-hoa`, người có `products.write` tạo từng bản ghi qua form. Cấu
hình hãng, danh mục, đơn vị tính và bảng giá trước khi tạo sản phẩm.

Các validation chính của form:

| Trường | Quy tắc |
| --- | --- |
| SKU | bắt buộc, tối đa 80, chuyển uppercase, duy nhất trong tenant khi active |
| Tên | bắt buộc, 2–240 ký tự |
| Hãng/danh mục/đơn vị | phải thuộc cùng tenant và đang hoạt động |
| Giá bán | decimal không âm, tối đa 4 chữ số thập phân |
| Tiền tệ | ISO-4217 dạng 3 chữ uppercase |
| VAT | 0–100 |
| Trạng thái | `active`, `inactive`, `discontinued` |
| Thông số | JSON object hợp lệ |
| Shelf life/lead time | số nguyên không âm |

Archive cần `products.delete`. Chi phí/margin cần permission riêng
`products.cost_read`; không đưa cost vào file trao đổi rộng.

## Khi triển khai product import

Một implementation đạt chuẩn phải tái sử dụng mô hình khách hàng:

1. upload `.xlsx`/`.csv` với kiểm tra magic bytes và giới hạn dòng;
2. staging vào `imports`/`import_rows`, không ghi thẳng `products`;
3. mapping explicit, ít nhất SKU + tên;
4. dry-run kiểm tra SKU trùng, relation cùng tenant, decimal, currency, VAT,
   JSON, status;
5. cấm formula và neutralize spreadsheet injection ở output;
6. RPC commit transactional có permission `products.write`;
7. ghi `import_record_links` và audit;
8. rollback chỉ khi sản phẩm chưa được quote/order/price-list tham chiếu;
9. integration test tenant A không thể map brand/category của tenant B.

Cho đến khi đủ chín bước trên và có UI tương ứng, release note phải tiếp tục ghi
product import là chưa hỗ trợ.
