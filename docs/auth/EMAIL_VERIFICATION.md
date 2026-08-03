# Xác thực email

## Cấu hình bắt buộc

Trong Supabase Authentication:

1. đặt Site URL là origin production, hiện tại `https://biocrm-vn.vercel.app`;
2. cho phép redirect `https://biocrm-vn.vercel.app/auth/callback`;
3. local dùng `http://localhost:3000/auth/callback`;
4. bật Confirm email;
5. production phải cấu hình Custom SMTP với domain gửi đã xác minh.

Mẫu email nên dùng đường dẫn do Supabase cung cấp. Callback của ứng dụng hỗ trợ cả
PKCE `code` và `token_hash`/`type`, vì vậy người dùng có thể xác thực trên điện thoại
khác với máy đã đăng ký. Không tự ghép token vào URL hoặc ghi token vào log.

Sau đăng ký thành công, ứng dụng luôn chuyển tới `/xac-thuc-email?email=...`. Trang
này hiển thị đúng email đã nhập, nhắc kiểm tra Inbox/Spam và chỉ cho gửi lại sau 60
giây. Server còn giới hạn 3 lần gửi lại mỗi giờ theo email + fingerprint mạng.

Các trạng thái phục hồi:

| Trạng thái | Hiển thị/xử lý |
| --- | --- |
| Link hết hạn/đã dùng | `expired-link`, yêu cầu gửi link mới |
| PKCE không khớp | `bad-code-verifier`, yêu cầu link mới |
| Link thiếu/sai | `invalid-link`, không tạo session |
| Nhà cung cấp giới hạn | Thông báo chờ, log `over_email_send_rate_limit` |
| SMTP chưa cho địa chỉ ngoài | Hướng dẫn quản trị cấu hình SMTP riêng |
