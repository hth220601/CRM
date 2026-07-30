"use client";

import Link from "next/link";
import { LoaderCircle, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { CustomerMiniCard } from "@/src/components/customers/customer-mini-card";

interface CustomerSearchResult {
  id: string;
  code: string;
  name: string;
  short_name: string | null;
  tax_id: string | null;
  phone: string | null;
  email: string | null;
  province: string | null;
  status: string;
  owner_name: string | null;
  tags: string[];
}

export function CustomerSearch({
  canCreate = false,
  defaultLabel = "",
  defaultValue = "",
  locked = false,
  name = "customerId",
  onValueChange,
  required = false,
}: {
  canCreate?: boolean;
  defaultLabel?: string;
  defaultValue?: string;
  locked?: boolean;
  name?: string;
  onValueChange?: (value: string) => void;
  required?: boolean;
}) {
  const listId = useId();
  const [selectedId, setSelectedId] = useState(defaultValue);
  const [query, setQuery] = useState(defaultLabel);
  const [results, setResults] = useState<CustomerSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (locked || !open) return;
    const timeout = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError("");
      try {
        const response = await fetch(
          `/api/customers/search?q=${encodeURIComponent(query)}`,
          { signal: controller.signal },
        );
        const payload = (await response.json()) as {
          error?: string;
          results?: CustomerSearchResult[];
        };
        if (!response.ok) throw new Error(payload.error);
        setResults(payload.results ?? []);
        setActiveIndex(0);
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") return;
        setError(
          caught instanceof Error
            ? caught.message
            : "Chưa thể tìm khách hàng.",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => {
      window.clearTimeout(timeout);
      abortRef.current?.abort();
    };
  }, [locked, open, query]);

  function select(result: CustomerSearchResult) {
    setSelectedId(result.id);
    setQuery(result.name);
    onValueChange?.(result.id);
    setOpen(false);
  }

  return (
    <div className="relative">
      <input type="hidden" name={name} value={selectedId} />
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          id={name}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={open}
          aria-activedescendant={
            open && results[activeIndex]
              ? `${listId}-${results[activeIndex].id}`
              : undefined
          }
          required={required && !selectedId}
          readOnly={locked}
          value={query}
          placeholder="Tìm theo tên, mã, MST, điện thoại, email..."
          className="min-h-11 w-full rounded-xl border border-border bg-surface pl-10 pr-10 text-sm outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12"
          onFocus={() => !locked && setOpen(true)}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setSelectedId("");
            onValueChange?.("");
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              return;
            }
            if (!open || results.length === 0) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((index) => (index + 1) % results.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex(
                (index) => (index - 1 + results.length) % results.length,
              );
            } else if (event.key === "Home") {
              event.preventDefault();
              setActiveIndex(0);
            } else if (event.key === "End") {
              event.preventDefault();
              setActiveIndex(results.length - 1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              select(results[activeIndex]);
            }
          }}
        />
        {loading ? (
          <LoaderCircle className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-primary" />
        ) : selectedId && !locked ? (
          <button
            type="button"
            aria-label="Bỏ chọn khách hàng"
            onClick={() => {
              setSelectedId("");
              setQuery("");
              onValueChange?.("");
              setOpen(true);
            }}
            className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg hover:bg-ink/5"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      {locked ? (
        <p className="mt-1 text-xs text-muted">
          Khách hàng được khóa theo ngữ cảnh hồ sơ.
        </p>
      ) : null}

      {open ? (
        <div
          id={listId}
          role="listbox"
          className="absolute z-50 mt-1 max-h-80 w-full overflow-auto rounded-xl border bg-surface p-1.5 shadow-xl"
        >
          {error ? (
            <p className="px-3 py-4 text-sm text-danger">{error}</p>
          ) : !loading && results.length === 0 ? (
            <div className="px-3 py-4 text-sm text-muted">
              <p>Không tìm thấy khách hàng phù hợp.</p>
              {canCreate ? (
                <Link
                  href={`/app/khach-hang/new${query ? `?q=${encodeURIComponent(query)}` : ""}`}
                  className="mt-2 inline-flex font-semibold text-primary hover:underline"
                >
                  Tạo khách hàng mới
                </Link>
              ) : null}
            </div>
          ) : (
            results.map((result, index) => (
              <div
                id={`${listId}-${result.id}`}
                key={result.id}
                role="option"
                aria-selected={index === activeIndex}
                className={`flex items-center rounded-lg ${
                  index === activeIndex ? "bg-primary/8" : "hover:bg-ink/4"
                }`}
              >
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(result)}
                  className="min-w-0 flex-1 px-3 py-2.5 text-left"
                >
                  <span className="block truncate text-sm font-semibold">
                    {result.name}
                    {result.short_name ? ` · ${result.short_name}` : ""}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted">
                    {[result.code, result.tax_id, result.phone, result.province]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
                <span className="pr-2">
                  <CustomerMiniCard
                    customerId={result.id}
                    customerName={result.name}
                  />
                </span>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
