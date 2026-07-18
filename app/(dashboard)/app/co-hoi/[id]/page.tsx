import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { ConfirmSubmitButton } from "@/src/components/workbench/confirm-submit-button";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { archiveOpportunityAction } from "@/src/server/actions/opportunities";
import { getOpportunityDetail } from "@/src/server/queries/opportunities";

type SearchParams = Record<string, string | string[] | undefined>;

function money(value: string, currency: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);
}

export default async function OpportunityDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/co-hoi/${id}`);
  }
  if (!hasPermission(session.context.permissions, "opportunities.read")) {
    redirect("/app?error=forbidden");
  }
  const opportunity = await getOpportunityDetail(session.context, id);
  if (!opportunity) notFound();
  const query = await searchParams;
  const canWrite = hasPermission(
    session.context.permissions,
    "opportunities.write",
  );
  const canDelete = hasPermission(
    session.context.permissions,
    "opportunities.delete",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={opportunity.code}
        title={opportunity.name}
        description={`${opportunity.customerName ?? "Không rõ khách hàng"} · ${opportunity.pipelineName ?? "Pipeline"}`}
        secondaryActions={[
          { label: "Mở Kanban", href: `/app/co-hoi?pipeline=${opportunity.pipelineId}` },
          ...(canWrite
            ? [
                {
                  label: "Chỉnh sửa",
                  href: `/app/co-hoi/${opportunity.id}/edit`,
                },
              ]
            : []),
        ]}
      />
      {query.created ? (
        <Alert tone="success">Cơ hội đã được tạo.</Alert>
      ) : query.updated ? (
        <Alert tone="success">Thay đổi đã được lưu.</Alert>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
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
              <Badge>{opportunity.probability}% xác suất</Badge>
            </div>
            <CardTitle className="pt-3">Tổng quan giao dịch</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-5 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">Giá trị dự kiến</dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {money(opportunity.expectedValue, opportunity.currencyCode)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Giá trị có trọng số</dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {money(opportunity.weightedValue, opportunity.currencyCode)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Ngày dự kiến chốt</dt>
                <dd className="mt-1 font-semibold">
                  {opportunity.expectedCloseDate
                    ? new Intl.DateTimeFormat("vi-VN").format(
                        new Date(`${opportunity.expectedCloseDate}T00:00:00`),
                      )
                    : "Chưa đặt"}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Bước tiếp theo</dt>
                <dd className="mt-1 font-semibold">
                  {opportunity.nextAction ?? "Chưa xác định"}
                </dd>
              </div>
            </dl>
            <div className="mt-6 border-t border-border pt-5">
              <h3 className="text-sm font-semibold">Ghi chú</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-muted">
                {opportunity.notes || "Chưa có ghi chú."}
              </p>
            </div>
          </CardContent>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Khách hàng & sản phẩm</CardTitle>
            </CardHeader>
            <CardContent>
              <Link
                href={`/app/khach-hang/${opportunity.customerId}`}
                className="font-semibold text-primary hover:underline"
              >
                {opportunity.customerName ?? "Mở khách hàng"}
              </Link>
              <p className="mt-1 text-sm text-muted">
                {opportunity.primaryContactName ?? "Chưa có liên hệ chính"}
              </p>
              <div className="mt-5 space-y-2 border-t border-border pt-4">
                {opportunity.products.map((product) => (
                  <Link
                    key={product.id}
                    href={`/app/hang-hoa/${product.productId}`}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm hover:border-primary/30"
                  >
                    <span>{product.productName ?? product.sku ?? "Hàng hóa"}</span>
                    <span className="text-muted">× {product.quantity}</span>
                  </Link>
                ))}
                {opportunity.products.length === 0 ? (
                  <p className="text-sm text-muted">Chưa gắn hàng hóa.</p>
                ) : null}
              </div>
            </CardContent>
          </Card>
          {canDelete ? (
            <Card>
              <CardContent className="pt-5 sm:pt-6">
                <form action={archiveOpportunityAction}>
                  <input
                    type="hidden"
                    name="opportunityId"
                    value={opportunity.id}
                  />
                  <ConfirmSubmitButton
                    confirmation="Lưu trữ cơ hội này? Bản ghi sẽ không còn xuất hiện trên pipeline."
                    className="w-full text-danger-strong hover:bg-danger/10"
                  >
                    Lưu trữ cơ hội
                  </ConfirmSubmitButton>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
