import { redirect } from "next/navigation";
import { ActivityForm } from "@/src/components/activities/activity-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createActivityAction } from "@/src/server/actions/activities";
import { getActivityFormOptions } from "@/src/server/queries/activities";
import { resolveCustomerContext } from "@/src/server/services/customers";

export default async function NewActivityPage({
  searchParams,
}: {
  searchParams: Promise<{
    customer?: string | string[];
    type?: string | string[];
  }>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/hoat-dong/new");
  }
  if (!hasPermission(session.context.permissions, "activities.write")) {
    redirect("/app/hoat-dong?error=forbidden");
  }
  const params = await searchParams;
  const rawCustomer = params.customer;
  const requestedCustomerId = Array.isArray(rawCustomer)
    ? rawCustomer[0]
    : rawCustomer;
  const requestedType = Array.isArray(params.type)
    ? params.type[0]
    : params.type;
  const [options, customerContext] = await Promise.all([
    getActivityFormOptions(session.context),
    resolveCustomerContext(session.context, requestedCustomerId),
  ]);
  if (requestedCustomerId && !customerContext) {
    redirect("/app/hoat-dong?error=invalid-customer-context");
  }
  const preferredTypeId = options.types.find(
    (type) => type.key === requestedType,
  )?.id;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Hoạt động"
        title="Thêm hoạt động"
        description="Tạo một đầu việc có thời hạn và gắn với đúng ngữ cảnh CRM."
      />
      <ActivityForm
        action={createActivityAction}
        options={options}
        timeZone={session.context.timezone}
        preferredCustomerId={customerContext?.customerId}
        preferredTypeId={preferredTypeId}
        preferredContactId={customerContext?.primaryContactId ?? undefined}
      />
    </div>
  );
}
