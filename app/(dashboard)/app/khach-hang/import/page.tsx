import Link from "next/link";
import { redirect } from "next/navigation";
import { CustomerImportUpload } from "@/src/components/customers/customer-import-upload";
import { PageHeader } from "@/src/components/entity/page-header";
import { Badge } from "@/src/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getRecentCustomerImports } from "@/src/server/services/customer-import";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default async function CustomerImportPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/khach-hang/import");
  }
  if (!hasPermission(session.context.permissions, "customers.import")) {
    redirect("/app/khach-hang?error=forbidden");
  }
  const recent = await getRecentCustomerImports(session.context);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Khách hàng"
        title="Nhập Excel / CSV"
        description="Tải tệp, ánh xạ cột, xem dry-run và chỉ commit các dòng đã xác nhận."
        secondaryActions={[
          { label: "Quay lại khách hàng", href: "/app/khach-hang" },
        ]}
      />
      <CustomerImportUpload />
      <Card>
        <CardHeader>
          <CardTitle>Lịch sử import gần đây</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {recent.length > 0 ? (
            recent.map((item) => (
              <Link
                key={item.id}
                href={`/app/khach-hang/import/${item.id}`}
                className="flex flex-col gap-2 rounded-xl border p-3 transition hover:border-primary/30 hover:bg-primary/[0.025] sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-semibold">{item.fileName}</p>
                  <p className="mt-1 text-xs text-muted">
                    {formatDate(item.startedAt)} · {item.totalRows} dòng
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted">
                    {item.committedRows} đã nhập · {item.invalidRows} lỗi
                  </span>
                  <Badge>{item.status}</Badge>
                </div>
              </Link>
            ))
          ) : (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted">
              Chưa có lần import nào trong workspace.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
