import Link from "next/link";
import { CalendarRange, Filter, RotateCcw } from "lucide-react";
import type {
  DashboardRange,
  DashboardScope,
  ResolvedDashboardFilters,
} from "@/src/server/queries/dashboard";

const SCOPE_OPTIONS: Array<{ value: DashboardScope; label: string }> = [
  { value: "own", label: "Cá nhân" },
  { value: "team", label: "Đội nhóm" },
  { value: "organization", label: "Toàn công ty" },
];

const RANGE_OPTIONS: Array<{ value: DashboardRange; label: string }> = [
  { value: "today", label: "Hôm nay" },
  { value: "week", label: "Tuần này" },
  { value: "month", label: "Tháng này" },
  { value: "quarter", label: "Quý này" },
  { value: "year", label: "Năm nay" },
  { value: "custom", label: "Tùy chỉnh" },
];

const fieldClass =
  "h-10 min-w-0 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground outline-none transition hover:border-primary/30 focus:border-primary/50 focus:ring-3 focus:ring-primary/12";

export function DashboardFilters({
  filters,
}: {
  filters: ResolvedDashboardFilters;
}) {
  return (
    <form
      action="/app"
      method="get"
      className="rounded-2xl border border-border/80 bg-surface p-3 shadow-card"
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
        <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="min-w-0">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-strong">
              <Filter className="size-3.5" aria-hidden="true" />
              Phạm vi
            </span>
            <select
              name="scope"
              defaultValue={filters.scope}
              className={`${fieldClass} w-full`}
            >
              {SCOPE_OPTIONS.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                  disabled={!filters.allowedScopes.includes(option.value)}
                >
                  {option.label}
                  {!filters.allowedScopes.includes(option.value)
                    ? " — không có quyền"
                    : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-strong">
              <CalendarRange className="size-3.5" aria-hidden="true" />
              Thời gian
            </span>
            <select
              name="range"
              defaultValue={filters.range}
              className={`${fieldClass} w-full`}
            >
              {RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0">
            <span className="mb-1.5 block text-xs font-semibold text-muted-strong">
              Từ ngày
            </span>
            <input
              type="date"
              name="from"
              defaultValue={filters.from}
              max={filters.to}
              className={`${fieldClass} w-full`}
            />
          </label>
          <label className="min-w-0">
            <span className="mb-1.5 block text-xs font-semibold text-muted-strong">
              Đến ngày
            </span>
            <input
              type="date"
              name="to"
              defaultValue={filters.to}
              min={filters.from}
              className={`${fieldClass} w-full`}
            />
          </label>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/app"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted-strong outline-none transition hover:bg-ink/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-primary/20"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Đặt lại
          </Link>
          <button
            type="submit"
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white shadow-sm shadow-primary/20 outline-none transition hover:bg-primary-strong focus-visible:ring-3 focus-visible:ring-primary/25 xl:flex-none"
          >
            Áp dụng
          </button>
        </div>
      </div>
      <p className="mt-2 text-[11px] leading-4 text-muted">
        Ngày tùy chỉnh được sử dụng khi chọn “Tùy chỉnh”; phạm vi dài nhất là
        24 tháng.
      </p>
    </form>
  );
}
