import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { ProductForm } from "@/src/components/products/product-form";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { updateProductAction } from "@/src/server/actions/products";
import {
  getProductDetail,
  getProductFormOptions,
} from "@/src/server/queries/products";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/hang-hoa/${id}/edit`);
  }
  if (!hasPermission(session.context.permissions, "products.write")) {
    redirect(`/app/hang-hoa/${id}?error=forbidden`);
  }
  const [product, options] = await Promise.all([
    getProductDetail(session.context, id),
    getProductFormOptions(session.context),
  ]);
  if (!product) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={product.sku}
        title={`Sửa ${product.name}`}
        description="Cập nhật thông tin kỹ thuật, thương mại và trạng thái kinh doanh."
      />
      <ProductForm
        action={updateProductAction.bind(null, product.id)}
        options={options}
        product={product}
        defaultCurrency={session.context.currencyCode}
      />
    </div>
  );
}
