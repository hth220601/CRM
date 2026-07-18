import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { WorkbenchView } from "@/src/components/workbench/workbench-view";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getWorkbenchData } from "@/src/server/queries/activities";

export default async function WorkbenchPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/ban-lam-viec");
  }
  if (!hasPermission(session.context.permissions, "activities.read")) {
    redirect("/app?error=forbidden");
  }
  const data = await getWorkbenchData(session.context);
  const canWrite = hasPermission(
    session.context.permissions,
    "activities.write",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Hôm nay"
        title="Bàn làm việc"
        description="Tập trung vào việc quá hạn, việc đến hạn và lịch hẹn sắp tới."
        primaryAction={
          canWrite
            ? { label: "Thêm hoạt động", href: "/app/hoat-dong/new" }
            : undefined
        }
        secondaryActions={[{ label: "Mở lịch", href: "/app/lich" }]}
      />
      <WorkbenchView
        data={data}
        canWrite={canWrite}
        timeZone={session.context.timezone}
      />
    </div>
  );
}
