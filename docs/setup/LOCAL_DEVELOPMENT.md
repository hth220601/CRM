# Cài đặt và phát triển local

## Điều kiện

- Node.js `24.x` đúng với `package.json`.
- npm đi kèm Node.
- Docker Desktop/Engine đang chạy nếu dùng Supabase local.
- Git.
- Supabase CLI; có thể chạy qua `npx supabase` mà không cài global.

Repository không cam kết chạy trên Node 20/22. Dùng phiên bản khác có thể làm
Next.js, vinext hoặc TypeScript cho kết quả khác CI.

## 1. Cài dependencies

```powershell
npm ci
```

`npm ci` dùng đúng `package-lock.json`. Chỉ dùng `npm install` khi chủ động cập
nhật dependency và sẽ review thay đổi lockfile.

## 2. Khởi động Supabase local

```powershell
npx supabase start
```

Lần đầu cần tải Docker images. CLI sẽ áp dụng migrations và `supabase/seed.sql`.
Xem URL/key local bằng:

```powershell
npx supabase status
```

Seed tạo hai tenant hư cấu để kiểm tra isolation nhưng mật khẩu Auth là ngẫu
nhiên, không thể đăng nhập bằng credential cố định. Hãy đăng ký tài khoản qua UI
hoặc dùng Supabase Studio/Admin API local khi cần fixture tương tác.

Sau khi thêm migration:

```powershell
npx supabase db reset
```

Lệnh reset phá toàn bộ dữ liệu local và chạy lại migration + seed; không dùng
với project từ xa.

## 3. Cấu hình môi trường

```powershell
Copy-Item .env.example .env.local
```

Điền tối thiểu:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Điền dòng publishable key bằng giá trị thật từ `npx supabase status`.

Thêm `SUPABASE_SERVICE_ROLE_KEY` chỉ khi chạy workflow server cần quyền quản
trị hoặc integration test. Không đổi tên thành `NEXT_PUBLIC_*`.

### Bảng biến môi trường

| Biến | Bắt buộc | Phạm vi | Ý nghĩa |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Có | Public | URL Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Có | Public | publishable/anon key, vẫn cần RLS |
| `NEXT_PUBLIC_APP_URL` | Có ở deploy | Public | origin dùng trong Auth callback |
| `SUPABASE_SERVICE_ROLE_KEY` | Theo workflow | Server | bypass RLS; tuyệt đối không ra client |
| `AI_ENABLED` | Không | Server | `true`/`false`, mặc định tắt |
| `AI_PROVIDER` | Không | Server | `rules`, `openai`, `disabled` |
| `AI_API_KEY` | Khi dùng OpenAI | Server | khóa provider AI |
| `AI_MODEL` | Không | Server | model OpenAI; mã hiện có default riêng |
| `BILLING_ENABLED` | Không | Server | bật/tắt checkout/webhook |
| `BILLING_PROVIDER` | Không | Server | `stripe` hoặc `disabled` |
| `STRIPE_SECRET_KEY` | Khi bật billing | Server | khóa Stripe |
| `STRIPE_WEBHOOK_SECRET` | Khi bật billing | Server | xác minh chữ ký webhook |
| `STRIPE_PRICE_MAP_JSON` | Khi bật billing | Server | JSON map plan key → Stripe Price ID |
| `EMAIL_PROVIDER` | Không | Server | `supabase`, `resend`, `console`, `disabled` |
| `EMAIL_API_KEY` | Khi dùng Resend | Server | API key email giao dịch |
| `EMAIL_FROM` | Khi dùng Resend | Server | địa chỉ gửi đã xác minh |
| `CRON_SECRET` | Khi chạy notification job | Server | bearer secret tối thiểu 16 ký tự |
| `SENTRY_DSN` | Chưa được SDK hiện tại dùng | Server | hợp đồng cấu hình observability |
| `DEMO_ACCOUNT_PASSWORD` | Script tương lai | Server/local | package hiện không có script tạo user tương ứng |

`src/lib/env.ts` yêu cầu URL hợp lệ và publishable key ít nhất 20 ký tự. Nếu
`AI_PROVIDER=openai` cùng `AI_ENABLED=true`, phải có `AI_API_KEY`. Nếu bật
billing, validation yêu cầu provider `stripe`, hai Stripe secret và price map
JSON hợp lệ. Chỉ bật sau khi checkout/webhook được kiểm thử với Stripe test mode.
`EMAIL_PROVIDER=resend` yêu cầu cả `EMAIL_API_KEY` và `EMAIL_FROM`.

## 4. Chạy ứng dụng

```powershell
npm run dev
```

Mở `http://localhost:3000`, đăng ký tài khoản và hoàn tất onboarding. Supabase
Auth local đang tắt yêu cầu xác nhận email (`enable_confirmations = false`).

Đường build Sites/Cloudflare dùng:

```powershell
npm run dev:sites
npm run build:sites
```

Đây là runtime phụ. D1/R2 không thay thế Supabase và hiện không được bind.

## 5. Quality gate

```powershell
npm run lint
npm run typecheck
npm run test:unit
npm run build
```

Lệnh tổng hợp:

```powershell
npm run quality
```

### Integration RLS

Test RLS tạo rồi xóa user/tenant fixture bằng service role. Chỉ chạy trên
database local hoặc project disposable:

```powershell
npm run test:integration
```

Trước lệnh trên, export `SUPABASE_URL`, `SUPABASE_ANON_KEY` và
`SUPABASE_SERVICE_ROLE_KEY` bằng các giá trị thật từ `npx supabase status`.
Không chạy fixture phá hủy trên production. Suite tự skip khi thiếu biến; luôn
đọc số test executed/skipped.

### E2E

```powershell
npx playwright install chromium
npm run test:e2e
```

Mặc định Playwright tự chạy dev server tại `127.0.0.1:3000`. Khi kiểm tra một
preview đã deploy:

```powershell
npm run test:e2e
```

Trước lệnh trên, đặt `PLAYWRIGHT_BASE_URL` thành origin preview thật.
Chỉ đặt credential test qua secret của môi trường, không commit.

## Lỗi thường gặp

- **“Supabase chưa được cấu hình”**: kiểm tra URL và publishable key trong
  `.env.local`, sau đó restart dev server.
- **Docker/CLI không khởi động**: xác nhận Docker đang chạy và các port
  54320–54324 chưa bị chiếm.
- **Auth callback về sai host**: `NEXT_PUBLIC_APP_URL` phải đúng origin, đồng
  thời redirect URL phải được cho phép trong Supabase Auth.
- **RLS trả về mảng rỗng**: kiểm tra membership `active`, organization status,
  role permission và data scope; không sửa bằng service role trong request UI.
- **Integration test bị skip**: thiếu một trong URL, anon key, service-role key.
- **Seed user không đăng nhập được**: đây là chủ ý; mật khẩu seed ngẫu nhiên và
  không được lưu.
