import { redirect } from "next/navigation";
import { ActivityList } from "@/src/components/activities/activity-list";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getActivityFormOptions,
  getActivityList,
  type ActivityListFilters,
} from "@/src/server/queries/activities";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (params: SearchParams, key: string) => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};
const pageValue = (value: string | undefined) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
};

export default async function ActivitiesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/hoat-dong");
  }
  if (!hasPermission(session.context.permissions, "activities.read")) {
    redirect("/app?error=forbidden");
  }

  const params = await searchParams;
  const filters: ActivityListFilters = {
    page: pageValue(first(params, "page")),
    search: first(params, "q"),
    status: first(params, "status"),
    priority: first(params, "priority"),
    typeId: first(params, "type"),
    from: first(params, "from"),
    to: first(params, "to"),
    sort: first(params, "sort"),
    direction: first(params, "direction"),
  };
  const [result, options] = await Promise.all([
    getActivityList(session.context, filters),
    getActivityFormOptions(session.context),
  ]);
  const canWrite = hasPermission(
    session.context.permissions,
    "activities.write",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Làm việc"
        title="Hoạt động"
        description="Quản lý nhiệm vụ, cuộc gọi, cuộc họp và mọi điểm chạm cần theo dõi."
        primaryAction={
          canWrite
            ? { label: "Thêm hoạt động", href: "/app/hoat-dong/new" }
            : undefined
        }
        secondaryActions={[
          { label: "Xem lịch", href: "/app/lich" },
          { label: "Bàn làm việc", href: "/app/ban-lam-viec" },
        ]}
      />
      <ActivityList
        result={result}
        filters={filters}
        options={options}
        canWrite={canWrite}
        timeZone={session.context.timezone}
      />
    </div>
  );
}
