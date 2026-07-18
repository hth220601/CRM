import { Skeleton } from "@/src/components/ui/skeleton";

export default function AiLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải trợ lý AI">
      <div className="space-y-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-5 w-[34rem] max-w-full" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
        <Skeleton className="h-[34rem] rounded-2xl" />
        <Skeleton className="h-[34rem] rounded-2xl" />
      </div>
    </div>
  );
}
