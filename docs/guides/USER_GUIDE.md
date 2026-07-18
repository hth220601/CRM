# Hướng dẫn người dùng BioCRM

## Đăng nhập và workspace

Đăng nhập tại `/dang-nhap` bằng mật khẩu hoặc magic link. Sau đăng ký, hoàn tất
`/onboarding` để tạo workspace đầu tiên. Nếu nhận lời mời, mở đúng link bằng tài
khoản có email trùng lời mời.

Một tài khoản có thể thuộc nhiều workspace. Bộ chọn workspace chỉ hiển thị
membership đang hoạt động. Khi chuyển workspace, luôn kiểm tra tên/logo trên
thanh điều hướng trước khi nhập dữ liệu.

Nếu menu không xuất hiện hoặc danh sách rỗng, có thể do role/data scope chứ
không phải mất dữ liệu. Không nhờ admin dùng service role để truy cập thay; hãy
review membership, team và permission.

## Tổng quan và bàn làm việc

- `/app`: KPI và biểu đồ theo khoảng thời gian trong phạm vi được phép.
- `/app/ban-lam-viec`: việc đến hạn/quá hạn và quick action.
- `/app/lich`: lịch activity.
- Tìm kiếm toàn cục dùng customer/contact/opportunity/quotation/order mà bạn có
  quyền đọc; query phải có ít nhất 2 ký tự.

KPI chỉ phản ánh dữ liệu đã ghi nhận trong hệ thống, không phải forecast kế toán
nếu chưa có revenue/payment event.

## Khách hàng và liên hệ

Tại `/app/khach-hang`:

1. dùng filter/search thay vì tải toàn bộ;
2. tạo customer với owner/team đúng;
3. thêm địa chỉ và liên hệ chính;
4. cập nhật activity, note/comment và custom field trong Customer 360;
5. review gợi ý trùng trước khi tạo thêm hoặc merge;
6. archive thay vì xóa lịch sử.

Merge customer là thao tác nhạy cảm: chọn rõ survivor, review từng giá trị và
nhập lý do. Không merge chỉ vì tên gần giống; đối chiếu tax ID, email, phone và
lịch sử giao dịch.

Import/export: xem [IMPORT_CUSTOMERS.md](../data/IMPORT_CUSTOMERS.md). File
export có dữ liệu cá nhân/doanh nghiệp; không gửi qua kênh không được phê duyệt.

## Cơ hội và hoạt động

Tạo cơ hội ở `/app/co-hoi/new`, chọn customer, pipeline/stage, giá trị dự kiến,
ngày chốt, owner và team. Kéo Kanban/chuyển stage dùng RPC có lịch sử:

- Won/Lost cần lý do phù hợp;
- cập nhật next action và expected close date khi tình hình thay đổi;
- không đẩy stage chỉ để làm đẹp báo cáo.

Hoạt động tại `/app/hoat-dong` gồm task, call, meeting, follow-up, visit, demo,
gửi mẫu, chăm sóc, nhắc thanh toán/giao hàng. Gán owner/assignee, due date và
liên kết customer/contact/opportunity. Hoàn tất hoặc dời lịch kèm ngữ cảnh thay
vì xóa.

## Hàng hóa

`/app/hang-hoa` quản lý sản phẩm, hãng, danh mục, đơn vị và bảng giá. SKU là duy
nhất theo tenant cho bản ghi đang hoạt động. Giá/currency/VAT phải được kiểm tra
trước khi dùng trong báo giá.

Không có product import end-to-end trong phiên bản hiện tại; xem
[IMPORT_PRODUCTS.md](../data/IMPORT_PRODUCTS.md).

## Báo giá, đơn hàng và thanh toán

Các menu này chỉ hiện khi commit đang chạy có UI tương ứng và user có permission.
Luồng chuẩn ở tầng database:

1. tạo báo giá với customer, item, điều khoản và hạn hiệu lực;
2. hệ thống snapshot item/cost và finalize version;
3. submit; nếu rule áp dụng thì chờ approver;
4. approve/reject bằng request, không sửa status trực tiếp;
5. chuyển báo giá approved thành order đúng một lần;
6. cập nhật giao hàng theo order;
7. ghi payment bằng `post_payment`, phân bổ vào receivable;
8. đối soát số tiền, currency, reference và ngày nhận.

Không sửa trực tiếp tổng tiền, cost snapshot, order item đã confirm hoặc payment
đã post. Nếu UI của một bước chưa có, không dùng SQL/service role như giải pháp
tạm thời; ghi nhận giới hạn release.

## Tệp và tài liệu

Tại `/app/tep`, file được upload trực tiếp bằng signed URL rồi server xác minh.
Hỗ trợ PDF, DOCX, XLSX, CSV, TXT, JPG/JPEG, PNG, WebP; tối đa 20 MiB. File thực
thi/script bị chặn.

- Chọn đúng entity và category để RLS kế thừa quyền.
- Download tạo signed URL ngắn hạn, không bookmark/chia sẻ.
- Delete cần lý do và là soft delete/audit.
- Logo/favicon phải đi qua trang cấu hình, không upload vào kho tài liệu.

## Trợ lý AI

`/app/tro-ly-ai` chỉ hoạt động khi server, plan, feature flag và `ai.use` đều
cho phép. Kết quả là gợi ý:

- kiểm tra số liệu và entity nguồn;
- sửa bản nháp email trước khi gửi;
- không coi output là tư vấn pháp lý/tài chính/y tế;
- không đưa secret hoặc dữ liệu ngoài phạm vi cần thiết vào instruction;
- nếu output sai, không áp dụng và báo admin với run ID.

Hệ thống hiện không tự tạo activity, đổi stage, gửi email hoặc post payment.

## Cài đặt cá nhân và thông báo

`/app/cai-dat-ca-nhan` đổi tên hiển thị, múi giờ và preference theo workspace.
In-app mặc định bật, email mặc định tắt khi chưa có row.

Email event chỉ được gửi khi admin cấu hình Resend và scheduler notification.
Với provider `supabase`, lời mời/magic link hoạt động nhưng email giao dịch khác
không được hỗ trợ. Thông báo in-app có thể được đánh dấu từng cái hoặc tất cả là
đã đọc.

## Khi gặp lỗi

- Chụp thời điểm, URL, thao tác và thông báo lỗi; không chụp secret/token.
- Thử lại một lần sau khi refresh phiên; không bấm submit nhiều lần với payment
  hoặc import.
- Kiểm tra đúng workspace và filter.
- Gửi admin entity ID/run ID/import ID, không gửi toàn bộ file dữ liệu nếu không
  cần.
- Với nghi ngờ lộ dữ liệu tenant, dừng thao tác và theo
  [SECURITY.md](../../SECURITY.md).
