import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { PaymentForm } from "@/src/components/payments/payment-form";
import { Badge } from "@/src/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { buttonVariants } from "@/src/components/ui/button";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getPaymentWorkspace } from "@/src/server/queries/payments";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (params: SearchParams, key: string) => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};
const money = (value: string | number, currency: string) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/thanh-toan");
  }
  if (!hasPermission(session.context.permissions, "payments.read")) {
    redirect("/app?error=forbidden");
  }
  const params = await searchParams;
  const view = first(params, "view") === "payments" ? "payments" : "receivables";
  const overdue = first(params, "overdue") === "true";
  const data = await getPaymentWorkspace(session.context, { view, overdue });
  const canWrite = hasPermission(session.context.permissions, "payments.write");
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tài chính bán hàng"
        title="Thanh toán & công nợ"
        description="Theo dõi phải thu, khoản quá hạn và phân bổ thanh toán theo từng đơn."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <p className="text-sm text-muted">Tổng còn phải thu</p>
            <p className="mt-2 text-2xl font-semibold">
              {money(data.totalOutstanding, session.context.currencyCode)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <p className="text-sm text-muted">Đã quá hạn</p>
            <p className="mt-2 text-2xl font-semibold text-danger-strong">
              {money(data.overdueOutstanding, session.context.currencyCode)}
            </p>
          </CardContent>
        </Card>
      </div>
      <nav className="flex flex-wrap gap-2">
        <Link
          href="/app/thanh-toan"
          className={buttonVariants({
            variant: view === "receivables" && !overdue ? "secondary" : "outline",
            size: "sm",
          })}
        >
          Khoản phải thu
        </Link>
        <Link
          href="/app/thanh-toan?overdue=true"
          className={buttonVariants({
            variant: overdue ? "secondary" : "outline",
            size: "sm",
          })}
        >
          Quá hạn
        </Link>
        <Link
          href="/app/thanh-toan?view=payments"
          className={buttonVariants({
            variant: view === "payments" ? "secondary" : "outline",
            size: "sm",
          })}
        >
          Lịch sử thanh toán
        </Link>
      </nav>
      {view === "receivables" ? (
        <Card>
          <CardHeader>
            <CardTitle>{overdue ? "Khoản quá hạn" : "Khoản phải thu mở"}</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="pb-3">Khách hàng</th>
                  <th className="pb-3">Đơn hàng</th>
                  <th className="pb-3">Đến hạn</th>
                  <th className="pb-3 text-right">Gốc</th>
                  <th className="pb-3 text-right">Còn lại</th>
                  <th className="pb-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.receivables.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3">{item.customerName}</td>
                    <td className="py-3">
                      <Link
                        href={`/app/don-hang/${item.orderId}`}
                        className="text-primary hover:underline"
                      >
                        {item.orderNumber}
                      </Link>
                    </td>
                    <td className="py-3">{item.dueDate}</td>
                    <td className="py-3 text-right">
                      {money(item.originalAmount, item.currencyCode)}
                    </td>
                    <td className="py-3 text-right font-semibold">
                      {money(item.outstandingAmount, item.currencyCode)}
                    </td>
                    <td className="py-3">
                      <Badge tone={item.dueDate < new Date().toISOString().slice(0, 10) ? "danger" : "warning"}>
                        {item.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {!data.receivables.length ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-muted">
                      Không có khoản phải thu phù hợp.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Lịch sử thanh toán</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.payments.map((payment) => (
              <div
                key={payment.id}
                className="grid gap-2 rounded-xl border border-border p-4 sm:grid-cols-4"
              >
                <strong>{payment.number}</strong>
                <span>{payment.customerName}</span>
                <span>{new Intl.DateTimeFormat("vi-VN").format(new Date(payment.receivedAt))}</span>
                <span className="text-right font-semibold">
                  {money(payment.amount, payment.currencyCode)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Ghi nhận thanh toán & phân bổ</CardTitle>
          </CardHeader>
          <CardContent>
            <PaymentForm
              customers={data.customers}
              receivables={data.receivables}
              defaultCurrency={session.context.currencyCode}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
