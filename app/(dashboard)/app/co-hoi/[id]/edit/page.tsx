import { notFound, redirect } from "next/navigation";
import { OpportunityForm } from "@/src/components/opportunities/opportunity-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { updateOpportunityAction } from "@/src/server/actions/opportunities";
import {
  getOpportunityDetail,
  getOpportunityFormOptions,
} from "@/src/server/queries/opportunities";

export default async function EditOpportunityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/co-hoi/${id}/edit`);
  }
  if (!hasPermission(session.context.permissions, "opportunities.write")) {
    redirect(`/app/co-hoi/${id}?error=forbidden`);
  }
  const [opportunity, options] = await Promise.all([
    getOpportunityDetail(session.context, id),
    getOpportunityFormOptions(session.context),
  ]);
  if (!opportunity) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={opportunity.code}
        title={`Sửa ${opportunity.name}`}
        description="Cập nhật giá trị và kế hoạch; thay đổi giai đoạn thực hiện trên Kanban."
      />
      <OpportunityForm
        action={updateOpportunityAction.bind(null, opportunity.id)}
        options={options}
        opportunity={opportunity}
        defaultCurrency={session.context.currencyCode}
      />
    </div>
  );
}
