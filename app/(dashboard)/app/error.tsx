"use client";

import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="grid min-h-[60vh] place-items-center px-4 py-12">
      <div className="w-full max-w-lg rounded-3xl border border-danger/15 bg-surface p-7 text-center shadow-card">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-danger/10 text-danger-strong">
          <AlertTriangle className="size-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-bold">Chưa thể tải dashboard</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Kết nối dữ liệu có thể đang gián đoạn hoặc quyền truy cập vừa thay
          đổi. Không có số liệu tạm nào được hiển thị thay cho dữ liệu thật.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Link
            href="/app/ban-lam-viec"
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold outline-none transition hover:bg-ink/5 focus-visible:ring-3 focus-visible:ring-primary/20"
          >
            Về bàn làm việc
          </Link>
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white outline-none transition hover:bg-primary-strong focus-visible:ring-3 focus-visible:ring-primary/25"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Thử tải lại
          </button>
        </div>
      </div>
    </section>
  );
}
