import Link from "next/link";
import { Filter, RotateCcw, Search } from "lucide-react";
import { CustomerSearch } from "@/src/components/customers/customer-search";
import { Button, buttonVariants } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import type { ReportCenterData } from "@/src/server/queries/reports";

const dimensions = [
  ["month", "Theo tháng"], ["quarter", "Theo quý"], ["year", "Theo năm"],
  ["owner", "Theo nhân viên"], ["team", "Theo đội"], ["customer", "Theo khách hàng"],
  ["product", "Theo sản phẩm"], ["brand", "Theo hãng"], ["category", "Theo danh mục"],
  ["province", "Theo tỉnh / thành"],
] as const;

export function ReportFilters({ data }: { data: Pick<ReportCenterData, "filters" | "options"> }) {
  const { filters, options } = data;
  return (
    <form method="get" action="/app/bao-cao" className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-semibold"><Filter className="size-4 text-primary" aria-hidden="true" /> Bộ lọc báo cáo</div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <div><Label htmlFor="report-range">Khoảng thời gian</Label><select id="report-range" name="range" defaultValue={filters.range} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"><option value="month">Tháng này</option><option value="quarter">Quý này</option><option value="year">Năm nay</option><option value="custom">Tùy chọn</option></select></div>
        <div><Label htmlFor="report-from">Từ ngày</Label><Input id="report-from" name="from" type="date" defaultValue={filters.from} className="mt-1.5" /></div>
        <div><Label htmlFor="report-to">Đến ngày</Label><Input id="report-to" name="to" type="date" defaultValue={filters.to} className="mt-1.5" /></div>
        <div><Label htmlFor="report-dimension">Chiều phân tích</Label><select id="report-dimension" name="dimension" defaultValue={filters.dimension} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm">{dimensions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div><Label htmlFor="report-owner">Nhân viên</Label><select id="report-owner" name="ownerId" defaultValue={filters.ownerId ?? ""} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"><option value="">Tất cả</option>{options.owners.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div><Label htmlFor="report-team">Đội nhóm</Label><select id="report-team" name="teamId" defaultValue={filters.teamId ?? ""} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"><option value="">Tất cả</option>{options.teams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div>
          <Label htmlFor="customerId">Khách hàng</Label>
          <div className="mt-1.5">
            <CustomerSearch
              defaultValue={filters.customerId ?? ""}
              defaultLabel={
                options.customers.find((item) => item.id === filters.customerId)?.name ?? ""
              }
            />
          </div>
        </div>
        <div><Label htmlFor="report-product">Sản phẩm</Label><select id="report-product" name="productId" defaultValue={filters.productId ?? ""} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"><option value="">Tất cả</option>{options.products.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div><Label htmlFor="report-brand">Hãng</Label><select id="report-brand" name="brandId" defaultValue={filters.brandId ?? ""} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"><option value="">Tất cả</option>{options.brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div><Label htmlFor="report-category">Danh mục</Label><select id="report-category" name="categoryId" defaultValue={filters.categoryId ?? ""} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"><option value="">Tất cả</option>{options.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div><Label htmlFor="report-province">Tỉnh / thành</Label><select id="report-province" name="province" defaultValue={filters.province ?? ""} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"><option value="">Tất cả</option>{options.provinces.map((province) => <option key={province} value={province}>{province}</option>)}</select></div>
        <div><Label htmlFor="inactive-days">Không tương tác (ngày)</Label><Input id="inactive-days" name="inactiveDays" type="number" min={30} max={730} defaultValue={filters.inactiveDays} className="mt-1.5" /></div>
      </div>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <p className="mr-auto self-center text-xs text-muted">
          Danh sách chọn nhanh hiển thị tối đa 1.000 khách hàng và sản phẩm theo tên.
        </p>
        <Link href="/app/bao-cao" className={buttonVariants({ variant: "ghost", size: "sm" })}><RotateCcw className="size-4" aria-hidden="true" /> Đặt lại</Link>
        <Button type="submit" size="sm"><Search className="size-4" aria-hidden="true" /> Áp dụng</Button>
      </div>
    </form>
  );
}
