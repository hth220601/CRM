import { redirect } from "next/navigation";
import { CustomerList } from "@/src/components/customers/customer-list";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getCustomerFormOptions,
  getCustomerList,
  getCustomerSavedViews,
  type CustomerListFilters,
} from "@/src/server/queries/customers";

type SearchParams = Record<string, string | string[] | undefined>;

function first(params: SearchParams, key: string) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function numberValue(value: string | undefined) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") redirect("/dang-nhap?redirectTo=/app/khach-hang");
  if (!hasPermission(session.context.permissions, "customers.read")) {
    redirect("/app?error=forbidden");
  }

  const params = await searchParams;
  const savedViews = await getCustomerSavedViews(session.context);
  const requestedViewId = first(params, "view");
  const selectedView = savedViews.find((view) => view.id === requestedViewId);
  const viewConfiguration = selectedView?.configuration ?? {};
  const filterValue = (key: string) =>
    first(params, key) ?? viewConfiguration[key];
  const filters: CustomerListFilters = {
    page: numberValue(first(params, "page")),
    search: filterValue("q"),
    status: filterValue("status"),
    customerTypeId: filterValue("type"),
    sourceId: filterValue("source"),
    ownerMembershipId: filterValue("owner"),
    teamId: filterValue("team"),
    tagId: filterValue("tag"),
    province: filterValue("province"),
    deleted: filterValue("deleted") === "true",
    sort: filterValue("sort"),
    direction: filterValue("direction"),
  };
  const [result, options] = await Promise.all([
    getCustomerList(session.context, filters),
    getCustomerFormOptions(session.context),
  ]);
  const canCreate = hasPermission(
    session.context.permissions,
    "customers.write",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CRM"
        title={filters.deleted ? "Khách hàng đã xóa" : "Khách hàng"}
        description={
          filters.deleted
            ? "Khôi phục hồ sơ đã xóa mềm mà không làm mất lịch sử liên quan."
            : "Quản lý hồ sơ doanh nghiệp, phân công, thẻ và toàn bộ hành trình thương mại."
        }
        primaryAction={
          canCreate && !filters.deleted
            ? { label: "Thêm khách hàng", href: "/app/khach-hang/new" }
            : undefined
        }
      />
      {first(params, "bulk") ? (
        <Alert tone="success" title="Đã cập nhật hàng loạt">
          {`Đã xử lý ${numberValue(first(params, "count")) ?? 0} khách hàng.`}
        </Alert>
      ) : first(params, "error") ? (
        <Alert tone="danger" title="Không thể thực hiện thao tác">
          Dữ liệu lựa chọn không hợp lệ hoặc bạn không có quyền với một trong
          các bản ghi.
        </Alert>
      ) : null}
      <CustomerList
        result={result}
        filters={filters}
        options={options}
        currencyCode={session.context.currencyCode}
        canImport={hasPermission(
          session.context.permissions,
          "customers.import",
        )}
        canExport={hasPermission(
          session.context.permissions,
          "customers.export",
        )}
        canWrite={hasPermission(
          session.context.permissions,
          "customers.write",
        )}
        canDelete={hasPermission(
          session.context.permissions,
          "customers.delete",
        )}
        canShare={hasPermission(
          session.context.permissions,
          "reports.share",
        )}
        savedViews={savedViews}
        selectedViewId={selectedView?.id}
      />
    </div>
  );
}
