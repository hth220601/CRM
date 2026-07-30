import Link from "next/link";
import {
  CalendarPlus,
  FileUp,
  HandCoins,
  MailPlus,
  MessageSquarePlus,
  NotebookPen,
  PhoneCall,
  Plus,
  UserPlus,
} from "lucide-react";
import type { CustomerQuickAction } from "@/src/server/services/customers";

const icons = {
  call: PhoneCall,
  care: HandCoins,
  contact: UserPlus,
  email: MailPlus,
  file: FileUp,
  meeting: CalendarPlus,
  note: NotebookPen,
  opportunity: Plus,
  quotation: MessageSquarePlus,
  task: NotebookPen,
} as const;

export function CustomerQuickActions({
  actions,
}: {
  actions: CustomerQuickAction[];
}) {
  if (actions.length === 0) return null;
  return (
    <section
      aria-labelledby="customer-quick-actions-title"
      className="rounded-2xl border bg-surface p-4 shadow-card sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="customer-quick-actions-title" className="font-semibold">
            Thao tác nhanh
          </h2>
          <p className="mt-1 text-xs text-muted">
            Form mở từ đây sẽ tự nhận đúng khách hàng trong workspace hiện tại.
          </p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {actions.map((action) => {
          const Icon = icons[action.key as keyof typeof icons] ?? Plus;
          return (
            <Link
              key={action.key}
              href={action.href}
              className="flex min-h-16 items-center gap-2 rounded-xl border bg-app/55 px-3 py-2 text-sm font-semibold transition hover:border-primary/35 hover:bg-primary/5 hover:text-primary"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{action.label}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
