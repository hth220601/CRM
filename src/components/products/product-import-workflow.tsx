import Link from "next/link";
import { AlertTriangle, CheckCircle2, Download, RotateCcw } from "lucide-react";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/src/components/ui/card";
import {
  commitProductImportAction,
  dryRunProductImportAction,
  rollbackProductImportAction,
  saveProductImportMappingAction,
  selectProductImportSheetAction,
} from "@/src/server/actions/product-import";
import type { ProductImportRecord } from "@/src/server/services/product-import";
import { ProductImportProgress } from "./product-import-progress";

const fields = [
  ["", "Bỏ qua cột"], ["sku", "SKU *"], ["name", "Tên sản phẩm *"],
  ["tradeName", "Tên thương mại"], ["englishName", "Tên tiếng Anh"],
  ["brandName", "Hãng"], ["categoryName", "Nhóm sản phẩm"], ["productType", "Loại sản phẩm"],
  ["description", "Mô tả"], ["packaging", "Quy cách đóng gói"], ["unitName", "Đơn vị tính"],
  ["barcode", "Barcode"], ["model", "Model"], ["partNumber", "Part number"], ["origin", "Xuất xứ"],
  ["storageConditions", "Điều kiện bảo quản"], ["shelfLifeDays", "Hạn sử dụng (ngày)"],
  ["leadTimeDays", "Lead time (ngày)"], ["costPrice", "Giá vốn"], ["salePrice", "Giá bán"],
  ["currencyCode", "Tiền tệ"], ["vatRate", "Thuế suất"], ["businessStatus", "Trạng thái"],
  ["specifications", "Thông số kỹ thuật"], ["salesNotes", "Ghi chú bán hàng"], ["tags", "Tags"],
] as const;
const selectClass = "min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm outline-none focus:border-primary/55";
const labels: Record<string, string> = {
  uploaded: "Đã tải lên", mapped: "Đã ánh xạ", dry_run_complete: "Dry-run hoàn tất",
  committing: "Đang xử lý", completed: "Hoàn tất", failed: "Hoàn tất có lỗi",
  rolled_back: "Đã rollback", rollback_blocked: "Rollback bị chặn",
};

