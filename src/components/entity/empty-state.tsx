import Link from "next/link";
import { Inbox, Plus } from "lucide-react";
import { buttonVariants } from "@/src/components/ui/button";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-primary/8 text-primary">
        <Inbox className="size-6" />
      </span>
      <h2 className="mt-5 text-base font-semibold">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted">{description}</p>
      {action ? (
        <Link href={action.href} className={buttonVariants({ className: "mt-6" })}>
          <Plus className="size-4" />
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

