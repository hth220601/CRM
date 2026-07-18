# Email, billing và AI adapter

## Nguyên tắc chung

Tích hợp ngoài phải được gọi ở server, có timeout, không đưa secret vào browser
và có chế độ tắt. Feature flag không được nâng quyền vượt subscription hoặc
permission của người dùng.

## Email

`src/server/services/email/provider.ts` hỗ trợ lời mời và email giao dịch:

| Provider | Hành vi |
| --- | --- |
| `supabase` | dùng `signInWithOtp`, gửi qua hạ tầng Auth/SMTP của Supabase |
| `resend` | gọi Resend HTTP API, có timeout và idempotency key |
| `console` | không gửi; chỉ log metadata đã lược bỏ email/token/callback |
| `disabled` | trả về không gửi |

`supabase` chỉ hỗ trợ invitation/magic-link trong adapter; transactional email
trả trạng thái không hỗ trợ. `resend` yêu cầu `EMAIL_API_KEY` và `EMAIL_FROM`.

Migration notification tạo in-app notification và email/outbox cho assignment,
due/overdue, quote approval/expiry, payment due, receivable overdue và mention.
Endpoint `GET /api/jobs/notifications`:

1. so bearer với `CRON_SECRET` bằng timing-safe comparison;
2. dùng service role tạo notification đến hạn;
3. claim tối đa 25 email event;
4. gửi song song theo batch 5;
5. complete event, retry có backoff và giới hạn attempt ở database.

Scheduler phải gửi `Authorization: Bearer` mang `CRON_SECRET`. Không log bearer,
recipient hay nội dung business. `console`/`disabled` được ghi là delivery thất
bại/preview, không giả là đã gửi.

Production cần domain Resend đã xác minh, SPF/DKIM/DMARC, scheduler, monitoring
queue, rate limit và quy trình bounce/complaint. Queue hiện không có dashboard
DLQ chuyên biệt; event hết retry phải được theo dõi trong outbox/email status.

## Billing

Provider có hai chế độ:

```dotenv
BILLING_ENABLED=false
BILLING_PROVIDER=disabled
```

Chế độ này giữ subscription `internal`/free trial và CRM lõi hoạt động, không
hiện checkout. Khi bật Stripe, adapter hiện có:

- tạo Checkout Session subscription và Billing Portal qua Stripe REST API;
- allowlist URL trả về chỉ `checkout.stripe.com`/`billing.stripe.com`;
- idempotency key theo tenant/plan/phút và rate limit 8 request/60 giây;
- map một-một plan key → Stripe Price bằng `STRIPE_PRICE_MAP_JSON`; webhook chỉ
  tin price ID đã ký, không lấy entitlement từ metadata;
- workspace đã có Stripe subscription chỉ đổi gói qua Billing Portal, không tạo
  Checkout subscription thứ hai;
- webhook `POST /api/webhooks/stripe`, xác minh HMAC SHA-256 trên raw body,
  timestamp tolerance 5 phút và timing-safe compare;
- `billing_webhook_events` service-role-only, khóa event ID + payload hash,
  lease xử lý 5 phút để worker lỗi có thể reclaim;
- dùng `event.created` và guard nguyên tử trên subscription để sự kiện cũ đến
  muộn không ghi đè trạng thái mới;
- đồng bộ checkout, subscription create/update/delete,
  `invoice.paid` và `invoice.payment_failed`;
- update subscription/organization status và audit intent checkout/portal.

Cấu hình bắt buộc:

```dotenv
BILLING_ENABLED=true
BILLING_PROVIDER=stripe
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_MAP_JSON=
```

`STRIPE_PRICE_MAP_JSON` là object JSON, ví dụ key nội bộ `starter` trỏ đến
Stripe Price ID bắt đầu `price_`. Chỉ plan public/active và key có trong map mới
hiện nút checkout.

Webhook Stripe phải trỏ đúng
`https://{origin-production}/api/webhooks/stripe` và đăng ký các event được hỗ
trợ ở trên. Không sửa subscription row thủ công thay webhook.

### Giới hạn cần vận hành

