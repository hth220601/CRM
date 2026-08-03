import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  Building2,
  ChartNoAxesCombined,
  CircleDollarSign,
  FileCheck2,
  HandCoins,
  PackageCheck,
  ReceiptText,
  RefreshCcwDot,
  ShoppingCart,
  TriangleAlert,
} from "lucide-react";
import { DashboardChartsLazy } from "@/src/components/dashboard/dashboard-charts-lazy";
import { DashboardFilters } from "@/src/components/dashboard/dashboard-filters";
import { Card } from "@/src/components/ui/card";
import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import type { DashboardData } from "@/src/server/queries/dashboard";
import { cn } from "@/src/lib/utils";

type KpiTone =
  | "primary"
  | "violet"
  | "sky"
  | "mint"
  | "coral"
  | "amber"
  | "rose";

interface KpiDefinition {
  key: keyof DashboardData["metrics"];
  label: string;
  icon: LucideIcon;
  format: "currency" | "integer" | "percent";
  tone: KpiTone;
}

const KPI_DEFINITIONS: KpiDefinition[] = [
  {
    key: "orderCount",
    label: "Số lượng đơn hàng",
    icon: ShoppingCart,
    format: "integer",
    tone: "primary",
  },
  {
    key: "orderValue",
    label: "Tổng giá trị đơn hàng",
    icon: PackageCheck,
    format: "currency",
    tone: "violet",
  },
  {
    key: "recognizedRevenue",
    label: "Doanh thu đã ghi nhận",
    icon: ChartNoAxesCombined,
    format: "currency",
    tone: "sky",
  },
  {
    key: "collectedAmount",
    label: "Thực thu",
    icon: HandCoins,
    format: "currency",
    tone: "mint",
  },
  {
    key: "receivableAmount",
    label: "Còn phải thu",
    icon: Banknote,
    format: "currency",
    tone: "coral",
  },
  {
    key: "quotationValue",
    label: "Giá trị báo giá",
    icon: ReceiptText,
    format: "currency",
    tone: "amber",
  },
  {
    key: "pipelineValue",
    label: "Giá trị pipeline",
    icon: CircleDollarSign,
    format: "currency",
    tone: "primary",
  },
  {
    key: "conversionRate",
    label: "Tỷ lệ chuyển đổi",
    icon: FileCheck2,
    format: "percent",
    tone: "violet",
  },
  {
    key: "newCustomers",
    label: "Khách hàng mới",
    icon: Building2,
    format: "integer",
    tone: "sky",
  },
  {
    key: "repeatCustomers",
    label: "Khách hàng mua lại",
    icon: RefreshCcwDot,
    format: "integer",
    tone: "mint",
  },
  {
    key: "overdueOrders",
    label: "Đơn hàng quá hạn thanh toán",
    icon: TriangleAlert,
    format: "integer",
    tone: "rose",
  },
];

const toneClasses: Record<KpiTone, string> = {
  primary: "bg-primary/10 text-primary",
  violet: "bg-violet/10 text-violet",
  sky: "bg-sky/10 text-sky-strong",
  mint: "bg-mint/12 text-success-strong",
  coral: "bg-coral/12 text-[#bd4c27]",
  amber: "bg-warning/15 text-warning-strong",
  rose: "bg-danger/11 text-danger-strong",
};

function numberValue(value: string | number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatMetric(
  value: string | number,
  format: KpiDefinition["format"],
  currencyCode: string,
) {
  const amount = numberValue(value);
  if (format === "integer") {
    return new Intl.NumberFormat("vi-VN", {
      maximumFractionDigits: 0,
    }).format(amount);
  }
  if (format === "percent") {
    return new Intl.NumberFormat("vi-VN", {
      maximumFractionDigits: 1,
      style: "percent",
    }).format(amount / 100);
  }

  try {
    return new Intl.NumberFormat("vi-VN", {
      currency: currencyCode,
      maximumFractionDigits: 0,
      notation: Math.abs(amount) >= 1_000_000_000 ? "compact" : "standard",
      style: "currency",
    }).format(amount);
  } catch {
    return `${new Intl.NumberFormat("vi-VN", {
      maximumFractionDigits: 0,
    }).format(amount)} ${currencyCode}`;
  }
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

export function DashboardOverview({
  data,
  context,
}: {
  data: DashboardData;
  context: ActiveTenantContext;
}) {
  const permissionSet = new Set(context.permissions);

  return (
    <div className="space-y-5 lg:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary-strong">
            {context.organizationName}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-[-0.035em] text-foreground sm:text-3xl">
            Tổng quan kinh doanh
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Từ {formatDate(data.filters.from)} đến{" "}
            {formatDate(data.filters.to)} · cập nhật từ dữ liệu CRM
          </p>
        </div>
        <p className="w-fit rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary-strong">
          Phạm vi:{" "}
          {data.filters.scope === "own"
            ? "Cá nhân"
            : data.filters.scope === "team"
              ? "Đội nhóm"
              : "Toàn công ty"}
        </p>
      </div>

      <DashboardFilters filters={data.filters} />

      {!data.hasData ? (
        <section
          aria-labelledby="dashboard-empty-title"
          className="flex flex-col gap-4 rounded-2xl border border-dashed border-primary/25 bg-gradient-to-br from-primary-soft/70 to-sky/5 p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface text-primary shadow-sm">
              <ChartNoAxesCombined className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="dashboard-empty-title" className="font-semibold">
                Chưa có dữ liệu trong phạm vi này
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
                Thử mở rộng thời gian hoặc tạo giao dịch đầu tiên. Các chỉ số
                bên dưới luôn được tính trực tiếp từ dữ liệu của doanh nghiệp.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            {permissionSet.has("customers.write") ? (
              <Link
                href="/app/khach-hang/new"
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-primary/20 bg-surface px-3.5 text-sm font-semibold text-primary-strong outline-none transition hover:bg-primary-soft focus-visible:ring-3 focus-visible:ring-primary/20"
              >
                Thêm khách hàng
              </Link>
            ) : null}
            {permissionSet.has("quotations.write") ? (
              <Link
                href="/app/bao-gia/new"
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3.5 text-sm font-semibold text-white outline-none transition hover:bg-primary-strong focus-visible:ring-3 focus-visible:ring-primary/25"
              >
                Tạo báo giá
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="kpi-title">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="kpi-title" className="text-base font-semibold">
            Chỉ số trọng yếu
          </h2>
          <span className="text-xs text-muted">
            Đơn vị tiền tệ: {data.currencyCode}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-6">
          {KPI_DEFINITIONS.map((definition) => {
            const Icon = definition.icon;
            const value = data.metrics[definition.key];

            return (
              <Card
                key={definition.key}
                className={cn(
                  "min-w-0 p-4",
                  definition.key === "overdueOrders" &&
                    numberValue(value) > 0 &&
                    "border-danger/20",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="min-h-10 text-xs font-medium leading-5 text-muted-strong">
                      {definition.label}
                    </p>
                    <p
                      className="mt-2 truncate text-xl font-bold tracking-[-0.03em] text-foreground"
                      title={formatMetric(
                        value,
                        definition.format,
                        data.currencyCode,
                      )}
                    >
                      {formatMetric(
                        value,
                        definition.format,
                        data.currencyCode,
                      )}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-xl",
                      toneClasses[definition.tone],
                    )}
                  >
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      <DashboardChartsLazy
        sales={data.sales}
        pipeline={data.pipeline}
        topProducts={data.topProducts}
        currencyCode={data.currencyCode}
      />
    </div>
  );
}
