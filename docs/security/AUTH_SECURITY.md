# Bảo mật xác thực

- Publishable key được phép ở trình duyệt nhưng mọi bảng nghiệp vụ vẫn bắt buộc RLS.
- Service-role/secret key chỉ tồn tại ở server và không được dùng cho request người
  dùng thông thường; key này có thể bypass RLS.
- Callback chỉ chấp nhận đường dẫn nội bộ qua `safeInternalRedirect`; URL ngoài origin
  bị thay bằng `/app`.
- Provisioning lấy user từ `auth.uid()`, khóa state row và không tin organization ID từ
  client.
- Auth actions có validation, giới hạn tần suất theo fingerprint đã băm và thông báo lỗi
  không tiết lộ tài khoản có tồn tại hay không.
- Cookie session do Supabase SSR quản lý; đăng xuất xóa cả cookie workspace đang chọn.
- Log có correlation ID nhưng không chứa secret, token, mật khẩu hoặc nội dung link.

Khi nghi ngờ lộ khóa: rotate tại Supabase, cập nhật secret Vercel, redeploy, thu hồi
khóa cũ và kiểm tra audit log. Không chỉ xóa khóa khỏi Git rồi tiếp tục sử dụng.
