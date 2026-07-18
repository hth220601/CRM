import Link from "next/link";
import { Download, Filter, Upload } from "lucide-react";
import { DebouncedSearch } from "@/src/components/entity/debounced-search";
import { buttonVariants } from "@/src/components/ui/button";

export function ListToolbar({
  searchPlaceholder,
  importHref,
  exportHref,
  filterHref,
}: {
  searchPlaceholder?: string;
  importHref?: string;
  exportHref?: string;
  filterHref?: string;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3 shadow-card sm:flex-row sm:items-center">
      <DebouncedSearch placeholder={searchPlaceholder} />
      <div className="flex flex-wrap gap-2">
        {filterHref ? (
          <Link href={filterHref} className={buttonVariants({ variant: "outline" })}>
            <Filter className="size-4" />
            Bộ lọc
          </Link>
        ) : null}
        {importHref ? (
          <Link href={importHref} className={buttonVariants({ variant: "outline" })}>
            <Upload className="size-4" />
            Nhập Excel
          </Link>
        ) : null}
        {exportHref ? (
          <Link href={exportHref} className={buttonVariants({ variant: "outline" })}>
            <Download className="size-4" />
            Xuất dữ liệu
          </Link>
        ) : null}
      </div>
    </div>
  );
}

