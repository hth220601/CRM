import Link from "next/link";
import {
  Building2,
  ContactRound,
  Package,
  ReceiptText,
  Search,
  ShoppingCart,
  TrendingUp,
} from "lucide-react";
import { EmptyState } from "@/src/components/entity/empty-state";
import { CustomerMiniCard } from "@/src/components/customers/customer-mini-card";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  globalSearch,
  parseGlobalSearchQuery,
  type SearchEntityType,
} from "@/src/server/queries/search";

export const dynamic = "force-dynamic";

const ENTITY_META: Record<
  SearchEntityType,
  { label: string; icon: typeof Building2; color: string }
> = {
  customer: {
    label: "Khách hàng",
    icon: Building2,
    color: "bg-primary-soft text-primary-strong",
  },
  contact: {
    label: "Liên hệ",
    icon: ContactRound,
    color: "bg-mint/12 text-success-strong",
  },
  product: {
    label: "Hàng hóa",
    icon: Package,
    color: "bg-sky/12 text-sky-strong",
  },
  opportunity: {
    label: "Cơ hội",
    icon: TrendingUp,
    color: "bg-violet/12 text-primary-strong",
  },
  quotation: {
    label: "Báo giá",
    icon: ReceiptText,
    color: "bg-warning/15 text-warning-strong",
  },
  order: {
    label: "Đơn hàng",
    icon: ShoppingCart,
    color: "bg-coral/12 text-danger-strong",
  },
};

export default async function GlobalSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const parsed = parseGlobalSearchQuery(q);
  const session = await resolveTenantSession();

  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Phiên làm việc không hợp lệ">
        Vui lòng đăng nhập lại để sử dụng tìm kiếm toàn hệ thống.
      </Alert>
    );
  }

  let results: Awaited<ReturnType<typeof globalSearch>> = [];
  let error: string | null = null;
  if (parsed.success) {
    try {
      results = await globalSearch(session.context, parsed.data);
    } catch (caught) {
      error =
        caught instanceof Error
          ? caught.message
          : "Không thể hoàn tất tìm kiếm.";
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tìm kiếm toàn hệ thống"
        title={parsed.success ? `Kết quả cho “${parsed.data}”` : "Tìm bản ghi"}
        description="Kết quả được giới hạn theo workspace, quyền và phạm vi dữ liệu của bạn."
      />

      {!parsed.success ? (
        <Alert
          tone="info"
          title="Từ khóa chưa hợp lệ"
          className="border-warning/25 bg-warning/10 text-warning-strong"
        >
          {parsed.error.issues[0]?.message ?? "Nhập ít nhất 2 ký tự."}
        </Alert>
      ) : null}
      {error ? (
        <Alert tone="danger" title="Tìm kiếm chưa thành công">
          {error}
        </Alert>
      ) : null}

      {parsed.success && !error && results.length === 0 ? (
        <EmptyState
          title="Không tìm thấy bản ghi phù hợp"
          description="Thử tên, mã, mã số thuế, email, điện thoại hoặc SKU khác."
        />
      ) : null}

      {results.length > 0 ? (
        <section
          aria-label="Kết quả tìm kiếm"
          className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div className="flex items-center gap-2">
              <Search className="size-4 text-primary" aria-hidden="true" />
              <h2 className="font-semibold">{results.length} kết quả</h2>
            </div>
            <span className="text-xs text-muted">Tối đa 40 bản ghi</span>
          </div>
          <ul className="divide-y divide-border">
            {results.map((result) => {
              const meta = ENTITY_META[result.entityType];
              const Icon = meta.icon;
              return (
                <li
                  key={`${result.entityType}-${result.entityId}`}
                  className="flex items-center"
                >
                  <Link
                    href={result.href}
                    className="group flex min-w-0 flex-1 items-start gap-4 px-5 py-4 outline-none transition hover:bg-ink/3 focus-visible:bg-primary-soft/45 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/15"
                  >
                    <span
                      className={`grid size-10 shrink-0 place-items-center rounded-xl ${meta.color}`}
                    >
                      <Icon className="size-[18px]" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold group-hover:text-primary-strong">
                          {result.title}
                        </span>
                        <Badge>{meta.label}</Badge>
                      </span>
                      {result.subtitle ? (
                        <span className="mt-1 block truncate text-sm text-muted">
                          {result.subtitle}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                  {result.entityType === "customer" ? (
                    <span className="pr-4">
                      <CustomerMiniCard
                        customerId={result.entityId}
                        customerName={result.title}
                      />
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
