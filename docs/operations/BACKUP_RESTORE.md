# Backup và restore

## Phạm vi cần bảo vệ

Một bản backup BioCRM đầy đủ gồm nhiều lớp:

1. PostgreSQL: schema, dữ liệu public, Auth schema và metadata Storage;
2. bytes trong Supabase Storage (`crm-private`, `tenant-branding`);
3. cấu hình Supabase Auth/SMTP/URL và project settings;
4. biến môi trường/secret tại Vercel hoặc secret manager;
5. commit Git và migration tương ứng.

Database dump không chứa bytes của Storage object. Git không phải nơi backup
secret.

## Chính sách

Chủ hệ thống phải đặt RPO/RTO theo hợp đồng và gói Supabase thực tế; repository
không thể tự tuyên bố RPO/RTO. Baseline khuyến nghị:

- dùng backup managed/PITR của Supabase nếu gói hỗ trợ;
- có logical dump mã hóa ngoài project;
- sao chép Storage object sang nơi tách biệt;
- giữ nhiều thế hệ theo retention đã phê duyệt;
- test restore định kỳ trên project mới;
- kiểm tra quyền truy cập và log tải backup.

Backup chứa dữ liệu khách hàng phải được mã hóa khi truyền/lưu và có retention
xóa rõ ràng.

## Logical backup trước thay đổi lớn

Liên kết CLI đúng project và xác minh project ref. Tạo thư mục nằm ngoài
repository hoặc đã được mã hóa:

```powershell
New-Item -ItemType Directory -Force backups
npx supabase db dump --linked --file backups/schema.sql
npx supabase db dump --linked --data-only --use-copy --file backups/data.sql
npx supabase db dump --linked --role-only --file backups/roles.sql
```

Tên flag có thể thay đổi theo Supabase CLI; chạy
`npx supabase db dump --help` với phiên bản đang dùng trước production. Không
commit thư mục backup.

Để có backup Auth đầy đủ và nhất quán ở hosted project, ưu tiên backup/PITR do
Supabase cung cấp thay vì ghép dump thủ công. Không log database URL có password.

## Backup Storage

Liệt kê object theo bucket và lưu:

- bucket;
- object path;
- size;
- checksum/ETag khi có;
- thời điểm copy;
- trạng thái copy.

Copy bytes bằng công cụ/API có service-role ở môi trường vận hành cô lập. Không
tạo public bucket hoặc signed URL dài hạn để “backup”. Sau copy, kiểm tra mẫu
ngẫu nhiên bằng SHA-256. Metadata `attachments.storage_path` phải khớp object
được backup.

## Restore vào project mới

Không diễn tập trên production.

1. Tạo project Supabase mới đúng region/chính sách.
2. Checkout đúng commit/migration của thời điểm backup.
3. Áp dụng migration bằng `supabase db push`.
4. Restore dữ liệu bằng workflow được Supabase hỗ trợ hoặc `psql` qua connection
   string bảo mật; không trộn schema dump cũ lên migration mới mà chưa review.
5. Restore Storage bytes đúng bucket/path.
6. Cấu hình Auth URL/SMTP và secret mới; không tái sử dụng secret đã lộ.
7. Chạy kiểm tra integrity.
8. Trỏ một preview Vercel vào project restore và smoke test.
9. Chỉ cut over sau khi có phê duyệt.

Nếu restore full managed backup/PITR, làm theo quy trình của provider và xác
nhận mốc thời gian. Migration Git vẫn cần khớp schema phục hồi.

## Checklist xác minh

### Database

- migration history đúng;
- số lượng organization/membership/customer/order/payment hợp lý;
- không có orphan ở composite foreign key;
- RLS bật trên mọi bảng public tenant-owned;
- user tenant A không đọc row tenant B;
- `audit_logs` và lịch sử thương mại còn nguyên;
- sequence phát số tiếp theo không đụng số cũ.

### Storage

- bucket public/private đúng;
- object count/bytes khớp manifest;
- attachment available có object;
- download private cần authorization;
- logo/favicon public hoạt động;
- checksum mẫu khớp.

### Ứng dụng

- Auth callback;
- tenant switch;
- CRUD và import dry-run;
- quote/order/payment nếu release có UI;
- export/PDF;
- AI/billing giữ disabled cho đến khi secret/entitlement được review.

## Sự cố và cutover

Trong incident:

1. đóng băng mutation nếu tiếp tục ghi làm tăng mất mát;
2. ghi thời điểm lỗi và mốc restore dự kiến;
3. bảo toàn log/audit;
4. chọn PITR hay restore mới theo RPO/RTO;
5. rotate secret nếu có khả năng lộ;
6. thông báo stakeholder qua kênh đã phê duyệt;
7. sau restore, đối soát dữ liệu phát sinh giữa mốc backup và cutover;
8. lập postmortem và cập nhật runbook.

Không “rollback database” bằng cách xóa migration đã chạy. Ưu tiên forward fix
hoặc restore có kiểm soát.
