import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/src/components/ui/button";
import { cn } from "@/src/lib/utils";

function pageHref(
  pathname: string,
  searchParams: Record<string, string | undefined>,
  page: number,
) {
  const parameters = new URLSearchParams();
  Object.entries(searchParams).forEach(([key, value]) => {
    if (value) parameters.set(key, value);
  });
  parameters.set("page", page.toString());
  return `${pathname}?${parameters.toString()}`;
}

export function Pagination({
  pathname,
  page,
  pageSize,
  total,
  searchParams = {},
}: {
  pathname: string;
  page: number;
  pageSize: number;
  total: number;
  searchParams?: Record<string, string | undefined>;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
      <p>
        Hiển thị <strong className="text-foreground">{start}–{end}</strong> trong{" "}
        <strong className="text-foreground">{total}</strong> bản ghi
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link
            href={pageHref(pathname, searchParams, page - 1)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
            aria-label="Trang trước"
          >
            <ChevronLeft className="size-4" />
            Trước
          </Link>
        ) : (
          <span
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "pointer-events-none opacity-40",
            )}
          >
            <ChevronLeft className="size-4" />
            Trước
          </span>
        )}
        <span className="min-w-20 text-center text-xs font-semibold">
          {page} / {pageCount}
        </span>
        {page < pageCount ? (
          <Link
            href={pageHref(pathname, searchParams, page + 1)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
            aria-label="Trang sau"
          >
            Sau
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "pointer-events-none opacity-40",
            )}
          >
            Sau
            <ChevronRight className="size-4" />
          </span>
        )}
      </div>
    </div>
  );
}
