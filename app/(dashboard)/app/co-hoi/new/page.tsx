import { redirect } from "next/navigation";
import { OpportunityForm } from "@/src/components/opportunities/opportunity-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createOpportunityAction } from "@/src/server/actions/opportunities";
import { getOpportunityFormOptions } from "@/src/server/queries/opportunities";
import { resolveCustomerContext } from "@/src/server/services/customers";

export default async function NewOpportunityPage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string | string[] }>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/co-hoi/new");
  }
  if (!hasPermission(session.context.permissions, "opportunities.write")) {
    redirect("/app/co-hoi?error=forbidden");
  }
  const rawCustomer = (await searchParams).customer;
  const requestedCustomerId = Array.isArray(rawCustomer)
    ? rawCustomer[0]
    : rawCustomer;
  const [options, customerContext] = await Promise.all([
    getOpportunityFormOptions(session.context),
    resolveCustomerContext(session.context, requestedCustomerId),
  ]);
  if (requestedCustomerId && !customerContext) {
    redirect("/app/co-hoi?error=invalid-customer-context");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Cơ hội"
        title="Thêm cơ hội"
        description="Khởi tạo giao dịch trước báo giá và gắn các hàng hóa khách quan tâm."
      />
      <OpportunityForm
        action={createOpportunityAction}
        options={options}
        defaultCurrency={session.context.currencyCode}
        preferredCustomerId={customerContext?.customerId}
        preferredContactId={customerContext?.primaryContactId ?? undefined}
      />
    </div>
  );
}
