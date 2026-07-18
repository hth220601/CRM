"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/src/components/ui/button";

export function FeatureError({ reset }: { reset: () => void }) {
  return (
    <section className="grid min-h-[55vh] place-items-center px-4 py-12">
      <div className="w-full max-w-lg rounded-3xl border border-danger/20 bg-surface p-7 text-center shadow-card">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-danger/10 text-danger-strong">
          <AlertTriangle className="size-6" />
        </span>
        <h1 className="mt-4 text-xl font-semibold">Chưa thể tải dữ liệu</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Kết nối hoặc quyền truy cập có thể vừa thay đổi. Không có dữ liệu giả
          được hiển thị thay cho dữ liệu thật.
        </p>
        <Button onClick={reset} className="mt-6">
          <RefreshCw />
          Thử lại
        </Button>
      </div>
    </section>
  );
}
