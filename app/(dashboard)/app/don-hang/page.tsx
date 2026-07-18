import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { Pagination } from "@/src/components/entity/pagination";
import { Badge } from "@/src/components/ui/badge";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getOrderList } from "@/src/server/queries/orders";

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

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/don-hang");
  }
  if (!hasPermission(session.context.permissions, "orders.read")) {
    redirect("/app?error=forbidden");
  }
  const params = await searchParams;
  const search = first(params, "q");
  const status = first(params, "status");
  const result = await getOrderList(session.context, {
    page: Number(first(params, "page")) || 1,
    search,
    status,
  });
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Thực hiện bán hàng"
        title="Đơn hàng"
        description="Theo dõi xác nhận, xử lý, giao hàng và tình trạng thanh toán."
      />
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4"
      >
        <label className="grid min-w-64 flex-1 gap-1 text-xs font-semibold text-muted">
          Tìm số đơn hàng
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
              "confirmed",
              "processing",
              "partially_delivered",
              "delivered",
              "completed",
              "cancelled",
            ].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <button className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white">
          Áp dụng
        </button>
      </form>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] text-left text-sm">
            <thead className="bg-app text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Đơn hàng</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Ngày đơn</th>
                <th className="px-4 py-3">Tổng tiền</th>
                <th className="px-4 py-3">Thực hiện</th>
                <th className="px-4 py-3">Thanh toán</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.rows.map((order) => (
                <tr key={order.id}>
                  <td className="px-4 py-4">
                    <Link
                      href={`/app/don-hang/${order.id}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {order.number}
                    </Link>
                  </td>
                  <td className="px-4 py-4">{order.customerName}</td>
                  <td className="px-4 py-4">{order.orderDate}</td>
                  <td className="px-4 py-4 font-semibold">
                    {money(order.grandTotal, order.currencyCode)}
                  </td>
                  <td className="px-4 py-4">
                    <Badge tone="primary">{order.status}</Badge>
                    <Badge className="ml-1">{order.deliveryStatus}</Badge>
                  </td>
                  <td className="px-4 py-4">
                    <Badge
                      tone={order.paymentStatus === "paid" ? "success" : "warning"}
                    >
                      {order.paymentStatus}
                    </Badge>
                  </td>
                </tr>
              ))}
              {!result.rows.length ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-muted">
                    Chưa có đơn hàng phù hợp.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <Pagination
          pathname="/app/don-hang"
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          searchParams={{ q: search, status }}
        />
      </div>
    </div>
  );
}
