import Link from "next/link";
import {
  CalendarClock,
  CheckCircle2,
  Clock3,
  Flame,
} from "lucide-react";
import { ActivityQuickActions } from "@/src/components/activities/activity-quick-actions";
import { Badge } from "@/src/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import type { WorkbenchData } from "@/src/server/queries/activities";

function formatDate(value: string | null, timeZone: string) {
  if (!value) return "Chưa đặt hạn";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

export function WorkbenchView({
  data,
  canWrite,
  timeZone,
}: {
  data: WorkbenchData;
  canWrite: boolean;
  timeZone: string;
}) {
  const metrics = [
    {
      label: "Quá hạn",
      value: data.overdueCount,
      icon: Flame,
      tone: "text-danger-strong bg-danger/10",
    },
    {
      label: "Đến hạn hôm nay",
      value: data.dueTodayCount,
      icon: Clock3,
      tone: "text-warning-strong bg-warning/10",
    },
    {
      label: "Sắp tới",
      value: data.upcomingCount,
      icon: CalendarClock,
      tone: "text-primary bg-primary/10",
    },
    {
      label: "Đã xong hôm nay",
      value: data.completedTodayCount,
      icon: CheckCircle2,
      tone: "text-success-strong bg-success/10",
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <Card key={metric.label}>
            <CardContent className="flex items-center justify-between pt-5 sm:pt-6">
              <div>
                <p className="text-sm text-muted">{metric.label}</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums">
                  {metric.value}
                </p>
              </div>
              <span className={`grid size-11 place-items-center rounded-xl ${metric.tone}`}>
                <metric.icon className="size-5" />
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_0.65fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Việc cần ưu tiên</CardTitle>
            <Link
              href="/app/hoat-dong?status=open"
              className="text-sm font-semibold text-primary hover:underline"
            >
              Xem tất cả
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.priorityTasks.map((activity) => (
              <article
                key={activity.id}
                className="rounded-xl border border-border p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <Link
                      href={`/app/hoat-dong/${activity.id}`}
                      className="font-semibold hover:text-primary"
                    >
                      {activity.title}
                    </Link>
                    <p className="mt-1 text-xs text-muted">
                      {activity.customerName ?? activity.typeName} ·{" "}
                      {formatDate(activity.dueAt, timeZone)}
                    </p>
                    <Badge
                      className="mt-2"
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
                  {canWrite ? (
                    <ActivityQuickActions
                      activityId={activity.id}
                      status={activity.status}
                      dueAt={activity.dueAt}
                      returnTo="/app/ban-lam-viec"
                    />
                  ) : null}
                </div>
              </article>
            ))}
            {data.priorityTasks.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted">
                Không còn việc mở trong tuần tới.
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Lịch sắp tới</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.upcomingSchedule.map((activity) => (
              <Link
                key={activity.id}
                href={`/app/hoat-dong/${activity.id}`}
                className="block rounded-xl border border-border p-3 transition hover:border-primary/30 hover:bg-primary-soft/30"
              >
                <p className="text-xs font-semibold text-primary">
                  {formatDate(activity.startsAt, timeZone)}
                </p>
                <p className="mt-1 truncate text-sm font-semibold">
                  {activity.title}
                </p>
                <p className="mt-1 truncate text-xs text-muted">
                  {activity.customerName ?? activity.typeName}
                </p>
              </Link>
            ))}
            {data.upcomingSchedule.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted">
                Chưa có lịch trong 7 ngày tới.
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
