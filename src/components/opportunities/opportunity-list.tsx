import Link from "next/link";
import { Eye, Pencil } from "lucide-react";
import { Pagination } from "@/src/components/entity/pagination";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import type {
  OpportunityFormOptions,
  OpportunityListFilters,
  OpportunityListResult,
} from "@/src/server/queries/opportunities";

const selectClass =
  "min-h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

function money(value: string, currency: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);
}

export function OpportunityList({
  result,
  filters,
  options,
  canWrite,
}: {
  result: OpportunityListResult;
  filters: OpportunityListFilters;
  options: OpportunityFormOptions;
  canWrite: boolean;
}) {
  return (
    <div className="space-y-4">
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card"
      >
        <input type="hidden" name="view" value="list" />
        <label className="grid min-w-64 flex-1 gap-1 text-xs font-semibold text-muted">
          Tìm cơ hội
          <input
            name="q"
            defaultValue={filters.search ?? ""}
            placeholder="Tên, mã hoặc nội dung..."
            className={selectClass}
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Pipeline
          <select
            name="pipeline"
            defaultValue={filters.pipelineId ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            {options.pipelines.map((pipeline) => (
              <option key={pipeline.id} value={pipeline.id}>
                {pipeline.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Giai đoạn
          <select
            name="stage"
            defaultValue={filters.stageId ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            {options.stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Kết quả
          <select
            name="status"
            defaultValue={filters.status ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            <option value="open">Đang mở</option>
            <option value="won">Đã thắng</option>
            <option value="lost">Đã thua</option>
          </select>
        </label>
        <button className={buttonVariants({ size: "sm" })}>Áp dụng</button>
        <Link
          href="/app/co-hoi?view=list"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Đặt lại
        </Link>
      </form>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-app/70 text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Cơ hội</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Giai đoạn</th>
                <th className="px-4 py-3">Giá trị</th>
                <th className="px-4 py-3">Dự kiến chốt</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.rows.map((opportunity) => (
                <tr key={opportunity.id} className="hover:bg-primary/[0.025]">
                  <td className="px-4 py-4">
                    <Link
                      href={`/app/co-hoi/${opportunity.id}`}
                      className="font-semibold hover:text-primary"
                    >
                      {opportunity.name}
                    </Link>
                    <p className="mt-1 font-mono text-xs text-muted">
                      {opportunity.code}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    {opportunity.customerName ?? "—"}
                  </td>
                  <td className="px-4 py-4">
                    <Badge
                      tone={
                        opportunity.stageType === "won"
                          ? "success"
                          : opportunity.stageType === "lost"
                            ? "danger"
                            : "primary"
                      }
                    >
                      {opportunity.stageName}
                    </Badge>
                    <p className="mt-1 text-xs text-muted">
                      {opportunity.probability}%
                    </p>
                  </td>
                  <td className="px-4 py-4 font-semibold">
                    {money(opportunity.expectedValue, opportunity.currencyCode)}
                  </td>
                  <td className="px-4 py-4 text-muted">
                    {opportunity.expectedCloseDate
                      ? new Intl.DateTimeFormat("vi-VN").format(
                          new Date(`${opportunity.expectedCloseDate}T00:00:00`),
                        )
                      : "—"}
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-1">
                      <Link
                        href={`/app/co-hoi/${opportunity.id}`}
                        className={buttonVariants({
                          variant: "ghost",
                          size: "icon",
                        })}
                        aria-label={`Xem ${opportunity.name}`}
                      >
                        <Eye />
                      </Link>
                      {canWrite ? (
                        <Link
                          href={`/app/co-hoi/${opportunity.id}/edit`}
                          className={buttonVariants({
                            variant: "ghost",
                            size: "icon",
                          })}
                          aria-label={`Sửa ${opportunity.name}`}
                        >
                          <Pencil />
                        </Link>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {result.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center text-muted">
                    Không có cơ hội phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <Pagination
          pathname="/app/co-hoi"
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          searchParams={{
            view: "list",
            q: filters.search,
            pipeline: filters.pipelineId,
            stage: filters.stageId,
            status: filters.status,
          }}
        />
      </div>
    </div>
  );
}
