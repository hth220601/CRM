import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Download, GitFork, ShoppingCart } from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { PageHeader } from "@/src/components/entity/page-header";
import { QuotationEmailForm } from "@/src/components/quotations/quotation-email-form";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { ConfirmSubmitButton } from "@/src/components/workbench/confirm-submit-button";
import { isFeatureEnabled } from "@/src/lib/entitlements";
import { hasPermission } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  approveQuotationAction,
  cloneQuotationAction,
  convertQuotationToOrderAction,
  recordQuotationResponseAction,
  rejectQuotationAction,
  submitQuotationAction,
} from "@/src/server/actions/quotations";
import { getQuotationDetail } from "@/src/server/queries/quotations";

type SearchParams = Record<string, string | string[] | undefined>;
const money = (value: string, currency: string) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);

export default async function QuotationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/bao-gia/${id}`);
  }
  if (!hasPermission(session.context.permissions, "quotations.read")) {
    redirect("/app?error=forbidden");
  }
  const quote = await getQuotationDetail(session.context, id);
  if (!quote?.currentVersion) notFound();
  const query = await searchParams;
  const canWrite = hasPermission(
    session.context.permissions,
    "quotations.write",
  );
  const canApprove = hasPermission(
    session.context.permissions,
    "quotations.approve",
  );
  const canConvert = hasPermission(session.context.permissions, "orders.write");
  const supabase = await createServerSupabaseClient();
  const canExport =
    hasPermission(session.context.permissions, "quotations.export") &&
    Boolean(
      supabase &&
        (await isFeatureEnabled(
          supabase,
          session.context.organizationId,
          "exports",
        )),
    );
  const version = quote.currentVersion;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Phiên bản ${version.versionNumber}`}
        title={`Báo giá ${quote.number}`}
        description={`${quote.customerName} · hiệu lực đến ${version.validUntil ?? "không giới hạn"}`}
        secondaryActions={[
          ...(quote.status === "draft" && canWrite
            ? [
                {
                  label: "Tạo phiên bản mới",
                  href: `/app/bao-gia/${quote.id}/edit`,
                },
              ]
            : []),
          ...(canExport
            ? [
                {
                  label: "Tải PDF",
                  href: `/app/bao-gia/${quote.id}/pdf`,
                },
              ]
            : []),
        ]}
      />
      {Object.keys(query).some((key) =>
        ["created", "revised", "submitted", "approved", "rejected", "cloned"].includes(
          key,
        ),
      ) ? (
        <Alert tone="success">Thao tác đã hoàn tất.</Alert>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          tone={
            quote.status === "accepted"
              ? "success"
              : quote.status === "rejected" || quote.status === "cancelled"
                ? "danger"
                : "primary"
          }
        >
          {quote.status}
        </Badge>
        {canWrite ? (
          <form action={cloneQuotationAction}>
            <input type="hidden" name="quotationId" value={quote.id} />
            <SubmitButton variant="outline" size="sm" pendingLabel="Đang nhân bản...">
              <GitFork />
              Nhân bản
            </SubmitButton>
          </form>
        ) : null}
        {quote.status === "draft" && canWrite ? (
          <form action={submitQuotationAction} className="flex gap-2">
            <input type="hidden" name="quotationId" value={quote.id} />
            <input
              name="reason"
              placeholder="Lý do gửi duyệt (không bắt buộc)"
              className="min-h-8 rounded-lg border border-border px-3 text-xs"
            />
            <ConfirmSubmitButton confirmation="Gửi phiên bản hiện hành vào quy trình duyệt?">
              Gửi duyệt
            </ConfirmSubmitButton>
          </form>
        ) : null}
      </div>

      {quote.status === "pending_approval" &&
      quote.approvalRequest?.status === "pending" &&
      canApprove ? (
        <Card>
          <CardHeader>
            <CardTitle>Quyết định phê duyệt</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <form action={approveQuotationAction} className="grid gap-2">
              <input type="hidden" name="quotationId" value={quote.id} />
              <input
                type="hidden"
                name="approvalRequestId"
                value={quote.approvalRequest.id}
              />
              <textarea
                name="comment"
                placeholder="Ý kiến duyệt"
                className="min-h-20 rounded-xl border border-border p-3 text-sm"
              />
              <SubmitButton pendingLabel="Đang duyệt...">Phê duyệt</SubmitButton>
            </form>
            <form action={rejectQuotationAction} className="grid gap-2">
              <input type="hidden" name="quotationId" value={quote.id} />
              <input
                type="hidden"
                name="approvalRequestId"
                value={quote.approvalRequest.id}
              />
              <textarea
                name="comment"
                required
                placeholder="Lý do từ chối *"
                className="min-h-20 rounded-xl border border-border p-3 text-sm"
              />
              <ConfirmSubmitButton
                confirmation="Từ chối yêu cầu duyệt này?"
                className="border border-danger/20 text-danger-strong"
              >
                Từ chối
              </ConfirmSubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="pt-5 sm:pt-6">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="pb-3">#</th>
                  <th className="pb-3">Hàng hóa</th>
                  <th className="pb-3 text-right">SL</th>
                  <th className="pb-3 text-right">Đơn giá</th>
                  <th className="pb-3 text-right">Chiết khấu</th>
                  <th className="pb-3 text-right">VAT</th>
                  <th className="pb-3 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {version.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3">{item.lineNumber}</td>
                    <td className="py-3">
                      <strong>{item.name}</strong>
                      <span className="block text-xs text-muted">{item.sku}</span>
                    </td>
                    <td className="py-3 text-right">{item.quantity}</td>
                    <td className="py-3 text-right">
                      {money(item.unitPrice, version.currencyCode)}
                    </td>
                    <td className="py-3 text-right">
                      {money(item.discountAmount, version.currencyCode)}
                    </td>
                    <td className="py-3 text-right">{item.vatRate}%</td>
                    <td className="py-3 text-right font-semibold">
                      {money(item.grossAmount, version.currencyCode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto mt-5 grid max-w-sm gap-2 border-t border-border pt-4 text-sm">
            <div className="flex justify-between">
              <dt>Tạm tính</dt>
              <dd>{money(version.subtotal, version.currencyCode)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Chiết khấu</dt>
              <dd>-{money(version.discountTotal, version.currencyCode)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Thuế</dt>
              <dd>{money(version.taxTotal, version.currencyCode)}</dd>
            </div>
            <div className="flex justify-between text-lg font-semibold text-primary">
              <dt>Tổng cộng</dt>
              <dd>{money(version.grandTotal, version.currencyCode)}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {canExport && ["approved", "sent", "viewed"].includes(quote.status) ? (
          <Card>
            <CardHeader>
              <CardTitle>Gửi PDF qua email</CardTitle>
            </CardHeader>
            <CardContent>
              <QuotationEmailForm
                quotationId={quote.id}
                versionId={version.id}
                recipient={quote.contactEmail ?? ""}
              />
              <Link
                href={`/app/bao-gia/${quote.id}/pdf`}
                className={`${buttonVariants({ variant: "outline" })} mt-3 w-full`}
              >
                <Download />
                Tải PDF
              </Link>
            </CardContent>
          </Card>
        ) : null}
        {["sent", "viewed"].includes(quote.status) && canWrite ? (
          <Card>
            <CardHeader>
              <CardTitle>Phản hồi khách hàng</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {["viewed", "accepted", "rejected"].map((eventType) => (
                <form key={eventType} action={recordQuotationResponseAction}>
                  <input type="hidden" name="quotationId" value={quote.id} />
                  <input type="hidden" name="eventType" value={eventType} />
                  <input type="hidden" name="actorName" value={quote.contactName ?? ""} />
                  <input type="hidden" name="actorEmail" value={quote.contactEmail ?? ""} />
                  <ConfirmSubmitButton
                    confirmation={`Ghi nhận phản hồi ${eventType}?`}
                    className="w-full border border-border"
                  >
                    Ghi nhận: {eventType}
                  </ConfirmSubmitButton>
                </form>
              ))}
            </CardContent>
          </Card>
        ) : null}
        {["approved", "accepted"].includes(quote.status) && canConvert ? (
          <Card>
            <CardHeader>
              <CardTitle>Chuyển thành đơn hàng</CardTitle>
            </CardHeader>
            <CardContent>
              {quote.orderId ? (
                <Link
                  href={`/app/don-hang/${quote.orderId}`}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  Mở đơn hàng hiện có
                </Link>
              ) : (
                <form action={convertQuotationToOrderAction} className="grid gap-3">
                  <input type="hidden" name="quotationId" value={quote.id} />
                  <label className="grid gap-2 text-sm font-semibold">
                    Ngày giao dự kiến
                    <input
                      type="date"
                      name="expectedDeliveryDate"
                      className="min-h-10 rounded-xl border border-border px-3"
                    />
                  </label>
                  <SubmitButton pendingLabel="Đang chuyển...">
                    <ShoppingCart />
                    Tạo đơn hàng
                  </SubmitButton>
                </form>
              )}
            </CardContent>
          </Card>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>Lịch sử phiên bản & gửi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {quote.versions.map((item) => (
              <div key={item.id} className="flex justify-between rounded-lg border border-border p-3">
                <span>V{item.versionNumber} · {item.lifecycleState}</span>
                <strong>{money(item.grandTotal, version.currencyCode)}</strong>
              </div>
            ))}
            {quote.sendHistory.map((item) => (
              <div key={item.id} className="flex justify-between rounded-lg bg-app p-3">
                <span>{item.channel} · {item.recipient ?? "tải xuống"}</span>
                <Badge>{item.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
