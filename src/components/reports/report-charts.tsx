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
import { ChartColumnBig, Route, TrendingUp } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import type {
  PipelineReportRow,
  ReportDimensionRow,
  SalesReportRow,
} from "@/src/server/queries/reports";

const COLORS = ["#5B6CFF", "#7457F6", "#2CB7EA", "#55CFA9", "#F2BF4A", "#FF8A61", "#E55768"];

function compact(value: number) {
  return new Intl.NumberFormat("vi-VN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function money(value: number, currencyCode: string) {
  try {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: currencyCode,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${new Intl.NumberFormat("vi-VN").format(value)} ${currencyCode}`;
  }
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="grid h-[280px] place-items-center rounded-2xl border border-dashed border-border bg-app/60 px-6 text-center">
      <div>
        <ChartColumnBig className="mx-auto size-7 text-primary" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold">Chưa có dữ liệu phù hợp</p>
        <p className="mt-1 max-w-xs text-xs leading-5 text-muted">{message}</p>
      </div>
    </div>
  );
}

export function ReportCharts({
  salesRows,
  dimensionRows,
  pipeline,
  currencyCode,
}: {
  salesRows: SalesReportRow[];
  dimensionRows: ReportDimensionRow[];
  pipeline: PipelineReportRow[];
  currencyCode: string;
}) {
  const topDimensions = dimensionRows.slice(0, 12);

  return (
    <section className="grid gap-4 xl:grid-cols-2" aria-label="Biểu đồ báo cáo">
      <Card className="min-w-0 xl:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-5 text-primary" aria-hidden="true" />
            Doanh thu, thực thu và công nợ
          </CardTitle>
          <CardDescription>Dữ liệu tổng hợp theo chiều phân tích đang chọn.</CardDescription>
        </CardHeader>
        <CardContent>
          {salesRows.length === 0 ? (
            <EmptyChart message="Hãy mở rộng kỳ báo cáo hoặc điều chỉnh bộ lọc." />
          ) : (
            <div className="h-[330px] w-full" role="img" aria-label="Biểu đồ doanh thu thực thu và công nợ">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesRows} margin={{ left: 2, right: 16, top: 10 }} accessibilityLayer>
                  <defs>
                    <linearGradient id="reportRevenue" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#5B6CFF" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#5B6CFF" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#E7EAF1" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={22} tick={{ fontSize: 11, fill: "#667085" }} />
                  <YAxis axisLine={false} tickLine={false} tickFormatter={compact} width={62} tick={{ fontSize: 11, fill: "#667085" }} />
                  <Tooltip formatter={(value) => money(Number(value), currencyCode)} contentStyle={{ borderRadius: 14, border: "1px solid #E7EAF1" }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(value) => ({ revenue: "Doanh thu", collected: "Thực thu", receivable: "Công nợ" })[String(value) as "revenue" | "collected" | "receivable"] ?? String(value)} />
                  <Area dataKey="revenue" stroke="#5B6CFF" strokeWidth={2.2} fill="url(#reportRevenue)" type="monotone" />
                  <Area dataKey="collected" stroke="#33B88A" strokeWidth={2} fill="transparent" type="monotone" />
                  <Area dataKey="receivable" stroke="#E55768" strokeWidth={2} fill="transparent" type="monotone" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Phân bổ doanh số</CardTitle>
          <CardDescription>Tối đa 12 nhóm có giá trị cao nhất.</CardDescription>
        </CardHeader>
        <CardContent>
          {topDimensions.length === 0 ? (
            <EmptyChart message="Chưa có đơn hàng trong chiều phân tích này." />
          ) : (
            <div className="h-[310px] w-full" role="img" aria-label="Biểu đồ phân bổ doanh số">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topDimensions} layout="vertical" margin={{ left: 4, right: 18 }} accessibilityLayer>
                  <CartesianGrid horizontal={false} stroke="#E7EAF1" strokeDasharray="3 5" />
                  <XAxis type="number" axisLine={false} tickLine={false} tickFormatter={compact} tick={{ fontSize: 11, fill: "#667085" }} />
                  <YAxis type="category" dataKey="label" width={112} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#475467" }} tickFormatter={(value: string) => value.length > 20 ? `${value.slice(0, 19)}…` : value} />
                  <Tooltip formatter={(value) => money(Number(value), currencyCode)} contentStyle={{ borderRadius: 14, border: "1px solid #E7EAF1" }} />
                  <Bar dataKey="amount" radius={[0, 8, 8, 0]} fill="#7457F6" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Route className="size-5 text-violet" aria-hidden="true" />
            Pipeline và dự báo
          </CardTitle>
          <CardDescription>Giá trị gốc và giá trị theo xác suất từng giai đoạn.</CardDescription>
        </CardHeader>
        <CardContent>
          {pipeline.length === 0 ? (
            <EmptyChart message="Thêm ngày dự kiến chốt cho cơ hội đang mở." />
          ) : (
            <div className="h-[310px] w-full" role="img" aria-label="Biểu đồ pipeline và dự báo">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pipeline} margin={{ left: 0, right: 12, top: 4 }} accessibilityLayer>
                  <CartesianGrid vertical={false} stroke="#E7EAF1" strokeDasharray="3 5" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#667085" }} />
                  <YAxis axisLine={false} tickLine={false} tickFormatter={compact} width={62} tick={{ fontSize: 11, fill: "#667085" }} />
                  <Tooltip formatter={(value) => money(Number(value), currencyCode)} contentStyle={{ borderRadius: 14, border: "1px solid #E7EAF1" }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(value) => value === "amount" ? "Giá trị" : "Theo xác suất"} />
                  <Bar dataKey="amount" radius={[7, 7, 0, 0]}>
                    {pipeline.map((item, index) => (
                      <Cell key={`${item.label}-${index}`} fill={item.color && /^#[\da-f]{6}$/i.test(item.color) ? item.color : COLORS[index % COLORS.length]} />
                    ))}
                  </Bar>
                  <Bar dataKey="weighted" fill="#55CFA9" radius={[7, 7, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
