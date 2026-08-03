import { notFound, redirect } from "next/navigation";
import {
  CustomerDetail,
  type CustomerDetailTab,
} from "@/src/components/customers/customer-detail";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getCustomerDetail,
  getCustomerDuplicateSuggestions,
} from "@/src/server/queries/customers";
import { getEntityCustomFields } from "@/src/server/queries/custom-fields";
import { getMentionableMembers } from "@/src/server/queries/profile";
import { getCustomerQuickActions } from "@/src/server/services/customers";

const knownTabs = new Set<CustomerDetailTab>([
  "overview",
  "contacts",
  "opportunities",
  "activities",
  "quotations",
  "orders",
  "finance",
  "files",
  "notes",
  "custom",
  "duplicates",
]);

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const session = await resolveTenantSession();
  const { id } = await params;
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/khach-hang/${id}`);
  }
  if (!hasPermission(session.context.permissions, "customers.read")) {
    redirect("/app?error=forbidden");
  }

  const rawTab = (await searchParams).tab;
  const tabValue = Array.isArray(rawTab) ? rawTab[0] : rawTab;
  const canViewDuplicates = hasPermission(
    session.context.permissions,
    "customer.duplicate.view",
  );
  const requestedTab = knownTabs.has(tabValue as CustomerDetailTab)
    ? (tabValue as CustomerDetailTab)
    : "overview";
  const activeTab =
    requestedTab === "duplicates" && !canViewDuplicates
      ? "overview"
      : requestedTab;
  const canWrite = hasPermission(
    session.context.permissions,
    "customers.write",
  );
  const [customer, suggestions, customFields, mentionableMembers] =
    await Promise.all([
    getCustomerDetail(session.context, id, activeTab),
    activeTab === "duplicates"
      ? getCustomerDuplicateSuggestions(session.context, id)
      : Promise.resolve([]),
    activeTab === "custom"
      ? getEntityCustomFields(session.context, "customer", id)
      : Promise.resolve([]),
    activeTab === "notes" && canWrite
      ? getMentionableMembers(session.context)
      : Promise.resolve([]),
  ]);
  if (!customer) notFound();
  const quickActions = getCustomerQuickActions(session.context, customer.id);

  return (
    <CustomerDetail
      customer={customer}
      activeTab={activeTab}
      currencyCode={session.context.currencyCode}
      suggestions={suggestions}
      canWrite={canWrite}
      canDelete={hasPermission(session.context.permissions, "customers.delete")}
      canViewDuplicates={canViewDuplicates}
      customFields={customFields}
      mentionableMembers={mentionableMembers}
      quickActions={quickActions}
    />
  );
}
