import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { buttonVariants } from "@/src/components/ui/button";
import { cn } from "@/src/lib/utils";

export function PageHeader({
  title,
  description,
  eyebrow,
  primaryAction,
  secondaryActions = [],
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  primaryAction?: { label: string; href: string };
  secondaryActions?: Array<{ label: string; href: string }>;
}) {
  return (
    <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-primary">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-[-0.035em] text-foreground sm:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            {description}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {secondaryActions.map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className={buttonVariants({ variant: "outline" })}
          >
            {action.label}
            <ChevronRight className="size-3.5" />
          </Link>
        ))}
        {primaryAction ? (
          <Link
            href={primaryAction.href}
            className={cn(buttonVariants({ variant: "primary" }), "shrink-0")}
          >
            <Plus className="size-4" />
            {primaryAction.label}
          </Link>
        ) : null}
      </div>
    </header>
  );
}

