import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { QuotationBuilder } from "@/src/components/quotations/quotation-builder";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createQuotationAction } from "@/src/server/actions/quotations";
import { getQuotationFormOptions } from "@/src/server/queries/quotations";
import { resolveCustomerContext } from "@/src/server/services/customers";

export default async function NewQuotationPage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string | string[] }>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/bao-gia/new");
  }
  if (!hasPermission(session.context.permissions, "quotations.write")) {
    redirect("/app/bao-gia?error=forbidden");
  }
  const rawCustomer = (await searchParams).customer;
  const requestedCustomerId = Array.isArray(rawCustomer)
    ? rawCustomer[0]
    : rawCustomer;
  const [options, customerContext] = await Promise.all([
    getQuotationFormOptions(session.context),
    resolveCustomerContext(session.context, requestedCustomerId),
  ]);
  if (requestedCustomerId && !customerContext) {
    redirect("/app/bao-gia?error=invalid-customer-context");
  }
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
        preferredCustomerId={customerContext?.customerId}
        preferredContactId={customerContext?.primaryContactId ?? undefined}
      />
    </div>
  );
}
