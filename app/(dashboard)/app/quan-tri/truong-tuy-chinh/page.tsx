import { PageHeader } from "@/src/components/entity/page-header";
import { CustomFieldManager } from "@/src/components/admin/custom-field-manager";
import { Alert } from "@/src/components/ui/alert";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getCustomFieldDefinitions } from "@/src/server/queries/custom-fields";

export const dynamic = "force-dynamic";

export default async function CustomFieldsPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể tải cấu hình">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (!hasPermission(session.context.permissions, "settings.read")) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Bạn không có quyền xem trường tùy chỉnh.
      </Alert>
    );
  }
  const definitions = await getCustomFieldDefinitions(session.context);
  if (!hasPermission(session.context.permissions, "settings.manage")) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Quản trị"
          title="Trường tùy chỉnh"
          description="Cấu hình mở rộng dữ liệu theo từng loại bản ghi."
        />
        <Alert title="Chế độ chỉ xem">
          Vai trò hiện tại không thể thay đổi định nghĩa trường.
        </Alert>
        <CustomFieldManager definitions={definitions} canManage={false} />
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quản trị"
        title="Trường tùy chỉnh"
        description="Tạo trường mở rộng có kiểu dữ liệu, validation, thứ tự và trạng thái riêng cho workspace."
      />
      <CustomFieldManager definitions={definitions} />
    </div>
  );
}
