import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  Bookmark,
  Building2,
  ChartNoAxesCombined,
  CircleDollarSign,
  Download,
  FileCheck2,
  HandCoins,
  ListChecks,
  ReceiptText,
  Share2,
  Target,
  TrendingUp,
  TriangleAlert,
  Users,
} from "lucide-react";
import { ReportChartsLazy } from "@/src/components/reports/report-charts-lazy";
import { ReportFilters } from "@/src/components/reports/report-filters";
import {
  SaveReportViewForm,
  SavedViewArchiveButton,
  TargetManagement,
} from "@/src/components/reports/report-actions";
import { Card } from "@/src/components/ui/card";
import { buttonVariants } from "@/src/components/ui/button";
import type { ReportCenterData } from "@/src/server/queries/reports";
import { cn } from "@/src/lib/utils";

type View = "overview" | "targets";
type SummaryKey = keyof ReportCenterData["summary"];

const KPI: Array<{ key: SummaryKey; label: string; format: "money" | "number" | "percent"; icon: LucideIcon; tone: string }> = [
  { key: "orderValue", label: "Giá trị đơn hàng", format: "money", icon: ReceiptText, tone: "bg-primary-soft text-primary" },
  { key: "recognizedRevenue", label: "Doanh thu ghi nhận", format: "money", icon: TrendingUp, tone: "bg-violet/10 text-violet" },
  { key: "collected", label: "Thực thu", format: "money", icon: HandCoins, tone: "bg-mint/12 text-success-strong" },
  { key: "receivable", label: "Công nợ phải thu", format: "money", icon: Banknote, tone: "bg-coral/12 text-[#bd4c27]" },
  { key: "pipeline", label: "Pipeline", format: "money", icon: CircleDollarSign, tone: "bg-sky/12 text-sky-strong" },
  { key: "weightedForecast", label: "Dự báo có trọng số", format: "money", icon: ChartNoAxesCombined, tone: "bg-primary-soft text-primary" },
  { key: "conversionRate", label: "Tỷ lệ chuyển đổi", format: "percent", icon: FileCheck2, tone: "bg-violet/10 text-violet" },
  { key: "quoteAcceptanceRate", label: "Chấp nhận báo giá", format: "percent", icon: FileCheck2, tone: "bg-mint/12 text-success-strong" },
  { key: "newCustomers", label: "Khách hàng mới", format: "number", icon: Building2, tone: "bg-sky/12 text-sky-strong" },
  { key: "repeatCustomers", label: "Khách mua lại", format: "number", icon: Users, tone: "bg-primary-soft text-primary" },
  { key: "inactiveCustomers", label: "Khách thiếu tương tác", format: "number", icon: TriangleAlert, tone: "bg-warning/15 text-warning-strong" },
  { key: "completedActivities", label: "Hoạt động hoàn tất", format: "number", icon: ListChecks, tone: "bg-mint/12 text-success-strong" },
];

