import { cn } from "@/src/lib/utils";

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-xl bg-gradient-to-r from-ink/5 via-ink/9 to-ink/5 bg-[length:240%_100%]",
        className,
      )}
      {...props}
    />
  );
}