- Không có Stripe SDK; adapter dùng REST/HMAC trực tiếp nên phải regression test
  khi Stripe thay API contract.
- Chưa có UI quản trị/replay webhook failed hoặc retention cleanup event.
- Refund/dispute/invoice detail không được đồng bộ thành model kế toán.
- Không có reconciliation job đối chiếu định kỳ Stripe ↔ database.
- Chưa có credential/provider test trong repository; chỉ bật sau staging test
  checkout, replay, duplicate và event out-of-order.
- Webhook failed phụ thuộc Stripe retry hoặc vận hành replay; không có DLQ riêng.

`tests/unit/billing-provider.test.ts` có regression test cho tạo checkout,
chữ ký trên raw body, payload bị sửa và redirect URL ngoài Stripe. Đây là unit
test với fetch mock/secret test, không chứng minh kết nối Stripe thật.

### Entitlement AI

RPC:

```sql
is_feature_enabled(p_organization_id uuid, p_feature_key text)
```

Với key `ai`, RPC trả `true` chỉ khi:

- organization và membership đang hoạt động;
- user có `ai.use`;
- subscription còn hiệu lực;
- plan bật entitlement `ai_requests` với limit khác 0;
- feature flag tenant không tắt.

Feature flag chỉ là kill switch/rollout override, không thay thế billing source
of truth.

## AI

### Provider

| `AI_PROVIDER` | Hành vi |
| --- | --- |
| `rules` | phân tích deterministic trong ứng dụng, không gửi dữ liệu ra ngoài |
| `openai` | gọi OpenAI Responses API bằng `AI_API_KEY` phía server |
| `disabled` | từ chối phân tích |

Phải đặt `AI_ENABLED=true` và tenant entitlement hợp lệ. `openai` còn yêu cầu
`AI_API_KEY`. Model lấy từ `AI_MODEL`; nếu trống code provider có default nội
bộ, nhưng production nên pin model đã được đánh giá.

### Sáu tính năng

- `customer_summary`: tóm tắt hồ sơ/giao dịch/công nợ;
- `next_action`: gợi ý hành động tiếp theo;
- `pipeline_analysis`: phân tích pipeline;
- `dashboard_analysis`: phân tích KPI theo kỳ;
- `followup_email`: tạo bản nháp email, không gửi;
- `inactive_customers`: phát hiện khách hàng ít tương tác.

Các phân tích customer yêu cầu chọn customer. Mọi query nguồn chạy dưới JWT và
RLS của user. Rate limit hiện là 10 yêu cầu/60 giây mỗi user.

### Dữ liệu và audit

Mỗi lần chạy tạo `ai_runs` với provider/model/status/token count và summary đã
lược bỏ. `ai_run_sources` ghi ID entity nguồn mà user được phép xem. Database
chỉ lưu excerpt kết quả tối đa 240 ký tự trong summary; full response được trả
cho phiên UI hiện tại.

Khi dùng `openai`, payload có thể gồm tên khách hàng, KPI, công nợ, cơ hội,
hoạt động và instruction của user. Trước production cần:

1. phê duyệt data-processing/legal basis và vùng dữ liệu;
2. xác nhận chính sách retention/provider;
3. không gửi secret, attachment thô hoặc trường không cần thiết;
4. kiểm tra output trước khi gửi khách hàng hoặc tạo dữ liệu;
5. thiết lập monitoring chi phí/latency/error;
6. có kill switch `AI_ENABLED=false` và feature flag tenant.

AI không tự tạo activity, sửa customer, đổi stage, gửi email hay post payment.
Nếu thêm action AI, phải có màn xác nhận và ghi `ai_action_confirmations`.

### Chuyển provider

1. tắt AI hoặc feature flag tenant;
2. cấu hình secret/model mới trên staging;
3. chạy test với dữ liệu hư cấu;
4. kiểm tra redaction/log/rate limit;
5. bật cho tenant thử nghiệm;
6. theo dõi `ai_runs` failed/latency/token;
7. rollout dần, có phương án quay về `rules` hoặc `disabled`.
