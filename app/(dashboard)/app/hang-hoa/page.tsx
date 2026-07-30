import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { CatalogManagement } from "@/src/components/products/catalog-management";
import { ProductList } from "@/src/components/products/product-list";
import { buttonVariants } from "@/src/components/ui/button";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getCatalogManagementData,
  getProductFormOptions,
  getProductList,
  type ProductListFilters,
} from "@/src/server/queries/products";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (params: SearchParams, key: string) => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};
const pageValue = (value: string | undefined) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/hang-hoa");
  }
  if (!hasPermission(session.context.permissions, "products.read")) {
    redirect("/app?error=forbidden");
  }
  const params = await searchParams;
  const requestedView = first(params, "view");
  const view =
    requestedView === "brands"
      ? "brands"
      : requestedView === "categories" || requestedView === "danh-muc"
        ? "categories"
        : requestedView === "price-lists"
          ? "price-lists"
          : "products";
  const canWrite = hasPermission(session.context.permissions, "products.write");
  const canImport = hasPermission(session.context.permissions, "product.import");

  let content: React.ReactNode;
  if (view === "products") {
    const filters: ProductListFilters = {
      page: pageValue(first(params, "page")),
      search: first(params, "q"),
      brandId: first(params, "brand"),
      categoryId: first(params, "category"),
      status: first(params, "status"),
      sort: first(params, "sort"),
      direction: first(params, "direction"),
    };
    const [result, options] = await Promise.all([
      getProductList(session.context, filters),
      getProductFormOptions(session.context),
    ]);
    content = (
      <ProductList
        result={result}
        filters={filters}
        options={options}
        canWrite={canWrite}
      />
    );
  } else {
    const data = await getCatalogManagementData(session.context);
    content = (
      <CatalogManagement
        view={view}
        data={data}
        canWrite={canWrite}
        currencyCode={session.context.currencyCode}
      />
    );
  }

  const tabs = [
    { key: "products", label: "Hàng hóa", href: "/app/hang-hoa" },
    { key: "brands", label: "Hãng", href: "/app/hang-hoa?view=brands" },
    {
      key: "categories",
      label: "Danh mục",
      href: "/app/hang-hoa?view=categories",
    },
    {
      key: "price-lists",
      label: "Bảng giá",
      href: "/app/hang-hoa?view=price-lists",
    },
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Danh mục bán hàng"
        title="Hàng hóa"
        description="Quản lý sản phẩm, hãng, phân loại và bảng giá dùng cho quy trình bán hàng."
        primaryAction={
          canWrite && view === "products"
            ? { label: "Thêm hàng hóa", href: "/app/hang-hoa/new" }
            : undefined
        }
        secondaryActions={
          canImport
            ? [{ label: "Nhập sản phẩm từ Excel", href: "/app/hang-hoa/import" }]
            : undefined
        }
      />
      <nav className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            className={buttonVariants({
              variant: view === tab.key ? "secondary" : "ghost",
              size: "sm",
            })}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {content}
    </div>
  );
}