export function ProductImportWorkflow({
  record,
  notice,
  canUpdate,
  canRollback,
}: {
  record: ProductImportRecord;
  notice?: string;
  canUpdate: boolean;
  canRollback: boolean;
}) {
  const mapped = new Map(record.mappings.map((item) => [item.sourceColumn, item.targetField]));
  const canConfigure = ["uploaded", "mapped", "dry_run_complete"].includes(record.status);
  const canCommit = record.status === "dry_run_complete" && (record.validRows + record.duplicateRows) > 0;
  const summary = record.dryRunSummary;
  const preview = record.rows.slice(0, 100);
  return (
    <div className="space-y-6">
      <ProductImportProgress active={record.status === "committing"} />
      {notice ? <Alert tone="info">{notice}</Alert> : null}
      <Card>
        <CardContent className="grid gap-4 pt-5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <p className="text-xs font-semibold uppercase text-muted">Tệp / worksheet</p>
            <p className="mt-1 break-all font-semibold">{record.fileName}</p>
            <p className="mt-1 text-xs text-muted">{record.sheetName ?? "—"} · Batch {record.id.slice(0, 8)}</p>
          </div>
          {[
            ["Tổng", record.totalRows], ["Hợp lệ", record.validRows], ["Lỗi", record.invalidRows],
            ["Cảnh báo", record.warningRows],
          ].map(([label, value]) => (
            <div key={String(label)}><p className="text-xs font-semibold uppercase text-muted">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></div>
          ))}
          <div className="lg:col-span-6">
            <div className="mb-2 flex justify-between text-xs text-muted">
              <Badge tone={record.status === "completed" ? "success" : record.status.includes("failed") || record.status.includes("blocked") ? "danger" : "primary"}>
                {labels[record.status] ?? record.status}
              </Badge>
              <span>{record.progress}% · {record.processedRows}/{record.totalRows} dòng</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-app"><div className="h-full bg-primary transition-all" style={{ width: `${record.progress}%` }} /></div>
          </div>
        </CardContent>
      </Card>

      {record.availableSheets.length > 1 && canConfigure ? (
        <Card><CardHeader><CardTitle>1. Chọn worksheet</CardTitle></CardHeader><CardContent>
          <form action={selectProductImportSheetAction.bind(null, record.id)} className="flex flex-wrap gap-3">
            <select name="sheetName" defaultValue={record.sheetName ?? ""} className={`${selectClass} max-w-md`}>
              {record.availableSheets.map((sheet) => <option key={sheet.name} value={sheet.name}>{sheet.name} · {sheet.rowCount} dòng</option>)}
            </select>
            <button className={buttonVariants({ variant: "outline" })}>Xem sheet này</button>
          </form>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-[700px] text-xs"><tbody>{preview.slice(0, 10).map((row) => <tr key={row.id} className="border-t"><td className="p-2 font-mono">{row.rowNumber}</td>{Object.values(row.rawData).slice(0, 8).map((value, index) => <td key={index} className="max-w-40 truncate p-2">{String(value ?? "")}</td>)}</tr>)}</tbody></table>
          </div>
        </CardContent></Card>
      ) : null}

      <Card><CardHeader><CardTitle>2. Ánh xạ cột</CardTitle></CardHeader><CardContent>
        <form action={saveProductImportMappingAction.bind(null, record.id)} className="space-y-4">
          <input type="hidden" name="mappingCount" value={record.sourceColumns.length} />
          <div className="grid gap-3 md:grid-cols-2">
            {record.sourceColumns.map((source, index) => (
              <div key={source} className="grid grid-cols-2 items-center gap-3 rounded-xl border p-3">
                <input type="hidden" name={`source_${index}`} value={source} />
                <span className="truncate text-sm font-semibold">{source}</span>
                <select name={`target_${index}`} defaultValue={mapped.get(source) ?? ""} disabled={!canConfigure} className={selectClass}>
                  {fields.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
            ))}
          </div>
          {canConfigure ? <div className="text-right"><button className={buttonVariants({ variant: "outline", size: "sm" })}>Lưu ánh xạ</button></div> : null}
        </form>
      </CardContent></Card>

      <Card><CardHeader><CardTitle>3. Thiết lập và chạy dry-run</CardTitle></CardHeader><CardContent>
        <form action={dryRunProductImportAction.bind(null, record.id)} className="grid gap-4 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-semibold">Chiến lược
            <select name="strategy" defaultValue={record.strategy} className={selectClass}>
              <option value="create_only">Chỉ tạo sản phẩm mới</option>
              <option value="skip_existing">Bỏ qua SKU đã tồn tại</option>
              {canUpdate ? <><option value="update_existing">Cập nhật theo SKU</option><option value="update_empty">Chỉ điền trường đang trống</option></> : null}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Định dạng số
            <select name="locale" defaultValue={String(summary.locale ?? "vi-VN")} className={selectClass}>
              <option value="vi-VN">Việt Nam (1.500.000,50)</option><option value="en-US">Quốc tế (1,500,000.50)</option>
            </select>
          </label>
          <div className="flex items-end"><button className={buttonVariants({ variant: "outline" })}>Kiểm tra và xem trước</button></div>
        </form>
      </CardContent></Card>

      {record.status === "dry_run_complete" ? (
        <Card><CardHeader><CardTitle>4. Xác nhận import</CardTitle></CardHeader><CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[["Mới", summary.newRows], ["Cập nhật", summary.updateRows], ["Bỏ qua", summary.skippedRows], ["Lỗi", record.invalidRows], ["Cảnh báo", record.warningRows], ["SKU trùng", record.duplicateRows]].map(([label, value]) => <div key={String(label)} className="rounded-xl bg-app p-3"><p className="text-xs text-muted">{String(label)}</p><p className="text-xl font-bold">{String(value ?? 0)}</p></div>)}
          </div>
          <form action={commitProductImportAction.bind(null, record.id)} className="flex flex-wrap items-center justify-end gap-3">
            <label className="mr-auto flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required /> Tôi xác nhận chiến lược <strong>{record.strategy}</strong></label>
            {record.invalidRows || record.duplicateRows ? <Link href={`/api/products/import/${record.id}/errors`} className={buttonVariants({ variant: "outline" })}><Download className="size-4" />Tải file lỗi</Link> : null}
            <button disabled={!canCommit} className={buttonVariants()}><CheckCircle2 className="size-4" />Bắt đầu import</button>
          </form>
        </CardContent></Card>
      ) : null}

      {["completed", "failed", "rollback_blocked"].includes(record.status) ? (
        <Card><CardHeader><CardTitle>Kết quả</CardTitle></CardHeader><CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[["Đã tạo", record.createdCount], ["Đã cập nhật", record.updatedCount], ["Bỏ qua", record.skippedCount], ["Thất bại", record.failedCount]].map(([label, value]) => <div key={String(label)} className="rounded-xl bg-app p-4"><p className="text-xs text-muted">{label}</p><p className="text-2xl font-bold">{value}</p></div>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/app/hang-hoa" className={buttonVariants()}>Xem sản phẩm</Link>
            {record.failedCount ? <Link href={`/api/products/import/${record.id}/errors`} className={buttonVariants({ variant: "outline" })}><Download className="size-4" />Tải file lỗi</Link> : null}
          </div>
          {canRollback && record.committedRows > 0 ? <Alert tone="info" title="Rollback có kiểm tra thay đổi mới hơn">
            <form action={rollbackProductImportAction.bind(null, record.id)} className="mt-2 flex flex-wrap gap-2">
              <input name="reason" required minLength={3} maxLength={500} placeholder="Lý do rollback" className="min-h-10 flex-1 rounded-xl border bg-surface px-3" />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirmRollback" value="yes" required />Xác nhận</label>
              <button className={buttonVariants({ variant: "outline" })}><RotateCcw className="size-4" />Rollback</button>
            </form>
          </Alert> : null}
        </CardContent></Card>
      ) : null}

      <Card><CardHeader><CardTitle>Xem trước theo dòng</CardTitle></CardHeader><CardContent className="px-0">
        <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-app text-xs uppercase text-muted"><tr><th className="px-4 py-3">Dòng</th><th className="px-4 py-3">SKU</th><th className="px-4 py-3">Tên sản phẩm</th><th className="px-4 py-3">Giá bán</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Chi tiết</th></tr></thead>
          <tbody className="divide-y">{preview.map((row) => <tr key={row.id}><td className="px-4 py-3 font-mono text-xs">{row.rowNumber}</td><td className="px-4 py-3 font-mono">{String(row.normalizedData?.sku ?? "—")}</td><td className="px-4 py-3 font-medium">{String(row.normalizedData?.name ?? Object.values(row.rawData)[0] ?? "—")}</td><td className="px-4 py-3">{String(row.normalizedData?.sale_price ?? "—")}</td><td className="px-4 py-3"><Badge tone={row.status === "valid" || row.status === "imported" ? "success" : row.status === "invalid" ? "danger" : "warning"}>{row.status}</Badge></td><td className="px-4 py-3">{[...row.errors, ...row.warnings].map((item, index) => <p key={`${item.code}-${index}`} className={item.severity === "error" ? "flex gap-1 text-xs text-danger" : "text-xs text-warning-strong"}>{item.severity === "error" ? <AlertTriangle className="size-3 shrink-0" /> : null}{item.message}</p>)}</td></tr>)}</tbody>
        </table></div>
      </CardContent></Card>
    </div>
  );
}
