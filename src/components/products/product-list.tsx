import Link from "next/link";
import { Eye, Pencil } from "lucide-react";
import { Pagination } from "@/src/components/entity/pagination";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import type {
  ProductFormOptions,
  ProductListFilters,
  ProductListResult,
} from "@/src/server/queries/products";

const selectClass =
  "min-h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

function money(value: string, currency: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);
}

export function ProductList({
  result,
  filters,
  options,
  canWrite,
}: {
  result: ProductListResult;
  filters: ProductListFilters;
  options: ProductFormOptions;
  canWrite: boolean;
}) {
  return (
    <div className="space-y-4">
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card"
      >
        <label className="grid min-w-64 flex-1 gap-1 text-xs font-semibold text-muted">
          Tìm hàng hóa
          <input
            name="q"
            defaultValue={filters.search ?? ""}
            placeholder="Tên, SKU, mã vạch..."
            className={selectClass}
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Hãng
          <select
            name="brand"
            defaultValue={filters.brandId ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            {options.brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Danh mục
          <select
            name="category"
            defaultValue={filters.categoryId ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            {options.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted">
          Trạng thái
          <select
            name="status"
            defaultValue={filters.status ?? ""}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            <option value="active">Đang kinh doanh</option>
            <option value="inactive">Tạm ngưng</option>
            <option value="discontinued">Ngừng kinh doanh</option>
          </select>
        </label>
        <button className={buttonVariants({ size: "sm" })}>Áp dụng</button>
        <Link
          href="/app/hang-hoa"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Đặt lại
        </Link>
      </form>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-app/70 text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Hàng hóa</th>
                <th className="px-4 py-3">Hãng / danh mục</th>
                <th className="px-4 py-3">Đơn vị</th>
                <th className="px-4 py-3">Giá bán</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.rows.map((product) => (
                <tr key={product.id} className="hover:bg-primary/[0.025]">
                  <td className="px-4 py-4">
                    <Link
                      href={`/app/hang-hoa/${product.id}`}
                      className="font-semibold hover:text-primary"
                    >
                      {product.name}
                    </Link>
                    <p className="mt-1 font-mono text-xs text-muted">
                      {product.sku}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p>{product.brandName ?? "—"}</p>
                    <p className="mt-1 text-xs text-muted">
                      {product.categoryName ?? "Chưa phân loại"}
                    </p>
                  </td>
                  <td className="px-4 py-4 text-muted">
                    {product.unitName ?? "—"}
                  </td>
                  <td className="px-4 py-4 font-semibold">
                    {money(product.salePrice, product.currencyCode)}
                  </td>
                  <td className="px-4 py-4">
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
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-1">
                      <Link
                        href={`/app/hang-hoa/${product.id}`}
                        className={buttonVariants({
                          variant: "ghost",
                          size: "icon",
                        })}
                        aria-label={`Xem ${product.name}`}
                      >
                        <Eye />
                      </Link>
                      {canWrite ? (
                        <Link
                          href={`/app/hang-hoa/${product.id}/edit`}
                          className={buttonVariants({
                            variant: "ghost",
                            size: "icon",
                          })}
                          aria-label={`Sửa ${product.name}`}
                        >
                          <Pencil />
                        </Link>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {result.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center text-muted">
                    Không có hàng hóa phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <Pagination
          pathname="/app/hang-hoa"
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          searchParams={{
            q: filters.search,
            brand: filters.brandId,
            category: filters.categoryId,
            status: filters.status,
          }}
        />
      </div>
    </div>
  );
}
