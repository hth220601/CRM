"use client";

import dynamic from "next/dynamic";
import type {
  PipelineChartDatum,
  SalesChartDatum,
} from "@/src/server/queries/dashboard";
import type { ChartDatum } from "@/src/types/crm";

const DashboardCharts = dynamic(
  () =>
    import("@/src/components/dashboard/dashboard-charts").then(
      (module) => module.DashboardCharts,
    ),
  {
    ssr: false,
    loading: () => (
      <section
        aria-label="Đang tải biểu đồ"
        className="grid gap-4 xl:grid-cols-2"
      >
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="h-[360px] animate-pulse rounded-2xl border border-border bg-surface"
          />
        ))}
      </section>
    ),
  },
);

export function DashboardChartsLazy(props: {
  currencyCode: string;
  pipeline: PipelineChartDatum[];
  sales: SalesChartDatum[];
  topProducts: ChartDatum[];
}) {
  return <DashboardCharts {...props} />;
}
