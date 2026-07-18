import { Skeleton } from "@/src/components/ui/skeleton";

export default function PlatformLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải tenant">
      <Skeleton className="h-9 w-80 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-36 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-2xl" />
    </div>
  );
}
