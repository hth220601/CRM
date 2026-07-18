# Triển khai Vercel + Supabase

Tài liệu này là runbook, không phải xác nhận repository đã được triển khai.
Hiện chưa có URL production hoặc project ID production được ghi nhận.

## Mô hình môi trường

Dùng project Supabase riêng cho development/staging/production. Không cho
preview Vercel trỏ vào database production nếu preview có thao tác ghi hoặc
chạy migration/fixture.

| Môi trường | Vercel | Supabase | Dữ liệu |
| --- | --- | --- | --- |
| Local | `npm run dev` | Supabase local | seed hư cấu |
| Preview | Preview deployment | project staging/disposable | dữ liệu test |
| Production | Production deployment | project production | dữ liệu thật |

## 1. Chuẩn bị Supabase

1. Tạo project và lưu Database password trong secret manager.
2. Cài/đăng nhập CLI, sau đó liên kết đúng project:

```powershell
npx supabase login
npx supabase link --project-ref abcdefghijklmnopqrst
```

`abcdefghijklmnopqrst` chỉ minh họa định dạng; thay bằng project ref thật hiển
thị trong dashboard trước khi chạy.

3. Xem SQL sắp áp dụng và đẩy migration:

```powershell
npx supabase db push --dry-run
npx supabase db push
```

4. Xác nhận các migration trong `supabase/migrations/` đều thành công.
5. Không chạy `supabase/seed.sql` trên production. Seed có tenant và user hư
   cấu, chỉ dành cho local.

Không chỉnh sửa migration đã áp dụng. Mọi thay đổi schema/RLS phải là migration
mới và được thử trên staging trước.

## 2. Cấu hình Supabase Auth

Trong Authentication → URL Configuration:

- Site URL: origin production, ví dụ `https://crm.example.vn`.
- Redirect URL production:
  `https://crm.example.vn/auth/callback`.
- Thêm URL callback của từng preview cần kiểm thử; không dùng wildcard rộng
  hơn cần thiết.

Ứng dụng tạo các callback:

- đăng ký → `/auth/callback?next=/onboarding`;
- reset mật khẩu → `/auth/callback?next=/dat-lai-mat-khau`;
- magic link → `/auth/callback?next=/app`.

`NEXT_PUBLIC_APP_URL` phải trùng origin mà người dùng truy cập. Cấu hình SMTP
production trong Supabase nếu dùng `EMAIL_PROVIDER=supabase`; giới hạn email mặc
định của project không nên được coi là dịch vụ giao email production.

## 3. Storage

Migration tạo:

- `crm-private`: tài liệu nghiệp vụ riêng tư;
- `tenant-branding`: logo/favicon public, ghi theo tenant.

Sau deploy migration, kiểm tra bucket và policy tồn tại. Không chuyển
`crm-private` thành public. Thiết lập lifecycle/backup object phù hợp chính sách
dữ liệu; backup PostgreSQL không chứa bytes của Storage object.

## 4. Tạo project Vercel

1. Import repository, chọn framework Next.js.
2. Build command: `npm run build`.
3. Node.js: `24.x` theo `package.json`.
4. Không đổi output directory của Next.js.
5. Thêm biến môi trường theo scope Preview/Production.

