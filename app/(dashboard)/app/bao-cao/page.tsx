import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { ReportCenter } from "@/src/components/reports/report-center";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getReportCenterData,
  type ReportFilterInput,
} from "@/src/server/queries/reports";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (params: SearchParams, key: string) => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/bao-cao");
  }
  if (!hasPermission(session.context.permissions, "reports.read")) {
    redirect("/app?error=forbidden");
  }
  const params = await searchParams;
  const input: ReportFilterInput = {
    range: first(params, "range"),
    from: first(params, "from"),
    to: first(params, "to"),
    dimension: first(params, "dimension"),
    ownerId: first(params, "ownerId"),
    teamId: first(params, "teamId"),
    customerId: first(params, "customerId"),
    productId: first(params, "productId"),
    brandId: first(params, "brandId"),
    categoryId: first(params, "categoryId"),
    province: first(params, "province"),
    inactiveDays: first(params, "inactiveDays"),
  };
  const data = await getReportCenterData(session.context, input);
  const view = first(params, "view") === "targets" ? "targets" : "overview";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={session.context.organizationName}
        title={view === "targets" ? "Chỉ tiêu bán hàng" : "Trung tâm báo cáo"}
        description={
          view === "targets"
            ? "Thiết lập chỉ tiêu và theo dõi thực đạt, dự báo, tỷ lệ hoàn thành theo từng kỳ."
            : "Phân tích doanh số, pipeline, khách hàng, hoạt động và công nợ trực tiếp từ dữ liệu CRM."
        }
      />
      <ReportCenter data={data} view={view} />
    </div>
  );
}
