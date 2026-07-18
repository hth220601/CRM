# ERD BioCRM

Migration SQL trong `supabase/migrations/` là nguồn chân lý. Sơ đồ này mô tả
ranh giới ownership và lịch sử; không thay thế schema đầy đủ.

Quy ước:

- `auth_users` biểu diễn `auth.users` do Supabase quản lý;
- hầu hết bảng nghiệp vụ có `organization_id`;
- quan hệ child → parent tenant dùng khóa ngoại kép
  `(organization_id, foreign_id)`;
- bảng có `deleted_at` dùng soft delete.

## Identity, tenant, RBAC và SaaS

```mermaid
erDiagram
    auth_users ||--|| profiles : "hồ sơ"
    organizations ||--|| organization_settings : "cấu hình"
    organizations ||--o{ departments : "phòng ban"
    departments ||--o{ teams : "nhóm"
    organizations ||--o{ roles : "vai trò"
    roles ||--o{ role_permissions : "cấp"
    permissions ||--o{ role_permissions : "được cấp"
    organizations ||--o{ memberships : "thành viên"
    auth_users ||--o{ memberships : "tham gia"
    roles ||--o{ memberships : "gán vai trò"
    teams ||--o{ team_members : "có"
    memberships ||--o{ team_members : "thuộc"
    organizations ||--o{ invitations : "mời"
    organizations ||--o{ subscriptions : "đăng ký"
    plans ||--o{ subscriptions : "gói"
    plans ||--o{ plan_entitlements : "quyền lợi"
    organizations ||--o{ feature_flags : "kill switch"
    organizations ||--o{ usage_limits : "giới hạn"
    organizations ||--o{ usage_counters : "đo"
    organizations ||--o{ support_access_grants : "phê duyệt support"
    organizations ||--o{ audit_logs : "nhật ký"
    organizations ||--o{ notifications : "thông báo"
    auth_users ||--o{ notification_preferences : "tùy chọn"
```

`profiles.platform_role` có thể đánh dấu Platform Admin nhưng không tự cấp quyền
business data. Support read còn cần grant do tenant phê duyệt, còn hạn và chưa
revoke.

`billing_webhook_events` là envelope kỹ thuật service-role-only; organization
có thể chưa resolve ở lúc nhận nên `organization_id` nullable. Nó deduplicate
Stripe event bằng event ID + payload hash, không chứa full payload.

## Customer, catalog và sales

```mermaid
erDiagram
    organizations ||--o{ customer_types : "cấu hình"
    organizations ||--o{ customer_sources : "cấu hình"
    organizations ||--o{ customers : "sở hữu"
    customer_types ||--o{ customers : "phân loại"
    customer_sources ||--o{ customers : "nguồn"
    memberships ||--o{ customers : "phụ trách"
    teams ||--o{ customers : "phạm vi"
    customers ||--o{ customer_addresses : "địa chỉ"
    customers ||--o{ contacts : "liên hệ"
    customers ||--o{ customer_tags : "gắn thẻ"
    contacts ||--o{ contact_tags : "gắn thẻ"
    tags ||--o{ customer_tags : "nhãn"
    tags ||--o{ contact_tags : "nhãn"
    customers ||--o{ customer_status_history : "lịch sử"
    customers ||--o{ customer_assignment_history : "phân công"

    organizations ||--o{ brands : "hãng"
    organizations ||--o{ product_categories : "danh mục"
    product_categories ||--o{ product_categories : "cha con"
    organizations ||--o{ units_of_measure : "đơn vị"
    organizations ||--o{ products : "hàng hóa"
    brands ||--o{ products : "thương hiệu"
    product_categories ||--o{ products : "phân loại"
    products ||--o{ product_costs : "chi phí"
    products ||--o{ product_documents : "tài liệu"
    products ||--o{ product_equivalents : "tương đương"
    price_lists ||--o{ price_list_items : "dòng giá"
    products ||--o{ price_list_items : "được định giá"
    products ||--o{ product_price_history : "lịch sử giá"

    organizations ||--o{ pipelines : "pipeline"
    pipelines ||--o{ pipeline_stages : "giai đoạn"
    customers ||--o{ opportunities : "cơ hội"
    contacts ||--o{ opportunities : "liên hệ"
    pipeline_stages ||--o{ opportunities : "vị trí"
    memberships ||--o{ opportunities : "phụ trách"
    opportunities ||--o{ opportunity_products : "hàng đề xuất"
    opportunities ||--o{ opportunity_stage_history : "lịch sử"
    organizations ||--o{ sales_targets : "mục tiêu"

    activity_types ||--o{ activities : "loại"
    customers ||--o{ activities : "liên quan"
    contacts ||--o{ activities : "liên quan"
    opportunities ||--o{ activities : "liên quan"
    activities ||--o{ activity_assignees : "giao việc"
    activities ||--o{ activity_watchers : "theo dõi"
    activities ||--o{ activity_checklist_items : "checklist"
    activities ||--o| activity_recurrence_rules : "lặp"
    activities ||--o{ reminders : "nhắc"
```

