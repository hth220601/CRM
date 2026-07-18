"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookmarkPlus, Pencil, Save, Share2, Trash2 } from "lucide-react";
import { Button } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  archiveReportViewAction,
  archiveSalesTargetAction,
  saveReportViewAction,
  saveSalesTargetAction,
} from "@/src/server/actions/reports";
import type {
  ReportCenterData,
  ResolvedReportFilters,
  SavedReportView,
  TargetPerformanceRow,
} from "@/src/server/queries/reports";

const INITIAL_STATE = { ok: false as const, error: "" };

function Feedback({ message, success }: { message: string; success: boolean }) {
  if (!message) return null;
  return (
    <p className={`text-xs font-medium ${success ? "text-success-strong" : "text-danger-strong"}`} role="status">
      {message}
    </p>
  );
}

export function SaveReportViewForm({
  filters,
  canShare,
}: {
  filters: ResolvedReportFilters;
  canShare: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState(INITIAL_STATE as { ok: boolean; error?: string; message?: string });

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        startTransition(async () => {
          const response = await saveReportViewAction(INITIAL_STATE, data);
          setResult(response);
          if (response.ok) {
            form.reset();
            router.refresh();
          }
        });
      }}
    >
      {Object.entries(filters).map(([key, value]) =>
        value === undefined ? null : <input key={key} type="hidden" name={key} value={String(value)} />,
      )}
      <div>
        <Label htmlFor="report-view-name">Tên bộ lọc</Label>
        <Input id="report-view-name" name="name" minLength={2} maxLength={120} required placeholder="Ví dụ: Doanh số miền Nam quý này" className="mt-1.5" />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" name="isDefault" className="size-4 rounded border-border accent-primary" />
          Mặc định của tôi
        </label>
        {canShare ? (
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" name="isShared" className="size-4 rounded border-border accent-primary" />
            <Share2 className="size-4" aria-hidden="true" /> Chia sẻ workspace
          </label>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-3">
        <Feedback message={result.ok ? result.message ?? "Đã lưu." : result.error ?? ""} success={result.ok} />
        <Button type="submit" size="sm" disabled={pending}>
          <BookmarkPlus className="size-4" aria-hidden="true" />
          {pending ? "Đang lưu…" : "Lưu bộ lọc"}
        </Button>
      </div>
    </form>
  );
}

