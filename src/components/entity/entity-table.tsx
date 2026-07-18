"use client";

import Link from "next/link";
import {
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Check, Columns3, ExternalLink } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/src/components/entity/status-badge";
import { cn } from "@/src/lib/utils";

export type EntityCell = string | number | boolean | null | undefined;
export type EntityRow = { id: string } & Record<string, EntityCell>;

export type EntityColumn = {
  key: string;
  label: string;
  format?: "text" | "money" | "date" | "datetime" | "status" | "boolean";
  currencyKey?: string;
  sortable?: boolean;
  mobilePriority?: boolean;
  align?: "left" | "right";
};

function displayValue(
  value: EntityCell,
  column: EntityColumn,
  row: EntityRow,
) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted/60">—</span>;
  }

  switch (column.format) {
    case "money": {
      const currency = column.currencyKey
        ? String(row[column.currencyKey] ?? "VND")
        : "VND";
      return new Intl.NumberFormat("vi-VN", {
        style: "currency",
        currency,
        maximumFractionDigits: currency === "VND" ? 0 : 2,
      }).format(Number(value));
    }
    case "date":
      return new Intl.DateTimeFormat("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(new Date(`${String(value)}T00:00:00+07:00`));
    case "datetime":
      return new Intl.DateTimeFormat("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(new Date(String(value)));
    case "status":
      return <StatusBadge status={String(value)} />;
    case "boolean":
      return value ? (
        <span className="inline-flex items-center gap-1.5 text-success-strong">
          <Check className="size-3.5" /> Có
        </span>
      ) : (
        "Không"
      );
    default:
      return String(value);
  }
}

export function EntityTable({
  rows,
  columns: descriptors,
  detailHrefPrefix,
  initialSort,
  className,
}: {
  rows: EntityRow[];
  columns: EntityColumn[];
  detailHrefPrefix?: string;
  initialSort?: { id: string; desc: boolean };
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [rowSelection, setRowSelection] = useState({});
  const [sorting, setSorting] = useState<SortingState>(
    initialSort ? [initialSort] : [],
  );

  const columns = useMemo<ColumnDef<EntityRow>[]>(
    () => [
      {
        id: "select",
        size: 44,
        enableHiding: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            checked={table.getIsAllPageRowsSelected()}
            ref={(element) => {
              if (element) {
                element.indeterminate = table.getIsSomePageRowsSelected();
              }
            }}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
            aria-label="Chọn tất cả bản ghi trên trang"
            className="size-4 rounded border-border accent-primary"
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
            aria-label={`Chọn bản ghi ${row.original.id}`}
            className="size-4 rounded border-border accent-primary"
          />
        ),
      },
      ...descriptors.map<ColumnDef<EntityRow>>((descriptor, index) => ({
        id: descriptor.key,
        accessorKey: descriptor.key,
        enableSorting: descriptor.sortable ?? false,
        header: descriptor.label,
        cell: ({ row, getValue }) => {
          const content = displayValue(
            getValue<EntityCell>(),
            descriptor,
            row.original,
          );
          if (index === 0 && detailHrefPrefix) {
            return (
              <Link
                href={`${detailHrefPrefix}/${row.original.id}`}
                className="inline-flex max-w-[320px] items-center gap-1.5 font-semibold text-foreground hover:text-primary"
              >
                <span className="truncate">{content}</span>
                <ExternalLink className="size-3 opacity-40" />
              </Link>
            );
          }
          return content;
        },
        meta: {
          align: descriptor.align,
          mobilePriority: descriptor.mobilePriority,
        },
      })),
    ],
    [descriptors, detailHrefPrefix],
  );

  // TanStack Table intentionally exposes mutable callbacks that React Compiler
  // does not memoize; correctness does not depend on compiler memoization.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns,
    state: { rowSelection, sorting },
    enableRowSelection: true,
    manualSorting: true,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    onRowSelectionChange: setRowSelection,
    onSortingChange: (updater) => {
      const nextSorting =
        typeof updater === "function" ? updater(sorting) : updater;
      setSorting(nextSorting);
      const parameters = new URLSearchParams(searchParams.toString());
      if (nextSorting[0]) {
        parameters.set("sort", nextSorting[0].id);
        parameters.set("direction", nextSorting[0].desc ? "desc" : "asc");
      } else {
        parameters.delete("sort");
        parameters.delete("direction");
      }
      parameters.delete("page");
      router.replace(`${pathname}?${parameters.toString()}`, { scroll: false });
    },
  });

  const selectedCount = table.getSelectedRowModel().rows.length;

  return (
    <div className={cn("relative", className)}>
      <div className="flex min-h-12 items-center justify-between border-b border-border px-4">
        <p className="text-xs font-medium text-muted">
          {selectedCount
            ? `Đã chọn ${selectedCount} bản ghi trên trang`
            : `${rows.length} bản ghi trên trang`}
        </p>
        <details className="relative">
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-muted outline-none hover:bg-ink/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-primary/20">
            <Columns3 className="size-4" />
            Cột hiển thị
          </summary>
          <div className="absolute right-0 z-20 mt-2 min-w-52 rounded-xl border border-border bg-surface p-2 shadow-xl">
            {table
              .getAllLeafColumns()
              .filter((column) => column.getCanHide())
              .map((column) => {
                const descriptor = descriptors.find(
                  (item) => item.key === column.id,
                );
                return (
                  <label
                    key={column.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-ink/5"
                  >
                    <input
                      type="checkbox"
                      checked={column.getIsVisible()}
                      onChange={column.getToggleVisibilityHandler()}
                      className="size-4 accent-primary"
                    />
                    {descriptor?.label ?? column.id}
                  </label>
                );
              })}
          </div>
        </details>
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="bg-app/70">
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta as
                    | { align?: "left" | "right" }
                    | undefined;
                  return (
                    <th
                      key={header.id}
                      className={cn(
                        "h-11 whitespace-nowrap px-4 text-left text-xs font-semibold text-muted",
                        meta?.align === "right" && "text-right",
                      )}
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1 hover:text-foreground"
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          <span aria-hidden="true">
                            {header.column.getIsSorted() === "asc"
                              ? "↑"
                              : header.column.getIsSorted() === "desc"
                                ? "↓"
                                : "↕"}
                          </span>
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className="border-t border-border/70 transition hover:bg-primary/[0.025]"
              >
                {row.getVisibleCells().map((cell) => {
                  const meta = cell.column.columnDef.meta as
                    | { align?: "left" | "right" }
                    | undefined;
                  return (
                    <td
                      key={cell.id}
                      className={cn(
                        "h-14 max-w-[360px] px-4 text-muted-strong",
                        meta?.align === "right" &&
                          "text-right font-medium tabular-nums",
                      )}
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 p-3 md:hidden">
        {table.getRowModel().rows.map((row) => (
          <article
            key={row.id}
            className="rounded-xl border border-border bg-surface p-4"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                {detailHrefPrefix ? (
                  <Link
                    href={`${detailHrefPrefix}/${row.original.id}`}
                    className="font-semibold text-foreground hover:text-primary"
                  >
                    {String(row.original[descriptors[0]?.key ?? "id"] ?? "Chi tiết")}
                  </Link>
                ) : (
                  <p className="font-semibold text-foreground">
                    {String(row.original[descriptors[0]?.key ?? "id"] ?? row.id)}
                  </p>
                )}
              </div>
              <input
                type="checkbox"
                checked={row.getIsSelected()}
                onChange={row.getToggleSelectedHandler()}
                aria-label={`Chọn bản ghi ${row.id}`}
                className="size-4 accent-primary"
              />
            </div>
            <dl className="grid gap-2">
              {descriptors.slice(1, 6).map((descriptor) => (
                <div
                  key={descriptor.key}
                  className="grid grid-cols-[110px_1fr] gap-3 text-xs"
                >
                  <dt className="text-muted">{descriptor.label}</dt>
                  <dd className="min-w-0 text-right font-medium text-muted-strong">
                    {displayValue(
                      row.original[descriptor.key],
                      descriptor,
                      row.original,
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </div>
  );
}

declare module "@tanstack/react-table" {
  // Generic parameters are required by TanStack's declaration-merging contract.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    align?: "left" | "right";
    mobilePriority?: boolean;
  }
}