function metric(value: number, format: "money" | "number" | "percent", currencyCode: string) {
  if (format === "percent") return `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
  if (format === "number") return value.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
  try {
    return new Intl.NumberFormat("vi-VN", { style: "currency", currency: currencyCode, maximumFractionDigits: 0, notation: Math.abs(value) >= 1_000_000_000 ? "compact" : "standard" }).format(value);
  } catch {
    return `${value.toLocaleString("vi-VN")} ${currencyCode}`;
  }
}

function viewHref(configuration: Record<string, string>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(configuration)) if (value) params.set(key, value);
  return `/app/bao-cao?${params.toString()}`;
}

const AGING_LABELS: Record<string, string> = {
  not_due: "Chưa đến hạn",
  days_1_30: "Quá hạn 1–30 ngày",
  days_31_60: "Quá hạn 31–60 ngày",
  days_61_90: "Quá hạn 61–90 ngày",
  days_90_plus: "Quá hạn trên 90 ngày",
};

function ExportForm({ data }: { data: ReportCenterData }) {
  if (!data.canExport) return null;
  return (
    <form action="/api/reports/export" method="get" className="space-y-3">
      {Object.entries(data.filters).map(([key, value]) => value === undefined ? null : <input key={key} type="hidden" name={key} value={String(value)} />)}
      <div className="grid gap-3 sm:grid-cols-[130px_1fr_auto] sm:items-end">
        <label className="text-xs font-semibold text-muted-strong">Định dạng<select name="format" className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV</option><option value="pdf">PDF</option></select></label>
        <label className="text-xs font-semibold text-muted-strong">Lý do xuất<input name="reason" minLength={3} maxLength={240} required placeholder="Ví dụ: Báo cáo họp kinh doanh tháng" className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm" /></label>
        <button type="submit" className={buttonVariants({ size: "md" })}><Download className="size-4" aria-hidden="true" /> Xuất báo cáo</button>
      </div>
    </form>
  );
}

export function ReportCenter({ data, view }: { data: ReportCenterData; view: View }) {
  if (!data.enabled) {
    return (
      <div className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary-soft to-surface p-6 sm:p-8">
        <span className="grid size-12 place-items-center rounded-2xl bg-surface text-primary shadow-sm"><ChartNoAxesCombined className="size-6" /></span>
        <h2 className="mt-4 text-xl font-bold">Báo cáo nâng cao chưa có trong gói hiện tại</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Nâng cấp để phân tích pipeline, khách hàng, sản phẩm, công nợ và hiệu suất chỉ tiêu trên dữ liệu CRM thực tế.</p>
        <Link href="/app/quan-tri/goi-dich-vu" className={cn(buttonVariants(), "mt-5")}>Xem gói dịch vụ</Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <nav className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1" aria-label="Khu vực báo cáo">
        <Link href="/app/bao-cao" className={buttonVariants({ variant: view === "overview" ? "secondary" : "ghost", size: "sm" })}><ChartNoAxesCombined className="size-4" /> Trung tâm báo cáo</Link>
        <Link href="/app/bao-cao?view=targets" className={buttonVariants({ variant: view === "targets" ? "secondary" : "ghost", size: "sm" })}><Target className="size-4" /> Chỉ tiêu bán hàng</Link>
      </nav>

      {view === "targets" ? (
        <TargetManagement data={data} />
      ) : (
        <>
          <ReportFilters data={data} />

          <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
            <Card className="p-4">
              <div className="flex items-center gap-2"><Bookmark className="size-4 text-primary" /><h2 className="font-semibold">Bộ lọc đã lưu</h2></div>
              {data.savedViews.length === 0 ? <p className="mt-3 text-sm text-muted">Chưa có bộ lọc cá nhân hoặc được chia sẻ.</p> : <div className="mt-3 flex flex-wrap gap-2">{data.savedViews.map((saved) => <span key={saved.id} className="inline-flex items-center rounded-xl border border-border bg-app pl-3"><Link href={viewHref(saved.configuration)} className="py-2 text-xs font-semibold hover:text-primary">{saved.name}{saved.isShared ? <Share2 className="ml-1.5 inline size-3.5" /> : null}</Link><SavedViewArchiveButton view={saved} /></span>)}</div>}
            </Card>
            <Card className="p-4"><SaveReportViewForm filters={data.filters} canShare={data.canShare} /></Card>
          </div>

          {data.canExport ? (
            <Card className="p-4"><ExportForm data={data} /></Card>
          ) : null}

          {!data.hasData ? (
            <div className="rounded-2xl border border-dashed border-primary/25 bg-primary-soft/40 p-5 text-center"><ChartNoAxesCombined className="mx-auto size-7 text-primary" /><h2 className="mt-2 font-semibold">Chưa có dữ liệu trong kỳ</h2><p className="mt-1 text-sm text-muted">Thử mở rộng khoảng thời gian hoặc bỏ bớt điều kiện lọc.</p></div>
          ) : null}

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-6" aria-label="Chỉ số báo cáo">
            {KPI.map(({ key, label, format, icon: Icon, tone }) => <Card key={key} className="min-w-0 p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="min-h-9 text-xs font-medium leading-5 text-muted-strong">{label}</p><p className="mt-2 truncate text-xl font-bold tracking-[-0.03em]" title={metric(data.summary[key], format, data.currencyCode)}>{metric(data.summary[key], format, data.currencyCode)}</p></div><span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", tone)}><Icon className="size-[18px]" /></span></div></Card>)}
          </section>

          <ReportChartsLazy salesRows={data.salesRows} dimensionRows={data.dimensionRows} pipeline={data.pipeline} currencyCode={data.currencyCode} />

          <section className="grid gap-4 xl:grid-cols-2">
            <Card className="overflow-hidden xl:col-span-2"><div className="border-b border-border px-4 py-3"><h2 className="font-semibold">Bảng phân tích chi tiết</h2><p className="mt-1 text-xs text-muted">Doanh số và số đơn theo chiều đang chọn.</p></div><div className="overflow-x-auto"><table className="min-w-[640px] w-full text-sm"><thead className="bg-app text-left text-xs uppercase tracking-wide text-muted-strong"><tr><th className="px-4 py-3">Nhóm</th><th className="px-4 py-3 text-right">Đơn hàng</th><th className="px-4 py-3 text-right">Doanh số</th><th className="px-4 py-3 text-right">Tỷ trọng</th></tr></thead><tbody className="divide-y divide-border">{data.dimensionRows.length ? data.dimensionRows.map((row) => <tr key={row.key}><td className="px-4 py-3 font-medium">{row.label}</td><td className="px-4 py-3 text-right">{row.orders.toLocaleString("vi-VN")}</td><td className="px-4 py-3 text-right">{metric(row.amount, "money", data.currencyCode)}</td><td className="px-4 py-3 text-right">{data.summary.orderValue ? `${(row.amount * 100 / data.summary.orderValue).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%` : "0%"}</td></tr>) : <tr><td colSpan={4} className="px-4 py-10 text-center text-muted">Không có dữ liệu.</td></tr>}</tbody></table></div></Card>

            <Card className="overflow-hidden"><div className="border-b border-border px-4 py-3"><h2 className="font-semibold">Lý do thất bại</h2><p className="mt-1 text-xs text-muted">Cơ hội đóng thua trong kỳ.</p></div>{data.lostReasons.length ? <ul className="divide-y divide-border">{data.lostReasons.map((item) => <li key={item.label} className="flex items-center justify-between gap-3 px-4 py-3"><div><p className="text-sm font-medium">{item.label}</p><p className="text-xs text-muted">{item.count.toLocaleString("vi-VN")} cơ hội</p></div><span className="text-sm font-semibold">{metric(item.amount, "money", data.currencyCode)}</span></li>)}</ul> : <p className="px-4 py-10 text-center text-sm text-muted">Không có cơ hội thất bại.</p>}</Card>

            <Card className="overflow-hidden"><div className="border-b border-border px-4 py-3"><h2 className="font-semibold">Hiệu suất hoạt động</h2><p className="mt-1 text-xs text-muted">Hoàn tất, đang mở và quá hạn theo nhân viên.</p></div>{data.activities.length ? <div className="overflow-x-auto"><table className="min-w-[520px] w-full text-sm"><thead className="bg-app text-xs text-muted-strong"><tr><th className="px-4 py-3 text-left">Nhân viên</th><th className="px-4 py-3 text-right">Hoàn tất</th><th className="px-4 py-3 text-right">Đang mở</th><th className="px-4 py-3 text-right">Quá hạn</th></tr></thead><tbody className="divide-y divide-border">{data.activities.map((item) => <tr key={item.label}><td className="px-4 py-3 font-medium">{item.label}</td><td className="px-4 py-3 text-right">{item.completed}</td><td className="px-4 py-3 text-right">{item.open}</td><td className="px-4 py-3 text-right text-danger-strong">{item.overdue}</td></tr>)}</tbody></table></div> : <p className="px-4 py-10 text-center text-sm text-muted">Không có hoạt động trong kỳ.</p>}</Card>

            <Card className="overflow-hidden xl:col-span-2"><div className="border-b border-border px-4 py-3"><h2 className="font-semibold">Tuổi nợ phải thu</h2><p className="mt-1 text-xs text-muted">Số dư hiện hành phân theo ngày quá hạn tại cuối kỳ.</p></div>{data.receivables.length ? <div className="grid divide-y divide-border sm:grid-cols-5 sm:divide-x sm:divide-y-0">{data.receivables.map((item) => <div key={item.key} className="p-4"><p className="text-xs text-muted">{AGING_LABELS[item.key] ?? item.key}</p><p className="mt-2 text-lg font-bold">{metric(item.amount, "money", data.currencyCode)}</p><p className="mt-1 text-xs text-muted">{item.count} khoản</p></div>)}</div> : <p className="px-4 py-10 text-center text-sm text-muted">Không có công nợ mở.</p>}</Card>
          </section>

          <TargetManagement data={data} />
        </>
      )}
    </div>
  );
}
