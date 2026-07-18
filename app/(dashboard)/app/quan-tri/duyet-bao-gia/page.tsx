import { ApprovalRuleManager } from "@/src/components/admin/approval-rule-manager";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getQuotationApprovalConfiguration } from "@/src/server/queries/approval-rules";

export const dynamic = "force-dynamic";

export default async function QuotationApprovalConfigurationPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể tải quy trình duyệt">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }

  const canRead =
    hasPermission(session.context.permissions, "settings.read") &&
    hasPermission(session.context.permissions, "members.read") &&
    hasPermission(session.context.permissions, "quotations.read");
  if (!canRead) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Bạn cần quyền xem cấu hình, thành viên và báo giá để mở quy trình duyệt.
      </Alert>
    );
  }

  const data = await getQuotationApprovalConfiguration(session.context);
  const canManage = hasPermission(
    session.context.permissions,
    "settings.manage",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quản trị báo giá"
        title="Quy trình duyệt báo giá"
        description="Thiết lập ngưỡng chiết khấu, biên lợi nhuận, giá trị và chuỗi người duyệt riêng cho workspace. Quy tắc có độ ưu tiên cao nhất phù hợp với báo giá sẽ được áp dụng."
      />
      {!canManage ? (
        <Alert title="Chế độ chỉ xem">
          Vai trò hiện tại không thể thay đổi quy trình duyệt.
        </Alert>
      ) : null}
      <ApprovalRuleManager data={data} canManage={canManage} />
    </div>
  );
}

