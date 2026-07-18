import { redirect } from "next/navigation";
import { ActivityForm } from "@/src/components/activities/activity-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createActivityAction } from "@/src/server/actions/activities";
import { getActivityFormOptions } from "@/src/server/queries/activities";

export default async function NewActivityPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/hoat-dong/new");
  }
  if (!hasPermission(session.context.permissions, "activities.write")) {
    redirect("/app/hoat-dong?error=forbidden");
  }
  const options = await getActivityFormOptions(session.context);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Hoạt động"
        title="Thêm hoạt động"
        description="Tạo một đầu việc có thời hạn và gắn với đúng ngữ cảnh CRM."
      />
      <ActivityForm
        action={createActivityAction}
        options={options}
        timeZone={session.context.timezone}
      />
    </div>
  );
}
