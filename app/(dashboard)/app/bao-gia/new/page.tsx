import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { QuotationBuilder } from "@/src/components/quotations/quotation-builder";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createQuotationAction } from "@/src/server/actions/quotations";
import { getQuotationFormOptions } from "@/src/server/queries/quotations";

export default async function NewQuotationPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/bao-gia/new");
  }
  if (!hasPermission(session.context.permissions, "quotations.write")) {
    redirect("/app/bao-gia?error=forbidden");
  }
  const options = await getQuotationFormOptions(session.context);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Báo giá"
        title="Tạo báo giá"
        description="Tính tiền chính xác đến bốn chữ số thập phân, gồm chiết khấu và VAT theo từng dòng."
      />
      <QuotationBuilder
        action={createQuotationAction}
        options={options}
        defaultCurrency={session.context.currencyCode}
      />
    </div>
  );
}
