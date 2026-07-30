import { notFound, redirect } from "next/navigation";
import { ProductImportWorkflow } from "@/src/components/products/product-import-workflow";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getProductImport } from "@/src/server/services/product-import";

type Params = Record<string, string | string[] | undefined>;
const first = (params: Params, key: string) => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};

export default async function ProductImportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Params>;
}) {
  const session = await resolveTenantSession();
  const { id } = await params;
  if (session.status !== "ready") redirect(`/dang-nhap?redirectTo=/app/hang-hoa/import/${id}`);
  if (!hasPermission(session.context.permissions, "product.import")) redirect("/app/hang-hoa?error=forbidden");
  const record = await getProductImport(session.context, id);
  if (!record) notFound();
  const query = await searchParams;
  const error = first(query, "error");
  const detail = first(query, "detail");
  const notice = error
    ? detail || "Thao tác chưa hoàn tất. Vui lòng kiểm tra lại thiết lập."
    : first(query, "created")
      ? `Đã tạo ${first(query, "created")} và cập nhật ${first(query, "updated") ?? 0} sản phẩm.`
      : first(query, "rolledBack")
        ? `Đã rollback ${first(query, "rolledBack")} sản phẩm; ${first(query, "blocked") ?? 0} dòng bị chặn.`
        : first(query, "dryRun")
          ? "Dry-run hoàn tất. Hãy xem kỹ lỗi/cảnh báo trước khi xác nhận."
          : first(query, "mapped")
            ? "Đã lưu ánh xạ cột."
            : undefined;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Import sản phẩm"
        title={`Lô ${record.id.slice(0, 8)}`}
        description="Dữ liệu được staging theo workspace và chưa ghi vào danh mục cho đến bước xác nhận."
        secondaryActions={[{ label: "Lịch sử import", href: "/app/hang-hoa/import" }]}
      />
      <ProductImportWorkflow
        record={record}
        notice={notice}
        canUpdate={hasPermission(session.context.permissions, "product.import.update")}
        canRollback={hasPermission(session.context.permissions, "product.import.rollback")}
      />
    </div>
  );
}
