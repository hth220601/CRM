import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { QuotationBuilder } from "@/src/components/quotations/quotation-builder";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { reviseQuotationAction } from "@/src/server/actions/quotations";
import {
  getQuotationDetail,
  getQuotationFormOptions,
} from "@/src/server/queries/quotations";

export default async function ReviseQuotationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/bao-gia/${id}/edit`);
  }
  if (!hasPermission(session.context.permissions, "quotations.write")) {
    redirect(`/app/bao-gia/${id}?error=forbidden`);
  }
  const [quote, options] = await Promise.all([
    getQuotationDetail(session.context, id),
    getQuotationFormOptions(session.context),
  ]);
  if (!quote) notFound();
  if (quote.status !== "draft") redirect(`/app/bao-gia/${id}?error=locked`);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={quote.number}
        title="Tạo phiên bản báo giá mới"
        description="Phiên bản trước được giữ nguyên để bảo toàn lịch sử thương mại."
      />
      <QuotationBuilder
        action={reviseQuotationAction.bind(null, quote.id)}
        options={options}
        quote={quote}
        defaultCurrency={session.context.currencyCode}
      />
    </div>
  );
}