export function SavedViewArchiveButton({ view }: { view: SavedReportView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (!view.isOwner) return null;
  return (
    <button
      type="button"
      className="grid size-8 place-items-center rounded-lg text-muted outline-none hover:bg-danger/10 hover:text-danger-strong focus-visible:ring-3 focus-visible:ring-primary/20"
      aria-label={`Xóa bộ lọc ${view.name}`}
      disabled={pending}
      onClick={() => {
        if (!window.confirm(`Xóa bộ lọc “${view.name}”?`)) return;
        const data = new FormData();
        data.set("id", view.id);
        startTransition(async () => {
          const response = await archiveReportViewAction(INITIAL_STATE, data);
          if (!response.ok) window.alert(response.error);
          router.refresh();
        });
      }}
    >
      <Trash2 className="size-4" aria-hidden="true" />
    </button>
  );
}

function periodKey(target?: TargetPerformanceRow) {
  if (!target) return new Date().toISOString().slice(0, 7);
  const year = target.periodStart.slice(0, 4);
  if (target.periodType === "year") return year;
  if (target.periodType === "month") return target.periodStart.slice(0, 7);
  const month = Number(target.periodStart.slice(5, 7));
  return `${year}-Q${Math.floor((month - 1) / 3) + 1}`;
}

const TARGET_TYPE_LABELS: Record<TargetPerformanceRow["targetType"], string> = {
  employee: "Nhân viên",
  team: "Đội nhóm",
  product: "Sản phẩm",
  brand: "Hãng",
  category: "Danh mục",
};

export function TargetManagement({
  data,
}: {
  data: Pick<ReportCenterData, "targets" | "options" | "currencyCode" | "canManageTargets">;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<TargetPerformanceRow>();
  const [targetType, setTargetType] = useState<TargetPerformanceRow["targetType"]>("employee");
  const [result, setResult] = useState(INITIAL_STATE as { ok: boolean; error?: string; message?: string });
  const choices = useMemo(() => {
    if (targetType === "employee") return data.options.owners;
    if (targetType === "team") return data.options.teams;
    if (targetType === "product") return data.options.products;
    if (targetType === "brand") return data.options.brands;
    return data.options.categories;
  }, [data.options, targetType]);

  const currency = (value: number, code = data.currencyCode) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: code, maximumFractionDigits: 0 }).format(value);

  return (
    <div className="space-y-4">
      {data.canManageTargets ? (
        <form
          key={editing?.id ?? "new"}
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const formData = new FormData(form);
            startTransition(async () => {
              const response = await saveSalesTargetAction(INITIAL_STATE, formData);
              setResult(response);
              if (response.ok) {
                setEditing(undefined);
                form.reset();
                router.refresh();
              }
            });
          }}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold">{editing ? "Cập nhật chỉ tiêu" : "Tạo chỉ tiêu bán hàng"}</h2>
              <p className="mt-1 text-xs text-muted">Theo nhân viên, đội, sản phẩm, hãng hoặc danh mục.</p>
            </div>
            {editing ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => { setEditing(undefined); setTargetType("employee"); }}>
                Hủy chỉnh sửa
              </Button>
            ) : null}
          </div>
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <div>
              <Label htmlFor="target-type">Loại đối tượng</Label>
              <select id="target-type" name="targetType" value={editing?.targetType ?? targetType} onChange={(event) => { setEditing(undefined); setTargetType(event.target.value as TargetPerformanceRow["targetType"]); }} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm">
                {Object.entries(TARGET_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="target-id">Đối tượng</Label>
              <select id="target-id" name="targetId" defaultValue={editing?.targetId ?? ""} required className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm">
                <option value="">Chọn đối tượng</option>
                {choices.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="period-type">Chu kỳ</Label>
              <select id="period-type" name="periodType" defaultValue={editing?.periodType ?? "month"} className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm">
                <option value="month">Tháng</option><option value="quarter">Quý</option><option value="year">Năm</option>
              </select>
            </div>
            <div>
              <Label htmlFor="period-key">Kỳ</Label>
              <Input id="period-key" name="periodKey" defaultValue={periodKey(editing)} required pattern="\d{4}(?:-(?:0[1-9]|1[0-2]|Q[1-4]))?" className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="target-amount">Giá trị</Label>
              <Input id="target-amount" name="targetAmount" type="number" min="0" step="1" defaultValue={editing?.targetAmount ?? ""} required className="mt-1.5" />
            </div>
          </div>
          <input type="hidden" name="currencyCode" value={data.currencyCode} />
          <div className="mt-4 flex items-center justify-between gap-3">
            <Feedback message={result.ok ? result.message ?? "Đã lưu." : result.error ?? ""} success={result.ok} />
            <Button type="submit" disabled={pending || choices.length === 0}>
              <Save className="size-4" aria-hidden="true" /> {pending ? "Đang lưu…" : "Lưu chỉ tiêu"}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div className="border-b border-border px-4 py-3">
          <h2 className="font-semibold">Chỉ tiêu và mức hoàn thành</h2>
          <p className="mt-1 text-xs text-muted">Dự báo bằng thực đạt cộng pipeline có trọng số trong kỳ.</p>
        </div>
        {data.targets.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-muted">Chưa có chỉ tiêu trong khoảng thời gian đang xem.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[960px] w-full text-sm">
              <thead className="bg-app text-left text-xs font-semibold uppercase tracking-wide text-muted-strong">
                <tr><th className="px-4 py-3">Đối tượng</th><th className="px-4 py-3">Kỳ</th><th className="px-4 py-3 text-right">Chỉ tiêu</th><th className="px-4 py-3 text-right">Thực đạt</th><th className="px-4 py-3 text-right">Dự báo</th><th className="px-4 py-3">Hoàn thành</th><th className="px-4 py-3 text-right">Còn lại</th>{data.canManageTargets ? <th className="px-4 py-3 text-right">Thao tác</th> : null}</tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.targets.map((target) => (
                  <tr key={target.id} className="hover:bg-app/60">
                    <td className="px-4 py-3"><p className="font-semibold">{target.targetName}</p><p className="text-xs text-muted">{TARGET_TYPE_LABELS[target.targetType]}</p></td>
                    <td className="px-4 py-3 whitespace-nowrap">{target.periodStart} – {target.periodEnd}</td>
                    <td className="px-4 py-3 text-right font-medium">{currency(target.targetAmount, target.currencyCode)}</td>
                    <td className="px-4 py-3 text-right">{currency(target.actualAmount, target.currencyCode)}</td>
                    <td className="px-4 py-3 text-right">{currency(target.forecastAmount, target.currencyCode)}</td>
                    <td className="px-4 py-3"><div className="flex items-center gap-2"><div className="h-2 w-24 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, target.achievementPercentage))}%` }} /></div><span className="text-xs font-semibold">{target.achievementPercentage.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%</span></div></td>
                    <td className="px-4 py-3 text-right">{currency(target.remainingAmount, target.currencyCode)}</td>
                    {data.canManageTargets ? (
                      <td className="px-4 py-3"><div className="flex justify-end gap-1"><button type="button" className="grid size-8 place-items-center rounded-lg hover:bg-primary-soft hover:text-primary" aria-label={`Sửa chỉ tiêu ${target.targetName}`} onClick={() => { setEditing(target); setTargetType(target.targetType); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Pencil className="size-4" /></button><button type="button" className="grid size-8 place-items-center rounded-lg hover:bg-danger/10 hover:text-danger-strong" aria-label={`Lưu trữ chỉ tiêu ${target.targetName}`} disabled={pending} onClick={() => { if (!window.confirm(`Lưu trữ chỉ tiêu của “${target.targetName}”?`)) return; const formData = new FormData(); formData.set("id", target.id); startTransition(async () => { const response = await archiveSalesTargetAction(INITIAL_STATE, formData); setResult(response); router.refresh(); }); }}><Trash2 className="size-4" /></button></div></td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
