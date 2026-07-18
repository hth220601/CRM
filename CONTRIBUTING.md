# Đóng góp cho BioCRM

## Bắt đầu

Đọc:

- [README.md](README.md);
- [Kiến trúc](docs/architecture/ARCHITECTURE.md);
- [Multi-tenancy](docs/saas/MULTI_TENANCY.md);
- [RLS](docs/security/RLS.md);
- [Cài local](docs/setup/LOCAL_DEVELOPMENT.md).

Node `24.x` và `npm ci` là baseline.

## Nhánh và phạm vi

- Tạo nhánh ngắn, một mục tiêu rõ.
- Không trộn format/refactor diện rộng với thay đổi nghiệp vụ.
- Không sửa/xóa thay đổi chưa liên quan của người khác trong worktree.
- Không commit `.env*`, backup, log, output test, `.next`, secret hoặc dữ liệu
  khách hàng.
- Cập nhật changelog/docs khi thay hợp đồng, migration, biến môi trường hoặc UX.

## Chuẩn mã

- TypeScript strict; không dùng `any` để né type.
- Server Components mặc định; chỉ `"use client"` khi cần state/event/browser API.
- Server Action: parse → resolve tenant → permission → validate relation/scope →
  mutation → audit/revalidate.
- Không tin tenant/role/permission/client total.
- Tiền dùng decimal/numeric, không tính bằng float.
- Text người dùng được giới hạn và sanitize.
- Error trả thông tin hữu ích nhưng không lộ SQL, key, token, path nội bộ.
- UI tiếng Việt nhất quán, keyboard/focus/label/loading/error/empty state.

## Database và migration

- Migration mới, tên tăng dần; không sửa migration đã chạy ở môi trường chia sẻ.
- Bảng tenant mới phải có `organization_id`, `UNIQUE (organization_id,id)`,
  composite FK và RLS.
- Chọn rõ delete behavior; history/commercial/finance thường `RESTRICT`.
- Thêm index theo pattern query thật, không index mọi column.
- `SECURITY DEFINER` cần fixed `search_path`, schema-qualified object, permission/
  scope check và revoke khỏi `public, anon`.
- Lifecycle nhiều row hoặc tài chính dùng RPC transactional/row lock.
- Thêm audit event/guard và integration cross-tenant test.
- Thay đổi destructive dùng expand → migrate/backfill → contract.

Sau migration local:

```powershell
npx supabase db reset
npm run test:integration
```

Chỉ dùng database disposable.

## Permission và UI

Mỗi feature phải được bảo vệ ở ba lớp:

1. UI ẩn/disable theo permission để tránh thao tác vô ích;
2. server action/route handler từ chối;
3. RLS/RPC guard kiểm tra lại.

Data scope và entitlement là điều kiện bổ sung. Không hard-code tên role thay
permission key.

## Kiểm thử

Tối thiểu trước pull request:

```powershell
npm run lint
npm run typecheck
npm run test:unit
npm run build
```

Thêm theo phạm vi:

- helper/domain → unit;
- migration/RLS/RPC → integration Supabase;
- auth/navigation/form/lifecycle → Playwright;
- export/PDF/XLSX → parse/render và kiểm tra nội dung;
- responsive/accessibility → desktop + mobile/keyboard.

Integration suite skip khi thiếu env; PR phải nêu rõ executed/skipped. Không ghi
“all tests passed” nếu suite quan trọng chưa chạy.

## Pull request checklist

- [ ] Mục tiêu và ngoài phạm vi rõ.
- [ ] Không có secret/dữ liệu thật.
- [ ] Tenant isolation/permission/scope đã review.
- [ ] Migration backward-compatible hoặc có rollout plan.
- [ ] Audit/rate limit/idempotency cho action nhạy cảm.
- [ ] Test đã thêm và kết quả ghi chính xác.
- [ ] Loading/error/empty/permission-denied state.
- [ ] Tài liệu/changelog/env example cập nhật.
- [ ] Không có dead link/button/route.
- [ ] Rollback hoặc forward-fix plan.

## Dependency

Chỉ thêm package khi platform/library hiện có không đáp ứng. Pin version theo
quy ước repository, review license, bundle/server exposure, maintenance và
advisory; cập nhật `THIRD_PARTY_LICENSES.md`. Không auto-fix audit bằng major
upgrade không review.

## Báo lỗi bảo mật

Không dùng issue/PR công khai. Theo [SECURITY.md](SECURITY.md).
