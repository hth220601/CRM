import { RolePermissionForm } from "@/src/components/admin/role-permission-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getPermissionAdministration } from "@/src/server/queries/admin";

export const dynamic = "force-dynamic";

export default async function PermissionAdministrationPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể tải phân quyền">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (!hasPermission(session.context.permissions, "members.read")) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Bạn không có quyền xem vai trò trong workspace.
      </Alert>
    );
  }
  const data = await getPermissionAdministration(session.context);
  const canManage = hasPermission(
    session.context.permissions,
    "members.manage",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quản trị"
        title="Vai trò & quyền"
        description={`${data.roles.length} vai trò dùng ${data.permissions.length} quyền nghiệp vụ. RLS vẫn là lớp kiểm soát cuối cùng ở database.`}
      />
      {!canManage ? (
        <Alert title="Chế độ chỉ xem">
          Vai trò hiện tại không thể thay đổi ma trận quyền.
        </Alert>
      ) : null}
      <div className={canManage ? "space-y-5" : "pointer-events-none space-y-5 opacity-80"}>
        {data.roles.map((role) => (
          <RolePermissionForm
            key={role.id}
            role={role}
            permissions={data.permissions}
          />
        ))}
      </div>
    </div>
  );
}
