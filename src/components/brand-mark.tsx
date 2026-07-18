import { Dna } from "lucide-react";
import { cn } from "@/src/lib/utils";

export function BrandMark({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-primary to-violet text-white shadow-lg shadow-primary/20">
        <Dna className="size-5" strokeWidth={2.3} aria-hidden="true" />
      </span>
      {compact ? null : (
        <span className="leading-none">
          <span className="block text-[17px] font-bold tracking-[-0.03em] text-foreground">
            BioCRM
          </span>
          <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
            Business OS
          </span>
        </span>
      )}
    </div>
  );
}
