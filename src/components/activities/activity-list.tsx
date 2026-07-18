import Link from "next/link";
import { Eye, Pencil } from "lucide-react";
import { ActivityQuickActions } from "@/src/components/activities/activity-quick-actions";
import { Pagination } from "@/src/components/entity/pagination";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import type {
  ActivityFormOptions,
  ActivityListFilters,
  ActivityListResult,
} from "@/src/server/queries/activities";

const selectClass =
  "min-h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

function formatDate(value: string | null, timeZone: string) {
  if (!value) return "Chưa đặt";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

const priorityTone = (priority: string) =>
  priority === "urgent" || priority === "high" ? "danger" : "neutral";

export function ActivityList({
  result,
  filters,
  options,
  canWrite,
  timeZone,
}: {
  result: ActivityListResult;
  filters: ActivityListFilters;
  options: ActivityFormOptions;
  canWrite: boolean;
  timeZone: string;
}) {
  const preserved = {
    q: filters.search,
    status: filters.status,
    priority: filters.priority,
    type: filters.typeId,
    from: filters.from,
    to: filters.to,
  };

  return (
    <div className="space-y-4">
      <form
        method="get"
        className="grid gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card sm:grid-cols-2 xl:grid-cols-7"
      >
        <label className="grid gap-1 text-xs font-semibold text-muted sm:col-span-2">
          Tìm hoạt động
          <input
            name="q"
            defaultValue={filters.search ?? ""}
            placeholder="Tiêu đề hoạt động..."
            className={selectClass}
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Trạng thái
          <select
            name="status"
            defaultValue={filters.status ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            <option value="open">Đang mở</option>
            <option value="in_progress">Đang thực hiện</option>
            <option value="completed">Hoàn thành</option>
            <option value="cancelled">Đã hủy</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Ưu tiên
          <select
            name="priority"
            defaultValue={filters.priority ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            <option value="urgent">Khẩn cấp</option>
            <option value="high">Cao</option>
            <option value="normal">Bình thường</option>
            <option value="low">Thấp</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Loại
          <select
            name="type"
            defaultValue={filters.typeId ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            {options.types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Từ ngày
          <input
            type="date"
            name="from"
            defaultValue={filters.from ?? ""}
            className={selectClass}
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Đến ngày
          <input
            type="date"
            name="to"
            defaultValue={filters.to ?? ""}
            className={selectClass}
          />
        </label>
        <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-7">
          <button className={buttonVariants({ size: "sm" })}>Áp dụng</button>
          <Link
            href="/app/hoat-dong"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Đặt lại
          </Link>
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-app/70 text-xs font-semibold text-muted">
              <tr>
                <th className="px-4 py-3">Hoạt động</th>
                <th className="px-4 py-3">Liên kết</th>
                <th className="px-4 py-3">Thời hạn</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.rows.map((activity) => (
                <tr key={activity.id} className="align-top hover:bg-primary/[0.025]">
                  <td className="px-4 py-4">
                    <Link
                      href={`/app/hoat-dong/${activity.id}`}
                      className="font-semibold text-foreground hover:text-primary"
                    >
                      {activity.title}
                    </Link>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge>{activity.typeName}</Badge>
                      <Badge tone={priorityTone(activity.priority)}>
                        {activity.priority}
                      </Badge>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-muted">
                    <p>{activity.customerName ?? "Không có khách hàng"}</p>
                    <p className="mt-1 text-xs">
                      {activity.opportunityName ?? activity.contactName ?? "—"}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p>{formatDate(activity.dueAt, timeZone)}</p>
                    <p className="mt-1 text-xs text-muted">
                      Bắt đầu: {formatDate(activity.startsAt, timeZone)}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <Badge
                      tone={
                        activity.status === "completed"
                          ? "success"
                          : activity.status === "cancelled"
                            ? "danger"
                            : "primary"
                      }
                    >
                      {activity.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-1">
                      <Link
                        href={`/app/hoat-dong/${activity.id}`}
                        className={buttonVariants({
                          variant: "ghost",
                          size: "icon",
                        })}
                        aria-label={`Xem ${activity.title}`}
                      >
                        <Eye className="size-4" />
                      </Link>
                      {canWrite ? (
                        <Link
                          href={`/app/hoat-dong/${activity.id}/edit`}
                          className={buttonVariants({
                            variant: "ghost",
                            size: "icon",
                          })}
                          aria-label={`Sửa ${activity.title}`}
                        >
                          <Pencil className="size-4" />
                        </Link>
                      ) : null}
                    </div>
                    {canWrite ? (
                      <div className="mt-2">
                        <ActivityQuickActions
                          activityId={activity.id}
                          status={activity.status}
                          dueAt={activity.dueAt}
                          returnTo="/app/hoat-dong"
                        />
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
              {result.rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-16 text-center text-muted">
                    Không có hoạt động phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <Pagination
          pathname="/app/hoat-dong"
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          searchParams={preserved}
        />
      </div>
    </div>
  );
}
