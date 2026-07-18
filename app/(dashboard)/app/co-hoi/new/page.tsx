import { redirect } from "next/navigation";
import { OpportunityForm } from "@/src/components/opportunities/opportunity-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createOpportunityAction } from "@/src/server/actions/opportunities";
import { getOpportunityFormOptions } from "@/src/server/queries/opportunities";

export default async function NewOpportunityPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/co-hoi/new");
  }
  if (!hasPermission(session.context.permissions, "opportunities.write")) {
    redirect("/app/co-hoi?error=forbidden");
  }
  const options = await getOpportunityFormOptions(session.context);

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
      />
    </div>
  );
}
