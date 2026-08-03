# Biến môi trường xác thực

| Biến | Phạm vi | Ý nghĩa |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client + server | URL project Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Client + server | Publishable/anon key, được RLS bảo vệ |
| `NEXT_PUBLIC_APP_URL` | Client + server | Origin chuẩn, không có path hoặc dấu `/` cuối |
| `SUPABASE_SERVICE_ROLE_KEY` | Chỉ server | Service-role JWT cũ hoặc Supabase secret key mới |
| `SUPABASE_SECRET_KEY` | Chỉ server, tùy chọn | Tên thay thế cho secret key mới |
| `RATE_LIMIT_SECRET` | Chỉ server | HMAC secret độc lập, ít nhất 32 ký tự |

Local đặt `NEXT_PUBLIC_APP_URL=http://localhost:3000`. Production đặt
`https://biocrm-vn.vercel.app` hoặc custom domain thật. Khi đổi domain phải cập nhật
đồng thời Vercel, Supabase Site URL, redirect allowlist rồi redeploy.

Không dùng Database password trong runtime Next.js hiện tại. Mật khẩu đó chỉ phục vụ
CLI/migration/kết nối PostgreSQL quản trị và phải nằm trong secret manager, không trong
biến `NEXT_PUBLIC_*`.
