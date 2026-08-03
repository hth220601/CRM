"use client";

import dynamic from "next/dynamic";
import type { ReportCenterData } from "@/src/server/queries/reports";

const ReportCharts = dynamic(
  () =>
    import("@/src/components/reports/report-charts").then(
      (module) => module.ReportCharts,
    ),
  {
    ssr: false,
    loading: () => (
      <div
        aria-label="Đang tải biểu đồ báo cáo"
        className="grid gap-4 xl:grid-cols-2"
      >
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="h-[360px] animate-pulse rounded-2xl border border-border bg-surface"
          />
        ))}
      </div>
    ),
  },
);

export function ReportChartsLazy(props: {
  currencyCode: string;
  dimensionRows: ReportCenterData["dimensionRows"];
  pipeline: ReportCenterData["pipeline"];
  salesRows: ReportCenterData["salesRows"];
}) {
  return <ReportCharts {...props} />;
}