Owner dùng `owner_membership_id`, không chỉ `user_id`, để database chứng minh
người phụ trách thuộc đúng tenant.

## Quote-to-cash

```mermaid
erDiagram
    customers ||--o{ quotations : "nhận"
    contacts ||--o{ quotations : "đầu mối"
    opportunities ||--o{ quotations : "tạo ra"
    quotations ||--o{ quotation_versions : "phiên bản"
    quotation_versions ||--o{ quotation_items : "snapshot dòng"
    products ||--o{ quotation_items : "nguồn"
    quotation_items ||--o| quotation_item_cost_snapshots : "snapshot cost"
    approval_rules ||--o{ approval_rule_steps : "các bước"
    quotation_versions ||--o{ approval_requests : "yêu cầu duyệt"
    approval_requests ||--o{ approval_decisions : "quyết định"
    quotation_versions ||--o{ quotation_send_history : "lịch sử gửi"
    quotation_versions ||--o{ quotation_acceptance_events : "chấp nhận"

    quotation_versions ||--o{ orders : "chuyển thành"
    customers ||--o{ orders : "đặt"
    orders ||--o{ order_items : "snapshot dòng"
    quotation_items ||--o{ order_items : "nguồn"
    order_items ||--o| order_item_cost_snapshots : "snapshot cost"
    orders ||--o{ order_status_history : "lịch sử"
    orders ||--o{ deliveries : "giao"
    deliveries ||--o{ delivery_items : "dòng giao"
    order_items ||--o{ delivery_items : "thực hiện"
    orders ||--o{ payment_schedules : "lịch trả"
    payment_schedules ||--o{ receivables : "khoản phải thu"
    customers ||--o{ payments : "thanh toán"
    payments ||--o{ payment_allocations : "phân bổ"
    receivables ||--o{ payment_allocations : "được tất toán"
    payments ||--o{ reconciliation_events : "đối soát"
    orders ||--o{ revenue_recognition_events : "ghi nhận doanh thu"
```

`quotations` là identity ổn định; nội dung nằm trong version. Finalize tính lại
tổng và khóa version/item. Order trỏ đến đúng version nguồn và snapshot điều
khoản. Payment đã post và snapshot thương mại không được ghi đè âm thầm.

## Collaboration, file, import và extension

```mermaid
erDiagram
    organizations ||--o{ imports : "chạy"
    imports ||--o{ import_mappings : "ánh xạ"
    imports ||--o{ import_rows : "staging"
    import_rows ||--o{ import_record_links : "tạo"
    customers ||--o{ customer_merge_operations : "hợp nhất"
    organizations ||--o{ duplicate_candidates : "ứng viên trùng"

    organizations ||--o{ custom_field_definitions : "định nghĩa"
    custom_field_definitions ||--o{ custom_field_values : "giá trị"
    organizations ||--o{ saved_views : "lưu view"
    saved_views ||--o{ saved_view_shares : "chia sẻ"

    organizations ||--o{ attachments : "sở hữu"
    file_categories ||--o{ attachments : "phân loại"
    attachments ||--o{ attachment_links : "liên kết entity"
    organizations ||--o{ notes : "ghi chú"
    organizations ||--o{ discussion_threads : "thảo luận"
    discussion_threads ||--o{ comments : "bình luận"
    comments ||--o{ mentions : "nhắc tên"

    organizations ||--o{ email_messages : "lịch sử email"
    organizations ||--o{ export_jobs : "export"
    organizations ||--o{ ai_runs : "lần chạy AI"
    ai_runs ||--o{ ai_run_sources : "nguồn"
    ai_runs ||--o{ ai_action_confirmations : "xác nhận"
    organizations ||--o{ outbox_events : "sự kiện"
```

Link đa hình (`entity_type`, `entity_id`) chỉ dùng nơi một bảng cần phục vụ
nhiều loại entity. RLS gọi resolver permission-aware; entity nghiệp vụ lõi vẫn
dùng khóa ngoại thật.

## Ràng buộc quan trọng

- Primary key UUID; instant `timestamptz`.
- Tiền `numeric(20,4)` và currency 3 ký tự; không dùng float.
- Unique index có `organization_id`; nhiều index unique là partial khi
  `deleted_at is null`.
- Tax ID, email, phone được chuẩn hóa/index nhưng không unique.
- Tìm kiếm dùng PostgreSQL `simple` và trigram.
- Customer/quote/order/payment history dùng `RESTRICT`, không cascade delete.
- Number sequence được cấp dưới row lock, không dùng `max(number) + 1`.
- Organization profile, role permission set, quote/payment lifecycle dùng RPC
  transactional thay vì nhiều request client.

## Khi thay schema

1. tạo migration mới, không sửa migration đã chạy;
2. mọi bảng tenant phải có `organization_id`, unique tenant key và RLS;
3. mọi foreign key nghiệp vụ phải chứng minh cùng tenant;
4. review delete behavior và history;
5. thêm permission/policy/RPC/audit tương ứng;
6. cập nhật ERD và integration test tenant isolation.
