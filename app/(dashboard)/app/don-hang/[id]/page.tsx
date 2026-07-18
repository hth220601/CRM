import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { PageHeader } from "@/src/components/entity/page-header";
import { DeliveryForm } from "@/src/components/orders/delivery-form";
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
import {
  createPaymentScheduleAction,
  transitionOrderAction,
} from "@/src/server/actions/orders";
import { getOrderDetail } from "@/src/server/queries/orders";

type SearchParams = Record<string, string | string[] | undefined>;
const money = (value: string, currency: string) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);
const nextStatuses: Record<string, string[]> = {
  draft: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["cancelled"],
  partially_delivered: ["cancelled"],
  delivered: ["completed"],
};

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/don-hang/${id}`);
  }
  if (!hasPermission(session.context.permissions, "orders.read")) {
    redirect("/app?error=forbidden");
  }
  const order = await getOrderDetail(session.context, id);
  if (!order) notFound();
  const query = await searchParams;
  const canWrite = hasPermission(session.context.permissions, "orders.write");
  const canDeliver = hasPermission(
    session.context.permissions,
    "deliveries.write",
  );
  const canPay = hasPermission(session.context.permissions, "payments.write");
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={order.customerName}
        title={`Đơn hàng ${order.number}`}
        description={`Ngày đơn ${order.orderDate} · giao dự kiến ${order.expectedDeliveryDate ?? "chưa đặt"}`}
        secondaryActions={[
          ...(order.sourceQuotationId
            ? [
                {
                  label: "Mở báo giá nguồn",
                  href: `/app/bao-gia/${order.sourceQuotationId}`,
                },
              ]
            : []),
          { label: "Công nợ", href: "/app/thanh-toan" },
        ]}
      />
      {Object.keys(query).length ? (
        <Alert tone="success">Thao tác đơn hàng đã hoàn tất.</Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Badge tone="primary">{order.status}</Badge>
        <Badge>{order.deliveryStatus}</Badge>
        <Badge tone={order.paymentStatus === "paid" ? "success" : "warning"}>
          {order.paymentStatus}
        </Badge>
        {canWrite
          ? (nextStatuses[order.status] ?? []).map((target) => (
              <form key={target} action={transitionOrderAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="targetStatus" value={target} />
                <SubmitButton
                  variant={target === "cancelled" ? "danger" : "outline"}
                  size="sm"
                  pendingLabel="Đang cập nhật..."
                >
                  {target}
                </SubmitButton>
              </form>
            ))
          : null}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Dòng hàng</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="pb-3">Hàng hóa</th>
                <th className="pb-3 text-right">Đặt</th>
                <th className="pb-3 text-right">Đã giao</th>
                <th className="pb-3 text-right">Đơn giá</th>
                <th className="pb-3 text-right">Thành tiền</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-3">
                    <strong>{item.name}</strong>
                    <span className="block text-xs text-muted">{item.sku}</span>
                  </td>
                  <td className="py-3 text-right">{item.quantity}</td>
                  <td className="py-3 text-right">{item.deliveredQuantity}</td>
                  <td className="py-3 text-right">
                    {money(item.unitPrice, order.currencyCode)}
                  </td>
                  <td className="py-3 text-right font-semibold">
                    {money(item.grossAmount, order.currencyCode)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-5 text-right text-xl font-semibold text-primary">
            Tổng: {money(order.grandTotal, order.currencyCode)}
          </p>
        </CardContent>
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        {canDeliver &&
        ["confirmed", "processing", "partially_delivered"].includes(
          order.status,
        ) ? (
          <Card>
            <CardHeader>
              <CardTitle>Giao hàng một phần</CardTitle>
            </CardHeader>
            <CardContent>
              <DeliveryForm orderId={order.id} items={order.items} />
            </CardContent>
          </Card>
        ) : null}
        {canPay && order.status !== "cancelled" ? (
          <Card>
            <CardHeader>
              <CardTitle>Thêm lịch thanh toán</CardTitle>
            </CardHeader>
            <CardContent>
              <form action={createPaymentScheduleAction} className="grid gap-3">
                <input type="hidden" name="orderId" value={order.id} />
                <input
                  name="description"
                  placeholder="Mô tả đợt thanh toán"
                  className="min-h-10 rounded-xl border border-border px-3 text-sm"
                />
                <input
                  type="date"
                  name="dueDate"
                  required
                  className="min-h-10 rounded-xl border border-border px-3 text-sm"
                />
                <input
                  name="amount"
                  inputMode="decimal"
                  required
                  placeholder={`Số tiền (${order.currencyCode})`}
                  className="min-h-10 rounded-xl border border-border px-3 text-sm"
                />
                <SubmitButton pendingLabel="Đang tạo...">
                  Tạo lịch & khoản phải thu
                </SubmitButton>
              </form>
            </CardContent>
          </Card>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>Lịch giao hàng</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {order.deliveries.map((delivery) => (
              <div key={String(delivery.id)} className="rounded-xl border border-border p-3">
                <div className="flex justify-between">
                  <strong>{String(delivery.delivery_number)}</strong>
                  <Badge tone="success">{String(delivery.status)}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {String(delivery.carrier ?? "—")} · {String(delivery.tracking_number ?? "—")}
                </p>
              </div>
            ))}
            {!order.deliveries.length ? (
              <p className="py-6 text-center text-muted">Chưa có lần giao.</p>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Thanh toán & công nợ</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {order.schedules.map((schedule) => (
              <div key={String(schedule.id)} className="flex justify-between rounded-xl border border-border p-3">
                <span>
                  Đợt {String(schedule.installment_number)} · {String(schedule.due_date)}
                </span>
                <strong>
                  {money(String(schedule.amount), String(schedule.currency_code))}
                </strong>
              </div>
            ))}
            {order.receivables.map((receivable) => (
              <div key={String(receivable.id)} className="flex justify-between rounded-xl bg-app p-3">
                <span>Còn phải thu · {String(receivable.due_date)}</span>
                <strong>
                  {money(
                    String(receivable.outstanding_amount),
                    String(receivable.currency_code),
                  )}
                </strong>
              </div>
            ))}
            <Link href="/app/thanh-toan" className="mt-3 inline-block text-primary hover:underline">
              Mở trung tâm thanh toán
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
