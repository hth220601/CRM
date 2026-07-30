"use client";

import Link from "next/link";
import { Dialog } from "radix-ui";
import { LoaderCircle, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CustomerMiniCard } from "@/src/components/customers/customer-mini-card";

interface SearchResult {
  entityType: string;
  entityId: string;
  title: string;
  subtitle: string | null;
  href: string;
}

const RECENT_KEY = "biocrm.global-search.recent";

export function GlobalSearchDialog({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [recent, setRecent] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
      return Array.isArray(stored)
        ? stored.filter((item) => typeof item === "string").slice(0, 5)
        : [];
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const shortcut = (event: KeyboardEvent) => {
      const target = event.target;
      const editable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === "/" && !editable) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [enabled]);

  useEffect(() => {
    if (!open || query.trim().length < 2) return;
    const timeout = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError("");
      try {
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(query.trim())}`,
          { signal: controller.signal },
        );
        const payload = (await response.json()) as {
          error?: string;
          results?: SearchResult[];
        };
        if (!response.ok) throw new Error(payload.error);
        setResults(payload.results ?? []);
        setActiveIndex(0);
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "Chưa thể tìm kiếm.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      abortRef.current?.abort();
    };
  }, [open, query]);

  if (!enabled) return null;

  function remember(value: string) {
    const next = [value, ...recent.filter((item) => item !== value)].slice(0, 5);
    setRecent(next);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  }

  function openResult(result: SearchResult) {
    remember(query.trim());
    setOpen(false);
    router.push(result.href);
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="relative flex h-10 min-w-0 max-w-xl flex-1 items-center rounded-xl bg-ink/4 pl-10 pr-14 text-left text-sm text-muted outline-none transition hover:bg-ink/5 focus-visible:ring-3 focus-visible:ring-primary/20"
        >
          <Search className="absolute left-3 size-[18px]" aria-hidden="true" />
          <span className="truncate">
            Tìm khách hàng, liên hệ, báo giá, đơn hàng, sản phẩm...
          </span>
          <kbd className="absolute right-2 rounded-md border bg-surface px-1.5 py-0.5 text-[10px] font-semibold">
            Ctrl K
          </kbd>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-ink/45 backdrop-blur-sm" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          className="fixed left-1/2 top-[8vh] z-[91] w-[min(720px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-2xl border bg-surface shadow-2xl"
        >
          <Dialog.Title className="sr-only">Tìm kiếm toàn hệ thống</Dialog.Title>
          <div className="relative border-b p-3">
            <Search className="absolute left-6 top-1/2 size-5 -translate-y-1/2 text-muted" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setQuery(value);
                if (value.trim().length < 2) {
                  abortRef.current?.abort();
                  setResults([]);
                  setLoading(false);
                  setError("");
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" && results.length) {
                  event.preventDefault();
                  setActiveIndex((index) => (index + 1) % results.length);
                } else if (event.key === "ArrowUp" && results.length) {
                  event.preventDefault();
                  setActiveIndex(
                    (index) => (index - 1 + results.length) % results.length,
                  );
                } else if (event.key === "Enter" && results[activeIndex]) {
                  event.preventDefault();
                  openResult(results[activeIndex]);
                }
              }}
              placeholder="Nhập tên, mã, MST, SKU, số báo giá..."
              className="h-12 w-full rounded-xl bg-app pl-11 pr-12 text-base outline-none focus:ring-3 focus:ring-primary/15"
            />
            {loading ? (
              <LoaderCircle className="absolute right-6 top-1/2 size-5 -translate-y-1/2 animate-spin text-primary" />
            ) : (
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Đóng tìm kiếm"
                  className="absolute right-5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg hover:bg-ink/5"
                >
                  <X className="size-4" />
                </button>
              </Dialog.Close>
            )}
          </div>
          <div className="max-h-[65vh] overflow-auto p-2">
            {error ? (
              <p className="p-4 text-sm text-danger">{error}</p>
            ) : query.trim().length < 2 ? (
              <div className="p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Tìm gần đây
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {recent.length ? (
                    recent.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setQuery(item)}
                        className="rounded-lg border px-3 py-2 text-sm hover:border-primary/35"
                      >
                        {item}
                      </button>
                    ))
                  ) : (
                    <p className="text-sm text-muted">Chưa có từ khóa gần đây.</p>
                  )}
                </div>
              </div>
            ) : !loading && results.length === 0 ? (
              <div className="p-5 text-sm text-muted">
                <p>Không tìm thấy kết quả phù hợp.</p>
                <Link
                  href={`/app/tim-kiem?q=${encodeURIComponent(query.trim())}`}
                  onClick={() => setOpen(false)}
                  className="mt-2 inline-flex font-semibold text-primary hover:underline"
                >
                  Mở trang tìm kiếm chi tiết
                </Link>
              </div>
            ) : (
              results.map((result, index) => (
                <div
                  key={`${result.entityType}-${result.entityId}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={`flex items-center rounded-xl ${
                    index === activeIndex ? "bg-primary/8" : "hover:bg-ink/4"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openResult(result)}
                    className="min-w-0 flex-1 px-4 py-3 text-left"
                  >
                    <span className="flex items-center justify-between gap-3">
                      <span className="truncate font-semibold">{result.title}</span>
                      <span className="rounded-full bg-app px-2 py-1 text-[10px] uppercase text-muted">
                        {result.entityType}
                      </span>
                    </span>
                    {result.subtitle ? (
                      <span className="mt-1 block truncate text-xs text-muted">
                        {result.subtitle}
                      </span>
                    ) : null}
                  </button>
                  {result.entityType === "customer" ? (
                    <span className="pr-3">
                      <CustomerMiniCard
                        customerId={result.entityId}
                        customerName={result.title}
                      />
                    </span>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