Biến tối thiểu:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
NEXT_PUBLIC_APP_URL=https://crm.example.vn
EMAIL_PROVIDER=supabase
CRON_SECRET=
AI_ENABLED=false
AI_PROVIDER=disabled
BILLING_ENABLED=false
BILLING_PROVIDER=disabled
```

Chỉ thêm `SUPABASE_SERVICE_ROLE_KEY` nếu một route/workflow production thật sự
cần. Đây là secret có quyền bypass RLS; không cần cho phần lớn Server Component
và Server Action chạy dưới JWT người dùng.

Nếu dùng notification email, đặt `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY`,
`EMAIL_FROM`, `SUPABASE_SERVICE_ROLE_KEY` và `CRON_SECRET` phía server. Cấu hình
Vercel Cron hoặc scheduler tin cậy gọi `GET /api/jobs/notifications` với header
`Authorization: Bearer` mang giá trị `CRON_SECRET`. Không đặt secret vào query
string.

Nếu dùng OpenAI:

```dotenv
AI_ENABLED=true
AI_PROVIDER=openai
AI_API_KEY=
AI_MODEL=
```

Điền hai giá trị cuối bằng secret/model thật đã được tổ chức phê duyệt; không
commit file chứa giá trị.

Nếu dùng Stripe, trước hết tạo recurring Price cho từng plan public, cấu hình
Billing Portal và dùng test mode trên staging:

```dotenv
BILLING_ENABLED=true
BILLING_PROVIDER=stripe
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_MAP_JSON=
```

Price map là JSON một dòng, ánh xạ plan key nội bộ sang Price ID Stripe. Tạo
webhook endpoint `https://crm.example.vn/api/webhooks/stripe` và đăng ký:

- `checkout.session.completed`;
- `checkout.session.async_payment_succeeded`;
- `customer.subscription.created`;
- `customer.subscription.updated`;
- `customer.subscription.deleted`;
- `invoice.paid`;
- `invoice.payment_failed`.

Route webhook cần `SUPABASE_SERVICE_ROLE_KEY`, xác minh raw body bằng signing
secret và deduplicate theo Stripe event ID/payload hash. Không dùng cùng Stripe
secret/Price ID giữa staging và production. Chỉ bật production sau khi kiểm thử
checkout, portal, duplicate/replay, event out-of-order và payment failure.

## 5. Gate trước khi promote

Trên commit chính xác sẽ deploy:

```powershell
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run build
```

Trên project Supabase staging, chạy integration RLS với fixture disposable.
Không dùng project production.

Smoke test preview:

1. đăng ký/đăng nhập và callback;
2. onboarding tạo workspace;
3. chuyển workspace và kiểm tra không lẫn dữ liệu;
4. CRUD khách hàng/liên hệ/cơ hội;
5. import dry-run một file nhỏ và rollback;
6. upload/download/delete tệp;
7. role thiếu quyền nhận 403/empty đúng kỳ vọng;
8. AI `rules` hoặc `disabled` đúng cấu hình;
9. notification job từ chối thiếu/sai bearer; staging Resend gửi đúng một email
   cho một event idempotent;
10. Stripe test mode: checkout/portal, chữ ký sai bị từ chối, event duplicate
    không xử lý hai lần, plan/status đồng bộ đúng;
11. export/PDF nếu module tương ứng có trong commit;
12. kiểm tra log không chứa token, key, signed URL hay nội dung nhạy cảm.

Chỉ promote sau khi migration và ứng dụng tương thích hai chiều. Nếu migration
phá vỡ phiên bản ứng dụng cũ, cần kế hoạch expand/migrate/contract thay vì đổi
schema một bước.

## 6. Domain và header

Sau khi gắn custom domain:

- cập nhật `NEXT_PUBLIC_APP_URL`;
- cập nhật Supabase Site URL/redirect allowlist;
- redeploy;
- kiểm tra CSP cho `https://*.supabase.co` và WebSocket;
- xác nhận HSTS chỉ được bật khi toàn bộ subdomain sẵn sàng HTTPS.

`next.config.ts` hiện phát HSTS gồm `includeSubDomains; preload`. Trước khi gửi
domain vào preload list, chủ sở hữu phải tự đánh giá tác động không thể đảo
nhanh.

## 7. Rollback

- **Ứng dụng:** redeploy commit trước chỉ khi schema mới vẫn backward-compatible.
- **Database:** ưu tiên migration sửa tiến (forward fix). Không tự ý `down`
  migration trên production.
- **Dữ liệu:** dùng backup/PITR theo
  [BACKUP_RESTORE.md](../operations/BACKUP_RESTORE.md).
- **Secret lộ:** rotate tại provider, cập nhật Vercel, redeploy và audit log;
  không chỉ xóa khỏi Git.

Ghi lại deploy ID, commit SHA, migration cuối, người phê duyệt, thời điểm và kết
quả smoke test trong release record của đội vận hành.
