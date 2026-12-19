# BioCRM · Bản trình diễn

Mở https://biocrm-vn.vercel.app/demo trên máy tính hoặc điện thoại. Trang /dang-nhap dẫn vào hệ thống chính.

## Trình diễn trong 45 giây

1. Chọn Khôi phục mẫu. Doanh số ban đầu là 324 triệu đồng.
2. Bấm Đến hạn để tìm các cơ hội cần liên hệ. Bấm lần nữa để xem tất cả.
3. Kéo Máy ly tâm lạnh từ Tiếp cận sang Đã thắng. Trên điện thoại, mở thẻ, thay Giai đoạn rồi bấm Lưu cơ hội.
4. Doanh số tăng thêm 85 triệu, lên 409 triệu đồng. Giá trị đang mở và dự báo cũng thay đổi.
5. Gõ "gen viet" vào ô tìm kiếm, mở thẻ của Trung tâm Gen Việt rồi chọn In báo giá. Có thể lưu PDF trong hộp thoại in.
6. Dùng Khôi phục mẫu để chuẩn bị lượt tiếp theo.

Dự báo cộng giá trị các cơ hội đang mở nhân với xác suất 20%, 50% và 80% tương ứng từng cột. Doanh số đã chốt tính riêng. Các tỷ lệ này là giả định minh họa.

## Phạm vi

Trang /demo dùng dữ liệu hư cấu, lưu cục bộ bằng localStorage trên từng trình duyệt. Không nhập thông tin thật. Thao tác trên trang này không tạo giao dịch, gửi email hay sửa cơ sở dữ liệu của doanh nghiệp. Báo giá demo chỉ để minh họa. Các chức năng nhiều người dùng nằm trong /app và cần cấu hình Supabase như hướng dẫn trong README.md.

## Chạy từ mã nguồn

Dùng Node.js 24, giải nén ZIP vào thư mục ngắn, mở terminal tại thư mục có package.json rồi chạy `npm ci` và `npm run dev`. Mở http://localhost:3000/demo. Bản demo không cần khóa dịch vụ.

Chạy `npm run quality` để kiểm tra mã và build. Cài Chromium bằng `npx playwright install chromium` rồi chạy `npx playwright test demo.spec.ts public.spec.ts --workers=2` để kiểm tra trên desktop và mobile.

Mã nguồn dựa trên hth220601/CRM tại 3e8dbdc. Thay đổi nằm trong app/demo, src/components/auth/login-form.tsx, src/lib/supabase/proxy.ts và bộ test. Bản ZIP không chứa .env.local, thư mục .vercel hay các gói đã cài. Khi thi, hãy công bố phần tái sử dụng theo thể lệ của ban tổ chức.
