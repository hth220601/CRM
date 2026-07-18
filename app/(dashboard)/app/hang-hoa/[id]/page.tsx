import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { ProductCatalogPanels } from "@/src/components/products/product-catalog-panels";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { ConfirmSubmitButton } from "@/src/components/workbench/confirm-submit-button";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { archiveProductAction } from "@/src/server/actions/products";
import {
  getProductCatalogWorkspace,
  getProductDetail,
} from "@/src/server/queries/products";

type SearchParams = Record<string, string | string[] | undefined>;

function money(value: string, currency: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/hang-hoa/${id}`);
  }
  if (!hasPermission(session.context.permissions, "products.read")) {
    redirect("/app?error=forbidden");
  }
  const canReadCosts = hasPermission(
    session.context.permissions,
    "products.cost_read",
  );
  const canReadFiles = hasPermission(session.context.permissions, "files.read");
  const [product, workspace] = await Promise.all([
    getProductDetail(session.context, id),
    getProductCatalogWorkspace(session.context, id, {
      includeCosts: canReadCosts,
      includeFiles: canReadFiles,
    }),
  ]);
  if (!product) notFound();
  const query = await searchParams;
  const canWrite = hasPermission(session.context.permissions, "products.write");
  const canWriteFiles =
    canWrite && hasPermission(session.context.permissions, "files.write");
  const canDelete = hasPermission(
    session.context.permissions,
    "products.delete",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={product.sku}
        title={product.name}
        description={[product.brandName, product.categoryName, product.tradeName]
          .filter(Boolean)
          .join(" · ")}
        secondaryActions={
          canWrite
            ? [
                {
                  label: "Chỉnh sửa",
                  href: `/app/hang-hoa/${product.id}/edit`,
                },
              ]
            : []
        }
      />
      {query.created ? (
        <Alert tone="success">Hàng hóa đã được tạo.</Alert>
      ) : query.updated ? (
        <Alert tone="success">Thay đổi đã được lưu.</Alert>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap gap-2">
              <Badge
                tone={
                  product.businessStatus === "active"
                    ? "success"
                    : product.businessStatus === "discontinued"
                      ? "danger"
                      : "warning"
                }
              >
                {product.businessStatus}
              </Badge>
              {product.productType ? <Badge>{product.productType}</Badge> : null}
            </div>
            <CardTitle className="pt-3">Thông tin sản phẩm</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm leading-7 text-muted-strong">
              {product.description || "Chưa có mô tả."}
            </p>
            <dl className="mt-6 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Quy cách</dt>
                <dd className="mt-1 font-semibold">{product.packaging ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Đơn vị tính</dt>
                <dd className="mt-1 font-semibold">{product.unitName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Thời gian cung ứng</dt>
                <dd className="mt-1 font-semibold">
                  {product.leadTimeDays === null
                    ? "—"
                    : `${product.leadTimeDays} ngày`}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Bảo quản</dt>
                <dd className="mt-1 font-semibold">
                  {product.storageConditions ?? "—"}
                </dd>
              </div>
            </dl>
            {Object.keys(product.specifications).length ? (
              <div className="mt-6 border-t border-border pt-5">
                <h3 className="text-sm font-semibold">Thông số kỹ thuật</h3>
                <pre className="mt-3 overflow-x-auto rounded-xl bg-app p-4 text-xs">
                  {JSON.stringify(product.specifications, null, 2)}
                </pre>
              </div>
            ) : null}
          </CardContent>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Giá bán</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold">
                {money(product.salePrice, product.currencyCode)}
              </p>
              <p className="mt-2 text-sm text-muted">VAT {product.vatRate}%</p>
              <div className="mt-5 space-y-2 border-t border-border pt-4">
                {product.prices.map((price) => (
                  <div
                    key={price.id}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <span>{price.priceListName ?? "Bảng giá"}</span>
                    <strong>
                      {money(
                        price.unitPrice,
                        price.currencyCode ?? product.currencyCode,
                      )}
                    </strong>
                  </div>
                ))}
                {product.prices.length === 0 ? (
                  <p className="text-sm text-muted">Chưa có giá theo bảng.</p>
                ) : null}
              </div>
            </CardContent>
          </Card>
          {canDelete ? (
            <Card>
              <CardContent className="pt-5 sm:pt-6">
                <form action={archiveProductAction}>
                  <input type="hidden" name="productId" value={product.id} />
                  <ConfirmSubmitButton
                    confirmation="Lưu trữ hàng hóa này? Hàng hóa sẽ không còn xuất hiện trong danh sách đang dùng."
                    className="w-full text-danger-strong hover:bg-danger/10"
                  >
                    Lưu trữ hàng hóa
                  </ConfirmSubmitButton>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
      <ProductCatalogPanels
        productId={product.id}
        productLabel={`${product.sku} · ${product.name}`}
        prices={product.prices}
        workspace={workspace}
        canWrite={canWrite}
        canReadCosts={canReadCosts}
        canReadFiles={canReadFiles}
        canWriteFiles={canWriteFiles}
      />
    </div>
  );
}
