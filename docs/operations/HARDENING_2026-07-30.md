# Hardening production — 30/07/2026

## Kết quả

- Supabase DB lint không còn lỗi ở hàm production.
- Phát hiện và sửa hai lỗi PostgreSQL do tên biến trùng tên cột:
  `accept_invitation` và `create_customer_comment_with_mentions`.
- Kiểm thử hồi quy xác nhận lời mời tạo membership đúng và mention không thể
  trỏ sang user tenant khác.
- RLS/permission được kiểm tra ở API, service và RPC cho Customer Search,
  Mini Card, Global Search và Product Import.
- Product Import staging, history, error file và source worksheet đều chịu RLS;
  file mẫu/file lỗi từ chối người dùng chưa xác thực hoặc thiếu permission.
- Header production có CSP, HSTS, `nosniff`, `DENY` frame, Referrer Policy,
  Permissions Policy và COOP.
- Quét secret không phát hiện credential được commit. Service role chỉ xuất hiện
  trong adapter server/trusted backend và hợp đồng migration.
- `npm audit --offline --omit=dev` không tìm thấy vulnerability trong metadata
  advisory đã có tại máy. Không gửi inventory dependency lên dịch vụ ngoài.

## Tenant isolation

Integration suite tạo hai workspace độc lập và kiểm tra chéo customer search,
global search, import history, mentions, notification, usage limit và product
import. Các truy vấn tenant B không nhìn thấy bản ghi tenant A. RPC nhạy cảm tiếp
tục tự resolve `auth.uid()`/membership và kiểm tra permission tại database.

## Hiệu năng

- Customer search dùng cột generated đã chuẩn hóa, partial index theo tenant,
  GIN trigram và giới hạn 20 kết quả.
- Global search giới hạn 40 kết quả, chỉ gọi một RPC và không tải toàn bộ entity
  xuống client.
- Product Import giới hạn 10.000 dòng, staging/chèn theo chunk, commit idempotent
  theo batch status và lưu progress.
- Các truy vấn danh sách/preview đều có limit; lịch sử import có index
  `(organization_id, status, started_at desc)`.

## Accessibility và responsive

- Dialog tìm kiếm hỗ trợ focus, keyboard, Escape và tên truy cập.
- Customer Search hỗ trợ combobox semantics, phím mũi tên/Home/End/Enter/Escape.
- Mini Card hỗ trợ focus/click/mobile bottom card.
- Kiểm thử public production đạt 9/9 trường hợp áp dụng trên Chromium desktop
  và iPhone 13 (một assertion chỉ dành cho mobile được skip đúng thiết kế ở desktop).
- Đã sửa skeleton loading làm tràn ngang 14 px trên mobile bằng container
  `min-width: 0`, chiều rộng linh hoạt và clipping ngang.

## Ghi chú kiểm thử

Authenticated Playwright UI tests cần tài khoản E2E riêng nên được skip khi không
có credential test. Các luồng mutation tương ứng đã được kiểm tra bằng 15 bài
integration trên Supabase thật. DB lint còn một warning không ảnh hưởng production:
biến vòng lặp bị shadow trong RPC chỉ dành cho việc xóa tenant test.

Migrations hardening:

- `202607300011_fix_ambiguous_collaboration_rpcs.sql`
- `202607300012_fix_invitation_conflict_target.sql`
