# Release, vận hành và giới hạn đã biết

## Trạng thái phát hành

- Version trong `package.json`: `0.1.0`.
- Chưa có tag/release production được ghi trong repository.
- Bản build Next.js và Sites đã đạt; Supabase production và credential provider
  chưa được xác nhận trong repository.
- `PROGRESS.md` là nhật ký thực thi; chỉ kết quả có command/output tương ứng mới
  được coi là bằng chứng.

Xem thay đổi tại [CHANGELOG.md](../../CHANGELOG.md).

## Release checklist

### Trước merge

- review phạm vi thay đổi và migration;
- lint, typecheck, unit test, build;
- integration RLS trên Supabase disposable nếu đổi schema/RPC/policy;
- E2E critical flow nếu đổi UI/lifecycle;
- dependency audit và secret scan;
- cập nhật docs/changelog;
- kiểm tra migration backward compatibility.

### Preview/staging

- apply migration trước theo kế hoạch expand/migrate/contract;
- smoke test Auth/tenant/RLS/CRUD/import/file;
- kiểm tra quote/order/report/payment nếu có trong release;
- test role tối thiểu và cross-tenant denial;
- kiểm tra CSP, cookie, signed URL, export/PDF;
- xem log không lộ secret/PII ngoài dự kiến.

### Production

- ghi commit SHA, migration cuối, backup/PITR status;
- có người phê duyệt và rollback owner;
- deploy trong cửa sổ đã thông báo;
- smoke test read + một mutation an toàn;
- theo dõi error/auth/rate limit/DB/Storage;
- đóng release record sau thời gian quan sát.

## Giới hạn hiện tại

### Cần hạ tầng ngoài

- Chưa có Supabase/Vercel credential trong repository; integration/E2E không thể
  được coi là đã chạy chỉ từ unit test.
- Local Supabase cần Docker và CLI; nếu môi trường không có hai thành phần này,
  RLS isolation test sẽ skip hoặc không chạy.
- SMTP production, AI key, billing key và Sentry chưa được cung cấp.

### Tính năng chưa end-to-end

- Stripe có checkout/portal/webhook idempotent, nhưng chưa có reconciliation job,
  refund/dispute model, webhook replay UI hoặc bằng chứng test với credential thật.
- Product import chưa có parser/dry-run/commit/rollback/UI dù có template.
- `SENTRY_DSN` chỉ được validate; chưa có Sentry SDK.
- Notification có generator/queue/cron và Resend adapter, nhưng cần scheduler,
  domain đã xác minh và monitoring event hết retry ở môi trường production.
- Outbox khác notification chưa có worker production hoặc dashboard DLQ chung.
- Support access có data model/RLS nhưng cần quy trình phê duyệt/audit vận hành
  chặt chẽ trước khi dùng.

### Dữ liệu và nghiệp vụ

- Tax ID, email và phone không unique; duplicate review là bắt buộc.
- Search dùng `simple` + trigram, không có Vietnamese stemming chuyên dụng.
- Team scope là membership explicit, không suy diễn theo cây phòng ban.
- Currency của workspace không tự quy đổi chứng từ lịch sử; chưa có FX engine.
- Không có kế toán sổ cái đầy đủ; revenue/payment/receivable là module CRM tài
  chính, không thay thế ERP/kế toán pháp định.
- AI là gợi ý, không phải quyết định tự động hay tư vấn chuyên môn.

### Khả năng mở rộng

- Không có cache phân tán/worker liên tục; notification hiện dùng cron batch.
- Report/export lớn cần đo tải trên dữ liệu thật; `max_rows=1000` của Supabase API
  local không phải chiến lược pagination cho mọi báo cáo.
- Upload tài liệu tối đa 25 MiB; import qua Server Action bị giới hạn 5 MiB.
- Storage bytes cần backup riêng với database.

## Tiêu chí bỏ một giới hạn

Chỉ xóa mục khỏi tài liệu khi có:

1. implementation trong repository;
2. migration/config tương ứng;
3. permission/RLS và audit;
4. test unit + integration/E2E phù hợp;
5. runbook và rollback;
6. bằng chứng staging;
7. changelog.

Không dùng nhãn “production-ready” chỉ dựa trên build thành công.
