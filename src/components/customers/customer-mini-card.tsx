"use client";

import Link from "next/link";
import { Eye, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface MiniCardData {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  taxId: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  province: string | null;
  status: string;
  tags: string[];
  orderCount: number;
  openOpportunityCount: number;
  nextActivity: { title: string; due_at: string | null } | null;
  financial: {
    totalRevenue: string;
    totalReceivable: string;
    currencyCode: string;
  } | null;
  quickActions: Array<{ href: string; key: string; label: string }>;
}

const cache = new Map<string, MiniCardData>();

export function CustomerMiniCard({
  customerId,
  customerName,
}: {
  customerId: string;
  customerName: string;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<MiniCardData | null>(
    () => cache.get(customerId) ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const timerRef = useRef<number | null>(null);

  async function show() {
    setOpen(true);
    if (data || loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/customers/${customerId}/mini-card`);
      const payload = (await response.json()) as {
        customer?: MiniCardData;
        error?: string;
      };
      if (!response.ok || !payload.customer) throw new Error(payload.error);
      cache.set(customerId, payload.customer);
      setData(payload.customer);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Chưa thể tải hồ sơ nhanh.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => {
        timerRef.current = window.setTimeout(() => void show(), 400);
      }}
      onMouseLeave={() => {
        if (timerRef.current) window.clearTimeout(timerRef.current);
      }}
    >
      <button
        type="button"
        aria-label={`Xem nhanh ${customerName}`}
        onFocus={() => void show()}
        onClick={() => (open ? setOpen(false) : void show())}
        className="grid size-8 place-items-center rounded-lg text-muted hover:bg-primary/8 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/30"
      >
        <Eye className="size-4" />
      </button>
      {open ? (
        <span className="fixed inset-x-3 bottom-3 z-[80] max-h-[80vh] overflow-auto rounded-2xl border bg-surface p-4 text-left shadow-2xl sm:absolute sm:inset-auto sm:right-0 sm:top-10 sm:w-[380px]">
          <span className="flex items-start justify-between gap-3">
            <span>
              <span className="block font-semibold">{data?.name ?? customerName}</span>
              <span className="mt-0.5 block text-xs text-muted">{data?.code}</span>
            </span>
            <button
              type="button"
              aria-label="Đóng hồ sơ nhanh"
              onClick={() => setOpen(false)}
              className="grid size-8 place-items-center rounded-lg hover:bg-ink/5"
            >
              <X className="size-4" />
            </button>
          </span>
          {loading ? (
            <span className="grid min-h-36 place-items-center">
              <LoaderCircle className="size-5 animate-spin text-primary" />
            </span>
          ) : error ? (
            <span className="mt-4 block text-sm text-danger">{error}</span>
          ) : data ? (
            <>
              <span className="mt-4 grid grid-cols-2 gap-2 text-xs">
                <span className="rounded-lg bg-app p-2">MST: {data.taxId || "—"}</span>
                <span className="rounded-lg bg-app p-2">ĐT: {data.phone || "—"}</span>
                <span className="rounded-lg bg-app p-2">Đơn: {data.orderCount}</span>
                <span className="rounded-lg bg-app p-2">
                  Cơ hội mở: {data.openOpportunityCount}
                </span>
              </span>
              {data.email ? (
                <a
                  href={`mailto:${data.email}`}
                  className="mt-3 block truncate text-sm text-primary hover:underline"
                >
                  {data.email}
                </a>
              ) : null}
              {data.financial ? (
                <span className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <span>Doanh thu: {data.financial.totalRevenue}</span>
                  <span>Công nợ: {data.financial.totalReceivable}</span>
                </span>
              ) : null}
              <span className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/app/khach-hang/${data.id}`}
                  className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white"
                >
                  Mở hồ sơ
                </Link>
                {data.quickActions.map((action) => (
                  <Link
                    key={action.key}
                    href={action.href}
                    className="rounded-lg border px-3 py-2 text-xs font-semibold hover:border-primary/35 hover:text-primary"
                  >
                    {action.label}
                  </Link>
                ))}
              </span>
            </>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
