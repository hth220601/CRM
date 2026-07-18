import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActivityQuickActions } from "@/src/components/activities/activity-quick-actions";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getActivityDetail } from "@/src/server/queries/activities";

type SearchParams = Record<string, string | string[] | undefined>;

function formatDate(value: string | null, timeZone: string) {
  if (!value) return "Chưa đặt";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

export default async function ActivityDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/hoat-dong/${id}`);
  }
  if (!hasPermission(session.context.permissions, "activities.read")) {
    redirect("/app?error=forbidden");
  }
  const activity = await getActivityDetail(session.context, id);
  if (!activity) notFound();
  const query = await searchParams;
  const canWrite = hasPermission(
    session.context.permissions,
    "activities.write",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={activity.typeName}
        title={activity.title}
        description={`${activity.customerName ?? "Không gắn khách hàng"} · ${activity.teamName ?? "Cá nhân phụ trách"}`}
        secondaryActions={
          canWrite
            ? [
                {
                  label: "Chỉnh sửa",
                  href: `/app/hoat-dong/${activity.id}/edit`,
                },
              ]
            : []
        }
      />
      {query.created ? (
        <Alert tone="success">Hoạt động đã được tạo.</Alert>
      ) : query.updated ? (
        <Alert tone="success">Thay đổi đã được lưu.</Alert>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">{activity.status}</Badge>
              <Badge
                tone={
                  activity.priority === "urgent" ||
                  activity.priority === "high"
                    ? "danger"
                    : "neutral"
                }
              >
                {activity.priority}
              </Badge>
            </div>
            <CardTitle className="pt-3">Nội dung</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm leading-7 text-muted-strong">
              {activity.content || "Chưa có nội dung chi tiết."}
            </p>
            {canWrite ? (
              <div className="mt-6 border-t border-border pt-4">
                <ActivityQuickActions
                  activityId={activity.id}
                  status={activity.status}
                  dueAt={activity.dueAt}
                  returnTo={`/app/hoat-dong/${activity.id}`}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Thời gian & liên kết</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm">
              <div>
                <dt className="text-muted">Bắt đầu</dt>
                <dd className="mt-1 font-semibold">
                  {formatDate(activity.startsAt, session.context.timezone)}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Hạn hoàn thành</dt>
                <dd className="mt-1 font-semibold">
                  {formatDate(activity.dueAt, session.context.timezone)}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Khách hàng</dt>
                <dd className="mt-1">
                  {activity.customerId ? (
                    <Link
                      href={`/app/khach-hang/${activity.customerId}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {activity.customerName}
                    </Link>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Cơ hội</dt>
                <dd className="mt-1">
                  {activity.opportunityId ? (
                    <Link
                      href={`/app/co-hoi/${activity.opportunityId}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {activity.opportunityName}
                    </Link>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
