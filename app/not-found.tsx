import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";
import { BrandMark } from "@/src/components/brand-mark";
import { buttonVariants } from "@/src/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-app px-5 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-7 text-center shadow-card sm:p-10">
        <BrandMark className="justify-center" />
        <span className="mx-auto mt-10 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <SearchX className="size-6" />
        </span>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-primary">
          404
        </p>
        <h1 className="mt-2 text-2xl font-semibold">Không tìm thấy trang</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Liên kết có thể đã thay đổi hoặc bạn không có quyền xem nội dung này.
        </p>
        <Link href="/app" className={buttonVariants({ className: "mt-7" })}>
          <ArrowLeft className="size-4" />
          Về tổng quan
        </Link>
      </div>
    </main>
  );
}

