import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { Pagination } from "@/src/components/entity/pagination";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getQuotationList } from "@/src/server/queries/quotations";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (params: SearchParams, key: string) => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};
const money = (value: string, currency: string) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);

export default async function QuotationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/bao-gia");
  }
  if (!hasPermission(session.context.permissions, "quotations.read")) {
    redirect("/app?error=forbidden");
  }
  const params = await searchParams;
  const search = first(params, "q");
  const status = first(params, "status");
  const page = Number(first(params, "page")) || 1;
  const result = await getQuotationList(session.context, {
    page,
    search,
    status,
  });
  const canWrite = hasPermission(
    session.context.permissions,
    "quotations.write",
  );
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bán hàng"
        title="Báo giá"
        description="Soạn phiên bản, kiểm soát phê duyệt và chuyển báo giá được chấp thuận thành đơn hàng."
        primaryAction={
          canWrite
            ? { label: "Tạo báo giá", href: "/app/bao-gia/new" }
            : undefined
        }
      />
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4"
      >
        <label className="grid min-w-64 flex-1 gap-1 text-xs font-semibold text-muted">
          Tìm số báo giá
          <input
            name="q"
            defaultValue={search ?? ""}
            className="min-h-10 rounded-xl border border-border px-3 text-sm"
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Trạng thái
          <select
            name="status"
            defaultValue={status ?? ""}
            className="min-h-10 rounded-xl border border-border bg-surface px-3 text-sm"
          >
            <option value="">Tất cả</option>
            {[
              "draft",
              "pending_approval",
              "approved",
              "sent",
              "viewed",
              "accepted",
              "rejected",
              "expired",
              "cancelled",
            ].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <button className={buttonVariants({ size: "sm" })}>Áp dụng</button>
      </form>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-app text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Báo giá</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Phiên bản</th>
                <th className="px-4 py-3">Hiệu lực</th>
                <th className="px-4 py-3">Tổng tiền</th>
                <th className="px-4 py-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.rows.map((quote) => (
                <tr key={quote.id}>
                  <td className="px-4 py-4">
                    <Link
                      href={`/app/bao-gia/${quote.id}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {quote.number}
                    </Link>
                  </td>
                  <td className="px-4 py-4">{quote.customerName}</td>
                  <td className="px-4 py-4">V{quote.versionNumber}</td>
                  <td className="px-4 py-4">{quote.validUntil ?? "—"}</td>
                  <td className="px-4 py-4 font-semibold">
                    {money(quote.grandTotal, quote.currencyCode)}
                  </td>
                  <td className="px-4 py-4">
                    <Badge tone={quote.status === "accepted" ? "success" : "primary"}>
                      {quote.status}
                    </Badge>
                  </td>
                </tr>
              ))}
              {!result.rows.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-16 text-center text-muted">
                    Chưa có báo giá phù hợp.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <Pagination
          pathname="/app/bao-gia"
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          searchParams={{ q: search, status }}
        />
      </div>
    </div>
  );
}
