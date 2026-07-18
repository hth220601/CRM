import { Skeleton } from "@/src/components/ui/skeleton";

export default function AdministrationLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Đang tải quản trị">
      <Skeleton className="h-14 w-full rounded-2xl" />
      <Skeleton className="h-9 w-80 max-w-full" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-52 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
