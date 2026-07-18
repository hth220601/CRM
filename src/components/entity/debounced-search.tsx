"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Input } from "@/src/components/ui/input";

export function DebouncedSearch({
  placeholder = "Tìm kiếm...",
  delay = 350,
}: {
  placeholder?: string;
  delay?: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentQuery = searchParams.get("q") ?? "";
  const [query, setQuery] = useState(currentQuery);

  useEffect(() => {
    if (query === currentQuery) return;
    const timer = window.setTimeout(() => {
      const parameters = new URLSearchParams(searchParams.toString());
      if (query.trim()) parameters.set("q", query.trim());
      else parameters.delete("q");
      parameters.delete("page");
      router.replace(`${pathname}?${parameters.toString()}`, { scroll: false });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [currentQuery, delay, pathname, query, router, searchParams]);

  return (
    <div className="relative min-w-0 flex-1 sm:max-w-md">
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="bg-surface pl-10 pr-10"
      />
      {query ? (
        <button
          type="button"
          onClick={() => setQuery("")}
          className="absolute right-1 top-1 grid size-9 place-items-center rounded-lg text-muted hover:bg-ink/5 hover:text-foreground"
          aria-label="Xóa tìm kiếm"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
