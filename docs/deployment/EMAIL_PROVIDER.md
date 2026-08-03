# Nhà cung cấp email xác thực

Email xác thực đăng ký, magic link và khôi phục mật khẩu được Supabase Auth gửi. Cấu
hình `EMAIL_PROVIDER` của BioCRM dành cho email giao dịch/outbox, không thay thế cấu
hình SMTP trong Supabase Authentication.

Production phải bật Custom SMTP:

1. tạo domain/subdomain gửi riêng, cấu hình SPF/DKIM theo nhà cung cấp;
2. nhập host, port, username, password và sender trong Supabase Auth SMTP Settings;
3. gửi thử trên project staging tới ít nhất Gmail và Outlook;
4. kiểm tra bounce, complaint, quota và log;
5. đặt rate limit phù hợp sau khi SMTP ổn định.

Built-in provider chỉ phù hợp thử nghiệm và có quota thấp. Nếu thấy
`over_email_send_rate_limit`, chờ quota hồi phục để test ngắn hạn; giải pháp production
là SMTP riêng, không tăng retry ở ứng dụng.
