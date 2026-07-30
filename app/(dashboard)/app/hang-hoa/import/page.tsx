import Link from "next/link";
import { redirect } from "next/navigation";
import { ProductImportUpload } from "@/src/components/products/product-import-upload";
import { PageHeader } from "@/src/components/entity/page-header";
import { Badge } from "@/src/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/src/components/ui/card";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getRecentProductImports } from "@/src/server/services/product-import";

const date = (value: string) =>
  new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default async function ProductImportPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") redirect("/dang-nhap?redirectTo=/app/hang-hoa/import");
  if (!hasPermission(session.context.permissions, "product.import")) redirect("/app/hang-hoa?error=forbidden");
  const recent = await getRecentProductImports(session.context);
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="Hàng hóa"
        title="Nhập sản phẩm từ Excel"
        description="Chọn worksheet, ánh xạ cột, kiểm tra dry-run và chỉ ghi dữ liệu sau khi xác nhận."
        secondaryActions={[{ label: "Quay lại hàng hóa", href: "/app/hang-hoa" }]}
      />
      <ProductImportUpload />
      <Card><CardHeader><CardTitle>Lịch sử import</CardTitle></CardHeader><CardContent className="space-y-2">
        {recent.length ? recent.map((item) => (
          <Link key={item.id} href={`/app/hang-hoa/import/${item.id}`} className="flex flex-col gap-2 rounded-xl border p-3 hover:border-primary/30 hover:bg-primary/[0.025] sm:flex-row sm:items-center sm:justify-between">
            <div><p className="font-semibold">{item.fileName}</p><p className="mt-1 text-xs text-muted">{date(item.startedAt)} · {item.totalRows} dòng · {item.strategy}</p></div>
            <div className="flex items-center gap-3"><span className="text-xs text-muted">{item.createdCount} tạo · {item.updatedCount} cập nhật · {item.failedCount} lỗi</span><Badge>{item.status}</Badge></div>
          </Link>
        )) : <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted">Chưa có lần nhập sản phẩm nào trong workspace.</p>}
      </CardContent></Card>
    </div>
  );
}
