# Import và export khách hàng

Luồng import hiện có tại `/app/khach-hang/import`. Người dùng cần permission
`customers.import`; lưu bản gốc vào kho tệp còn cần `files.write`.

## Định dạng và giới hạn

- Hỗ trợ `.xlsx` và `.csv` UTF-8.
- Tối đa 10.000 dòng dữ liệu.
- Server Action hiện có giới hạn body 5 MiB; đây là giới hạn thực tế của file
  import dù validator tệp chung cho phép đến 20 MiB.
- CSV dùng dấu phẩy, hỗ trợ ô có dấu ngoặc kép và dấu ngoặc kép escaped.
- XLSX quét tối đa 20 dòng đầu của các worksheet để tìm header có
  `Tên khách hàng`; worksheet đầu tiên phù hợp được dùng.
- Công thức spreadsheet bị từ chối, kể cả giá trị text bắt đầu bằng
  `=`, `+`, `-`, `@` (số điện thoại quốc tế bắt đầu `+` là ngoại lệ có kiểm
  soát).
- File phải qua kiểm tra extension, MIME và magic bytes/ZIP signature.

Tải mẫu thật tại
`public/templates/customer-import-template.xlsx` qua UI hoặc từ thư mục
`public/templates/`.

## Các trường

| Trường đích | Bắt buộc | Ghi chú |
| --- | --- | --- |
| `customerName` | Có | Tên khách hàng, tối đa 255 ký tự |
| `customerCode` | Không | Nếu trống, database cấp số theo sequence |
| `shortName` | Không | Tên viết tắt |
| `customerType` | Không | key hoặc tên loại đang hoạt động trong tenant |
| `taxCode` | Không | 5–32 ký tự chữ/số sau chuẩn hóa |
| `email` | Không | email hợp lệ |
| `phone` | Không | 8–15 chữ số sau chuẩn hóa |
| `website` | Không | HTTP/HTTPS; có thể bỏ scheme |
| `industry`, `source`, `status` | Không | source phải tồn tại trong tenant |
| `estimatedRevenue` | Không | số không âm |
| `employeeCount` | Không | số nguyên không âm |
| `billingAddress`, `shippingAddress` | Không | tạo địa chỉ tương ứng |
| `country` | Không | `VN`, tên Việt Nam, hoặc ISO alpha-2 |
| `province`, `district`, `ward`, `postalCode` | Không | thành phần địa chỉ |
| `tags` | Không | phân tách `;` hoặc `,`; tag chưa tồn tại bị bỏ qua kèm warning |
| `notes` | Không | ghi chú plain text |
| `ownerMembershipId` | Không | UUID membership đang active trong tenant |

Header tiếng Việt trong file mẫu và một số alias tiếng Anh/snake_case được tự
nhận diện. Mỗi cột nguồn và trường đích chỉ được ánh xạ một lần. Bắt buộc ánh xạ
`Tên khách hàng`.

## Quy trình an toàn

1. **Chuẩn bị:** sao lưu dữ liệu nguồn, giữ một khóa đối soát ngoài hệ thống và
   bỏ công thức/macro.
2. **Upload:** chọn file. Hệ thống tạo `imports`, `import_rows` và mapping gợi ý.
3. **Ánh xạ:** kiểm tra từng cột; cột không nhận diện sẽ bị bỏ qua.
4. **Dry-run:** hệ thống chuẩn hóa, validate catalog/membership, kiểm tra trùng
   trong file và so với database.
5. **Xử lý lỗi:** sửa file rồi tạo import mới, hoặc xác nhận riêng từng dòng
   duplicate nếu thực sự muốn tạo bản ghi mới.
6. **Commit:** chỉ dòng `valid` được đưa vào RPC transactional. Mỗi row lưu link
   đến customer đã tạo để hỗ trợ audit/rollback.
7. **Đối soát:** so tổng dòng valid/imported/failed và kiểm tra mẫu ngẫu nhiên
   trong Customer 360.

Không dùng service role để “bỏ qua” lỗi import. Nếu loại khách hàng, nguồn, tag
hoặc người phụ trách chưa tồn tại, cấu hình dữ liệu nền trước rồi dry-run lại.

## Trùng lặp

Dry-run so tax ID, email và phone đã chuẩn hóa:

- trùng trong cùng file là lỗi;
- trùng database được đánh dấu `duplicate`;
- người dùng có thể override một dòng, hành động này được lưu thành warning;
- tax ID/email/phone không có unique constraint toàn tenant vì dữ liệu thực tế
  có thể trùng và cần quy trình review.

Sau import vẫn nên chạy review duplicate trong module khách hàng trước khi hợp
nhất. Merge cần lý do và giữ bản ghi survivor.

## Tệp lỗi

Trang chi tiết import có route tải workbook lỗi:
`/api/customers/import/{import-id}/errors`. Route kiểm tra tenant/permission
trước khi trả file. Không chia sẻ URL như một public link; nó cần cookie phiên
hợp lệ.

## Rollback

Rollback gọi `rollback_customer_import` và bắt buộc có lý do. Chỉ các customer
được tạo bởi import tương ứng và chưa phát sinh liên kết nghiệp vụ chặn xóa mới
được rollback an toàn. Nếu RPC trả `blocked`, không xóa tay:

1. đọc `detail`;
2. xác định đơn hàng/cơ hội/hoạt động hoặc thay đổi sau import;
3. chọn archive/merge hoặc sửa nghiệp vụ theo quy trình;
4. ghi nhận quyết định trong audit.

Rollback là thao tác dữ liệu, không xóa lịch sử import/audit.

## Export

`/api/customers/export` hỗ trợ CSV và XLSX, giữ các filter danh sách. Yêu cầu:

- permission `customers.export`;
- lý do tối thiểu 3 ký tự;
- rate limit 10 lần/60 giây theo tenant + user;
- sự kiện audit `customer_export`.

Giá trị có nguy cơ spreadsheet formula được thêm dấu `'` khi export. Response
dùng `Cache-Control: private, no-store`. File export vẫn là dữ liệu nhạy cảm:
lưu ở nơi được kiểm soát và xóa theo retention policy.
