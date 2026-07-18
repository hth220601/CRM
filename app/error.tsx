"use client";

import { CircleAlert, RotateCcw } from "lucide-react";
import { useEffect } from "react";
import { BrandMark } from "@/src/components/brand-mark";
import { Button } from "@/src/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("BioCRM render error", {
      digest: error.digest,
      name: error.name,
    });
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-app px-5 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-7 text-center shadow-card sm:p-10">
        <BrandMark className="justify-center" />
        <span className="mx-auto mt-10 grid size-14 place-items-center rounded-2xl bg-danger/10 text-danger">
          <CircleAlert className="size-6" />
        </span>
        <h1 className="mt-5 text-2xl font-semibold">
          Chưa thể tải nội dung này
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Dữ liệu của bạn không bị thay đổi. Hãy thử tải lại; nếu lỗi tiếp diễn,
          gửi mã sự cố cho quản trị viên.
        </p>
        {error.digest ? (
          <p className="mt-3 font-mono text-xs text-muted">
            Mã sự cố: {error.digest}
          </p>
        ) : null}
        <Button onClick={reset} className="mt-7">
          <RotateCcw className="size-4" />
          Thử lại
        </Button>
      </div>
    </main>
  );
}

