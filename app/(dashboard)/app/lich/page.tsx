import { redirect } from "next/navigation";
import { CalendarView } from "@/src/components/activities/calendar-view";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getCalendarActivities } from "@/src/server/queries/activities";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (params: SearchParams, key: string) => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/lich");
  }
  if (!hasPermission(session.context.permissions, "activities.read")) {
    redirect("/app?error=forbidden");
  }
  const params = await searchParams;
  const result = await getCalendarActivities(session.context, {
    view: first(params, "view"),
    date: first(params, "date"),
  });
  const canWrite = hasPermission(
    session.context.permissions,
    "activities.write",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Hoạt động"
        title="Lịch"
        description="Xem lịch ngày hoặc tuần theo múi giờ của workspace."
        primaryAction={
          canWrite
            ? { label: "Thêm hoạt động", href: "/app/hoat-dong/new" }
            : undefined
        }
        secondaryActions={[
          { label: "Danh sách", href: "/app/hoat-dong" },
        ]}
      />
      <CalendarView
        result={result}
        canWrite={canWrite}
        timeZone={session.context.timezone}
      />
    </div>
  );
}
