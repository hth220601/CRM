import { notFound, redirect } from "next/navigation";
import { ActivityForm } from "@/src/components/activities/activity-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { updateActivityAction } from "@/src/server/actions/activities";
import {
  getActivityDetail,
  getActivityFormOptions,
} from "@/src/server/queries/activities";

export default async function EditActivityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/hoat-dong/${id}/edit`);
  }
  if (!hasPermission(session.context.permissions, "activities.write")) {
    redirect(`/app/hoat-dong/${id}?error=forbidden`);
  }
  const [activity, options] = await Promise.all([
    getActivityDetail(session.context, id),
    getActivityFormOptions(session.context),
  ]);
  if (!activity) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={activity.typeName}
        title={`Sửa ${activity.title}`}
        description="Cập nhật thời gian, ưu tiên và ngữ cảnh liên quan."
      />
      <ActivityForm
        action={updateActivityAction.bind(null, activity.id)}
        options={options}
        activity={activity}
        timeZone={session.context.timezone}
      />
    </div>
  );
}
