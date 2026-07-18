import { PageHeader } from "@/src/components/entity/page-header";
import { OrganizationSettingsForm } from "@/src/components/admin/organization-settings-form";
import { Alert } from "@/src/components/ui/alert";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getOrganizationSettings } from "@/src/server/queries/admin";

export const dynamic = "force-dynamic";

export default async function OrganizationSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ warning?: string | string[] }>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể tải cấu hình">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (!hasPermission(session.context.permissions, "organization.read")) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Bạn không có quyền xem thông tin doanh nghiệp.
      </Alert>
    );
  }

  const settings = await getOrganizationSettings(session.context);
  const params = await searchParams;
  const warning = Array.isArray(params.warning)
    ? params.warning[0]
    : params.warning;
  const canManage = hasPermission(
    session.context.permissions,
    "organization.manage",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quản trị"
        title="Thông tin & white-label"
        description="Cấu hình được áp dụng cho workspace hiện tại và các tài liệu phát hành sau khi lưu."
      />
      {warning === "onboarding-details" ? (
        <Alert tone="info" title="Workspace đã được tạo">
          Một phần thông tin hoặc logo chưa lưu được trong bước onboarding. Hãy
          kiểm tra lại các trường bên dưới và bấm “Lưu cấu hình”.
        </Alert>
      ) : null}
      {canManage ? (
        <OrganizationSettingsForm settings={settings} />
      ) : (
        <Alert title="Chế độ chỉ xem">
          Vai trò hiện tại có thể xem nhưng không thể thay đổi cấu hình.
        </Alert>
      )}
    </div>
  );
}
