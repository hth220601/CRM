import { BrandMark } from "@/src/components/brand-mark";
import { Skeleton } from "@/src/components/ui/skeleton";

export default function Loading() {
  return (
    <main className="min-h-screen overflow-x-hidden bg-app p-5 sm:p-8">
      <a
        href="#loading-content"
        className="sr-only z-50 rounded-lg bg-surface px-4 py-2 font-semibold shadow-lg focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Bỏ qua tới nội dung đang tải
      </a>
      <div id="loading-content" className="mx-auto w-full min-w-0 max-w-7xl">
        <BrandMark />
        <div className="mt-10 grid min-w-0 gap-5 lg:grid-cols-[260px_1fr]">
          <Skeleton className="hidden h-[680px] lg:block" />
          <div className="min-w-0">
            <Skeleton className="h-10 w-72" />
            <Skeleton className="mt-3 h-5 w-full max-w-96" />
            <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton key={index} className="h-32" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
