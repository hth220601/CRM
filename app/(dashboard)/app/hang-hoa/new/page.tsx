import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { ProductForm } from "@/src/components/products/product-form";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createProductAction } from "@/src/server/actions/products";
import { getProductFormOptions } from "@/src/server/queries/products";

export default async function NewProductPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/hang-hoa/new");
  }
  if (!hasPermission(session.context.permissions, "products.write")) {
    redirect("/app/hang-hoa?error=forbidden");
  }
  const options = await getProductFormOptions(session.context);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Hàng hóa"
        title="Thêm hàng hóa"
        description="Tạo SKU và dữ liệu thương mại dùng cho cơ hội trước báo giá."
      />
      <ProductForm
        action={createProductAction}
        options={options}
        defaultCurrency={session.context.currencyCode}
      />
    </div>
  );
}
