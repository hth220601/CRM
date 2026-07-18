import { CrmCatalogManager } from "@/src/components/admin/crm-catalog-manager";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getCrmCatalogData } from "@/src/server/queries/crm-catalog";

export const dynamic = "force-dynamic";

export default async function CrmCatalogPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể tải danh mục">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (!hasPermission(session.context.permissions, "customers.read")) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Bạn không có quyền xem danh mục khách hàng.
      </Alert>
    );
  }

  const data = await getCrmCatalogData(session.context);
  const canManage = hasPermission(
    session.context.permissions,
    "settings.manage",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quản trị"
        title="Danh mục CRM"
        description="Danh sách loại và nguồn khách hàng thuộc riêng workspace, dùng nhất quán trong biểu mẫu và báo cáo."
      />
      {!canManage ? (
        <Alert title="Chế độ chỉ xem">
          Vai trò hiện tại không thể thay đổi danh mục.
        </Alert>
      ) : null}
      <CrmCatalogManager
        customerTypes={data.customerTypes}
        customerSources={data.customerSources}
        canManage={canManage}
      />
    </div>
  );
}
