# Xử lý sự cố xác thực

## Không nhận được email

1. Xem UI có báo giới hạn tần suất hay SMTP chưa cho phép địa chỉ hay không.
2. Tìm log Vercel `auth.flow`, action `registration` hoặc `verification_resend`.
3. Kiểm tra Supabase Auth Logs và mã lỗi (`over_email_send_rate_limit`,
   `email_address_not_authorized`, `email_address_invalid`).
4. Kiểm tra Custom SMTP, domain người gửi và Inbox/Spam.
5. Không bấm gửi lại liên tục; chờ hết cooldown/rate limit.

## Link mở nhưng không vào hệ thống

- `expired-link`: link hết hạn hoặc đã dùng, gửi lại email.
- `bad-code-verifier`: link PKCE cũ không khớp; callback token-hash trong template là
  lựa chọn ổn định cho xác thực khác thiết bị.
- `invalid-link`: URL thiếu code/token, token sai, hoặc không tạo được session.
- Kiểm tra Site URL, redirect allowlist và `NEXT_PUBLIC_APP_URL` có cùng origin.

## Đã xác thực nhưng chưa có workspace

Đăng nhập lại. Hệ thống sẽ chuyển qua `/hoan-tat-dang-ky` và gọi RPC idempotent. Nếu
vẫn lỗi, đối chiếu `auth.users`, `profiles`, `onboarding_requests`, `organizations` và
`organization_memberships` bằng user ID; không đưa email/token vào ticket công khai.

## Truy vết

Lấy correlation ID trong Vercel log, lọc theo message `auth.flow`, rồi đối chiếu
`action`, `result`, `errorCode`, `durationMs` và `environment`. Không log request body,
cookie, JWT, khóa Supabase hoặc URL có token.
