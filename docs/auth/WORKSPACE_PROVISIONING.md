# Workspace provisioning

Migration `202608030001_auth_onboarding_state_machine.sql` thêm state machine
`onboarding_requests` và RPC `provision_registration_workspace()`.

## Bất biến

- Một Auth User có tối đa một onboarding request và một organization do đăng ký tạo.
- Chỉ JWT của chính người dùng được đọc request và gọi RPC.
- RPC là `SECURITY DEFINER`, có `search_path` cố định, không cấp cho `anon`/`public`.
- `FOR UPDATE` tuần tự hóa hai callback chạy đồng thời.
- Lần gọi lại sau khi hoàn tất trả cùng organization, không tạo workspace thứ hai.
- Slug xung đột được cấp hậu tố ổn định; dữ liệu tenant vẫn được bảo vệ bằng RLS.
- Request hết hạn sau 30 ngày; lỗi giữ trạng thái để đăng nhập lại có thể thử phục hồi.

Quy trình triển khai migration là `supabase db push --dry-run`, xem SQL, sau đó
`supabase db push`. Không sửa migration đã áp dụng và không chạy seed trên production.

Nếu provisioning trả `failed`, tra log `auth.flow` bằng correlation ID và kiểm tra
trạng thái request bằng truy vấn quản trị chỉ đọc. Không tạo membership thủ công trước
khi xác định nguyên nhân vì có thể phá vỡ tính idempotent.
