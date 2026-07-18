import { notFound, redirect } from "next/navigation";
import { CustomerImportWorkflow } from "@/src/components/customers/customer-import-workflow";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getCustomerImport } from "@/src/server/services/customer-import";

type SearchParams = Record<string, string | string[] | undefined>;

function first(params: SearchParams, key: string) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function notice(params: SearchParams) {
  if (first(params, "mapped") === "1") return "Đã lưu ánh xạ cột.";
  if (first(params, "dryRun") === "1") {
    return "Dry-run đã hoàn tất. Kiểm tra dòng lỗi và trùng trước khi commit.";
  }
  if (first(params, "duplicateApproved") === "1") {
    return "Dòng trùng đã được xác nhận tạo mới.";
  }
  if (first(params, "committed")) {
    return `Đã commit ${first(params, "committed")} dòng; ${first(params, "failed") ?? "0"} dòng lỗi.${first(params, "enrichment") === "1" ? " Một số thẻ hoặc địa chỉ giao hàng chưa thể gắn, hãy kiểm tra lại hồ sơ." : ""}`;
  }
  if (first(params, "rolledBack")) {
    return first(params, "blocked") === "1"
      ? "Rollback bị chặn vì dữ liệu đã có liên kết phụ thuộc."
      : `Đã rollback ${first(params, "rolledBack")} khách hàng.`;
  }
  if (first(params, "error")) {
    return first(params, "detail")
      ? `Có lỗi: ${first(params, "detail")}`
      : `Không thể hoàn tất bước ${first(params, "error")}.`;
  }
  return undefined;
}

export default async function CustomerImportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/khach-hang/import/${id}`);
  }
  if (!hasPermission(session.context.permissions, "customers.import")) {
    redirect("/app/khach-hang?error=forbidden");
  }
  const record = await getCustomerImport(session.context, id);
  if (!record) notFound();
  const query = await searchParams;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Import khách hàng"
        title={record.fileName}
        description="Ánh xạ, dry-run, xử lý trùng và commit đều diễn ra trong workspace hiện tại."
        secondaryActions={[
          { label: "Lịch sử import", href: "/app/khach-hang/import" },
          { label: "Danh sách khách hàng", href: "/app/khach-hang" },
        ]}
      />
      <CustomerImportWorkflow
        record={record}
        notice={notice(query)}
        canRollbackPermission={hasPermission(
          session.context.permissions,
          "customers.delete",
        )}
      />
    </div>
  );
}
