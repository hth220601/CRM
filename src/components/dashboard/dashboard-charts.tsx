"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartNoAxesCombined, PackageSearch, Route } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import type {
  PipelineChartDatum,
  SalesChartDatum,
} from "@/src/server/queries/dashboard";
import type { ChartDatum } from "@/src/types/crm";

const FALLBACK_COLORS = [
  "#5B6CFF",
  "#7457F6",
  "#2CB7EA",
  "#55CFA9",
  "#F2BF4A",
  "#FF8A61",
  "#E55768",
];

function safeChartColor(value: string | undefined, index: number) {
  return value && /^#[0-9a-f]{6}$/i.test(value)
    ? value
    : FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

function compactNumber(value: number) {
  return new Intl.NumberFormat("vi-VN", {
    compactDisplay: "short",
    maximumFractionDigits: 1,
    notation: "compact",
  }).format(value);
}

function formatCurrency(value: number, currencyCode: string) {
  return new Intl.NumberFormat("vi-VN", {
    currency: currencyCode,
    maximumFractionDigits: 0,
    notation: Math.abs(value) >= 1_000_000_000 ? "compact" : "standard",
    style: "currency",
  }).format(value);
}

function EmptyChart({
  icon: Icon,
  message,
}: {
  icon: typeof Route;
  message: string;
}) {
  return (
    <div className="grid h-[280px] place-items-center rounded-2xl border border-dashed border-border bg-app/60 px-6 text-center">
      <div>
        <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <p className="mt-3 text-sm font-semibold">Chưa có dữ liệu trong kỳ</p>
        <p className="mt-1 text-xs leading-5 text-muted">{message}</p>
      </div>
    </div>
  );
}

export function DashboardCharts({
  sales,
  pipeline,
  topProducts,
  currencyCode,
}: {
  sales: SalesChartDatum[];
  pipeline: PipelineChartDatum[];
  topProducts: ChartDatum[];
  currencyCode: string;
}) {
  const hasSales = sales.some(
    (item) => item.orderValue !== 0 || item.recognizedRevenue !== 0,
  );

  return (
    <section
      aria-labelledby="dashboard-charts-title"
      className="grid gap-4 xl:grid-cols-2"
    >
      <h2 id="dashboard-charts-title" className="sr-only">
        Biểu đồ tình hình kinh doanh
      </h2>

      <Card className="min-w-0 xl:col-span-2">
        <CardHeader className="pb-2">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
              <ChartNoAxesCombined className="size-5" aria-hidden="true" />
            </span>
            <div>
              <CardTitle>Doanh số theo thời gian</CardTitle>
              <CardDescription>
                Giá trị đơn hàng và doanh thu đã ghi nhận trong kỳ
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {!hasSales ? (
            <EmptyChart
              icon={ChartNoAxesCombined}
              message="Biểu đồ sẽ cập nhật khi có đơn hàng hoặc sự kiện ghi nhận doanh thu."
            />
          ) : (
            <div
              className="h-[320px] w-full"
              role="img"
              aria-label="Biểu đồ doanh số và doanh thu theo thời gian"
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={sales}
                  margin={{ bottom: 0, left: 0, right: 12, top: 12 }}
                  accessibilityLayer
                >
                  <defs>
                    <linearGradient id="ordersGradient" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#5B6CFF" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#5B6CFF" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="revenueGradient" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#55CFA9" stopOpacity={0.25} />
                      <stop offset="100%" stopColor="#55CFA9" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="#E7EAF1"
                    strokeDasharray="3 5"
                    vertical={false}
                  />
                  <XAxis
                    axisLine={false}
                    dataKey="label"
                    minTickGap={22}
                    tick={{ fill: "#667085", fontSize: 11 }}
                    tickLine={false}
                  />
                  <YAxis
                    axisLine={false}
                    tick={{ fill: "#667085", fontSize: 11 }}
                    tickFormatter={compactNumber}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    cursor={{ stroke: "#5B6CFF", strokeDasharray: "3 4" }}
                    contentStyle={{
                      border: "1px solid #E7EAF1",
                      borderRadius: 14,
                      boxShadow: "0 10px 30px rgb(16 24 40 / 0.12)",
                    }}
                    formatter={(value, name) => [
                      formatCurrency(Number(value), currencyCode),
                      name === "orderValue"
                        ? "Giá trị đơn hàng"
                        : "Doanh thu ghi nhận",
                    ]}
                  />
                  <Legend
                    formatter={(value) =>
                      value === "orderValue"
                        ? "Giá trị đơn hàng"
                        : "Doanh thu ghi nhận"
                    }
                    iconType="circle"
                    wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                  />
                  <Area
                    dataKey="orderValue"
                    fill="url(#ordersGradient)"
                    stroke="#5B6CFF"
                    strokeWidth={2.25}
                    type="monotone"
                  />
                  <Area
                    dataKey="recognizedRevenue"
                    fill="url(#revenueGradient)"
                    stroke="#33B88A"
                    strokeWidth={2.25}
                    type="monotone"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="pb-2">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-violet/10 text-violet">
              <Route className="size-5" aria-hidden="true" />
            </span>
            <div>
              <CardTitle>Pipeline theo giai đoạn</CardTitle>
              <CardDescription>
                Giá trị cơ hội dự kiến chốt trong kỳ
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {pipeline.length === 0 ? (
            <EmptyChart
              icon={Route}
              message="Thêm cơ hội và ngày dự kiến chốt để theo dõi pipeline."
            />
          ) : (
            <div
              className="h-[300px] w-full"
              role="img"
              aria-label="Biểu đồ pipeline theo giai đoạn"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={pipeline}
                  layout="vertical"
                  margin={{ bottom: 0, left: 4, right: 20, top: 4 }}
                  accessibilityLayer
                >
                  <CartesianGrid
                    horizontal={false}
                    stroke="#E7EAF1"
                    strokeDasharray="3 5"
                  />
                  <XAxis
                    axisLine={false}
                    tick={{ fill: "#667085", fontSize: 11 }}
                    tickFormatter={compactNumber}
                    tickLine={false}
                    type="number"
                  />
                  <YAxis
                    axisLine={false}
                    dataKey="label"
                    tick={{ fill: "#475467", fontSize: 11 }}
                    tickLine={false}
                    type="category"
                    width={108}
                  />
                  <Tooltip
                    cursor={{ fill: "rgb(91 108 255 / 0.05)" }}
                    contentStyle={{
                      border: "1px solid #E7EAF1",
                      borderRadius: 14,
                    }}
                    formatter={(value) =>
                      formatCurrency(Number(value), currencyCode)
                    }
                  />
                  <Bar dataKey="value" radius={[0, 8, 8, 0]}>
                    {pipeline.map((item, index) => (
                      <Cell
                        fill={safeChartColor(item.color, index)}
                        key={`${item.label}-${index}`}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="pb-2">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-sky/10 text-sky-strong">
              <PackageSearch className="size-5" aria-hidden="true" />
            </span>
            <div>
              <CardTitle>Top sản phẩm</CardTitle>
              <CardDescription>
                Sản phẩm có doanh số cao nhất trong kỳ
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {topProducts.length === 0 ? (
            <EmptyChart
              icon={PackageSearch}
              message="Dữ liệu sẽ xuất hiện sau khi đơn hàng có sản phẩm."
            />
          ) : (
            <div
              className="h-[300px] w-full"
              role="img"
              aria-label="Biểu đồ các sản phẩm có doanh số cao nhất"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topProducts}
                  layout="vertical"
                  margin={{ bottom: 0, left: 4, right: 20, top: 4 }}
                  accessibilityLayer
                >
                  <CartesianGrid
                    horizontal={false}
                    stroke="#E7EAF1"
                    strokeDasharray="3 5"
                  />
                  <XAxis
                    axisLine={false}
                    tick={{ fill: "#667085", fontSize: 11 }}
                    tickFormatter={compactNumber}
                    tickLine={false}
                    type="number"
                  />
                  <YAxis
                    axisLine={false}
                    dataKey="label"
                    tick={{ fill: "#475467", fontSize: 11 }}
                    tickFormatter={(value: string) =>
                      value.length > 18 ? `${value.slice(0, 17)}…` : value
                    }
                    tickLine={false}
                    type="category"
                    width={118}
                  />
                  <Tooltip
                    cursor={{ fill: "rgb(44 183 234 / 0.05)" }}
                    contentStyle={{
                      border: "1px solid #E7EAF1",
                      borderRadius: 14,
                    }}
                    formatter={(value) =>
                      formatCurrency(Number(value), currencyCode)
                    }
                  />
                  <Bar dataKey="value" fill="#2CB7EA" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
