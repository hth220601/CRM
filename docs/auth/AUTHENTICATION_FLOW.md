# Luồng xác thực BioCRM

Luồng đăng ký được thiết kế để hoạt động cả khi người dùng mở email xác thực trên
thiết bị khác. Ý định tạo workspace được lưu trong PostgreSQL ngay khi Supabase tạo
Auth User, không phụ thuộc local storage hay cookie của trình duyệt đăng ký.

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant A as Next.js
  participant S as Supabase Auth
  participant D as PostgreSQL
  U->>A: Gửi email, mật khẩu, tên workspace
  A->>S: signUp + metadata + callback URL
  S->>D: Tạo auth.users
  D->>D: Trigger tạo profile và onboarding_request
  S-->>U: Email xác thực
  U->>A: Mở /auth/callback
  A->>S: Đổi code/token_hash lấy session
  A->>A: /hoan-tat-dang-ky
  A->>D: provision_registration_workspace()
  D->>D: Khóa request, tạo organization + owner membership
  D-->>A: Workspace đã hoàn tất
  A-->>U: /app
```

Các điểm vào chính:

- `/dang-ky`: đăng ký và lưu tên workspace trong metadata an toàn.
- `/xac-thuc-email`: trạng thái chờ, gửi lại sau cooldown, hướng dẫn Inbox/Spam.
- `/auth/callback`: nhận PKCE `code` hoặc `token_hash`, tạo session và chỉ cho phép
  redirect nội bộ.
- `/hoan-tat-dang-ky`: gọi RPC provisioning idempotent rồi đặt workspace đang hoạt động.
- `/dang-nhap`: tài khoản đã xác thực cũng đi qua bước hoàn tất để tự phục hồi trường
  hợp đã có Auth User nhưng chưa có membership.

Mỗi bước quan trọng ghi log `auth.flow` với correlation ID, action, result, duration,
environment và mã lỗi nhà cung cấp. Log không chứa mật khẩu, access token, refresh
token, service key hay link xác thực đầy đủ.
