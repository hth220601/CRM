import { redirect } from "next/navigation";
import { DashboardOverview } from "@/src/components/dashboard/dashboard-overview";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getDashboardData,
  type DashboardFilterInput,
} from "@/src/server/queries/dashboard";

type DashboardSearchParams = Record<
  string,
  string | string[] | undefined
>;

function firstValue(
  params: DashboardSearchParams,
  key: keyof DashboardFilterInput,
) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<DashboardSearchParams>;
}) {
  const tenantSession = await resolveTenantSession();
  if (tenantSession.status === "not_configured") {
    redirect("/dang-nhap?reason=configuration");
  }
  if (tenantSession.status === "unauthenticated") {
    redirect("/dang-nhap?redirectTo=/app");
  }
  if (tenantSession.status !== "ready") {
    redirect("/onboarding?reason=workspace-required");
  }

  const params = await searchParams;
  const data = await getDashboardData(tenantSession.context, {
    scope: firstValue(params, "scope"),
    range: firstValue(params, "range"),
    from: firstValue(params, "from"),
    to: firstValue(params, "to"),
  });

  return (
    <DashboardOverview data={data} context={tenantSession.context} />
  );
}
