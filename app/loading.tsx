import { BrandMark } from "@/src/components/brand-mark";
import { Skeleton } from "@/src/components/ui/skeleton";

export default function Loading() {
  return (
    <main className="min-h-screen bg-app p-5 sm:p-8">
      <div className="mx-auto max-w-7xl">
        <BrandMark />
        <div className="mt-10 grid gap-5 lg:grid-cols-[260px_1fr]">
          <Skeleton className="hidden h-[680px] lg:block" />
          <div>
            <Skeleton className="h-10 w-72" />
            <Skeleton className="mt-3 h-5 w-96 max-w-full" />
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

