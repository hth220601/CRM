import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RotateCcw,
} from "lucide-react";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import {
  allowCustomerImportDuplicateAction,
  commitCustomerImportAction,
  dryRunCustomerImportAction,
  rollbackCustomerImportAction,
  saveCustomerImportMappingAction,
} from "@/src/server/actions/customers";
import type { CustomerImportRecord } from "@/src/server/services/customer-import";

const targetFields = [
  ["", "Bỏ qua cột"],
  ["customerCode", "Mã khách hàng"],
  ["customerName", "Tên khách hàng *"],
  ["shortName", "Tên viết tắt"],
  ["customerType", "Loại khách hàng"],
  ["taxCode", "Mã số thuế"],
  ["email", "Email"],
  ["phone", "Điện thoại"],
  ["website", "Website"],
  ["industry", "Ngành nghề"],
  ["source", "Nguồn"],
  ["status", "Trạng thái"],
  ["estimatedRevenue", "Doanh thu dự kiến"],
  ["employeeCount", "Số nhân viên"],
  ["billingAddress", "Địa chỉ hóa đơn"],
  ["shippingAddress", "Địa chỉ giao hàng"],
  ["country", "Quốc gia / mã quốc gia"],
  ["province", "Tỉnh / thành phố"],
  ["district", "Quận / huyện"],
  ["ward", "Phường / xã"],
  ["postalCode", "Mã bưu chính"],
  ["tags", "Thẻ"],
  ["notes", "Ghi chú"],
  ["ownerMembershipId", "Mã người phụ trách"],
] as const;

const selectClassName =
  "min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm outline-none focus:border-primary/55";

const statusLabels: Record<string, string> = {
  uploaded: "Đã tải lên",
  mapped: "Đã ánh xạ",
  validated: "Đã kiểm tra",
  dry_run_complete: "Dry-run hoàn tất",
  committing: "Đang commit",
  completed: "Hoàn tất",
  failed: "Có lỗi khi commit",
  rolled_back: "Đã rollback",
  rollback_blocked: "Không thể rollback",
};

function statusTone(status: string) {
  if (["completed", "dry_run_complete"].includes(status)) return "success";
  if (["failed", "rollback_blocked"].includes(status)) return "danger";
  if (status === "rolled_back") return "warning";
  return "primary";
}

export function CustomerImportWorkflow({
  record,
  notice,
  canRollbackPermission,
}: {
  record: CustomerImportRecord;
  notice?: string;
  canRollbackPermission: boolean;
}) {
  const existingMappings = new Map(
    record.mappings.map((mapping) => [
      mapping.sourceColumn,
      mapping.targetField,
    ]),
  );
  const canMap = ["uploaded", "mapped", "validated", "dry_run_complete"].includes(
    record.status,
  );
  const canDryRun = canMap && record.mappings.length > 0;
  const canCommit =
    record.status === "dry_run_complete" && record.validRows > 0;
  const canRollback =
    canRollbackPermission &&
    ["completed", "failed"].includes(record.status) &&
    record.committedRows > 0;
  const previewRows = record.rows.slice(0, 100);

  return (
    <div className="space-y-6">
      {notice ? <Alert tone="info">{notice}</Alert> : null}
      <Card>
        <CardContent className="grid gap-4 pt-5 sm:grid-cols-2 lg:grid-cols-6 sm:pt-6">
          <div className="lg:col-span-2">
            <p className="text-xs font-semibold uppercase text-muted">Tệp</p>
            <p className="mt-1 break-all font-semibold">{record.fileName}</p>
            <p className="mt-1 text-xs text-muted">
              Worksheet: {record.sheetName || "—"}
            </p>
          </div>
          {[
            ["Tổng dòng", record.totalRows],
            ["Hợp lệ", record.validRows],
            ["Không hợp lệ", record.invalidRows],
            ["Có thể trùng", record.duplicateRows],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <p className="text-xs font-semibold uppercase text-muted">
                {label}
              </p>
              <p className="mt-1 text-2xl font-bold">{value}</p>
            </div>
          ))}
          <div className="lg:col-span-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Badge
              tone={
                statusTone(record.status) as
                  | "primary"
                  | "success"
                  | "danger"
                  | "warning"
              }
            >
              {statusLabels[record.status] ?? record.status}
            </Badge>
            <div className="flex flex-wrap gap-2">
              {record.invalidRows + record.duplicateRows > 0 ? (
                <Link
                  href={`/api/customers/import/${record.id}/errors`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Download className="size-4" />
                  Tải file lỗi
                </Link>
              ) : null}
              {canDryRun ? (
                <form action={dryRunCustomerImportAction.bind(null, record.id)}>
                  <button
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                  >
                    Chạy dry-run
                  </button>
                </form>
              ) : null}
              {canCommit ? (
                <form action={commitCustomerImportAction.bind(null, record.id)}>
                  <button className={buttonVariants({ size: "sm" })}>
                    <CheckCircle2 className="size-4" />
                    Commit {record.validRows} dòng
                  </button>
                </form>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {canRollback ? (
        <Alert tone="info" title="Có thể hoàn tác import">
          <form
            action={rollbackCustomerImportAction.bind(null, record.id)}
            className="mt-2 flex flex-wrap gap-2"
          >
            <input
              name="reason"
              required
              minLength={3}
              maxLength={500}
              placeholder="Lý do rollback"
              className="min-h-10 flex-1 rounded-xl border bg-surface px-3 text-foreground outline-none"
            />
            <button
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <RotateCcw className="size-4" />
              Rollback
            </button>
          </form>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Ánh xạ cột</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            action={saveCustomerImportMappingAction.bind(null, record.id)}
            className="space-y-4"
          >
            <input
              type="hidden"
              name="mappingCount"
              value={record.sourceColumns.length}
            />
            <div className="grid gap-3 md:grid-cols-2">
              {record.sourceColumns.map((sourceColumn, index) => (
                <div
                  key={sourceColumn}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 rounded-xl border p-3"
                >
                  <input
                    type="hidden"
                    name={`source_${index}`}
                    value={sourceColumn}
                  />
                  <span className="truncate text-sm font-semibold">
                    {sourceColumn}
                  </span>
                  <select
                    name={`target_${index}`}
                    defaultValue={existingMappings.get(sourceColumn) ?? ""}
                    disabled={!canMap}
                    className={selectClassName}
                  >
                    {targetFields.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            {canMap ? (
              <div className="text-right">
                <button
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Lưu ánh xạ
                </button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Xem trước theo dòng</CardTitle>
        </CardHeader>
        <CardContent className="px-0 sm:px-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-ink/[0.025] text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-3">Dòng</th>
                  <th className="px-4 py-3">Tên khách hàng</th>
                  <th className="px-4 py-3">MST</th>
                  <th className="px-4 py-3">Email / điện thoại</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {previewRows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-4 font-mono text-xs">
                      {row.rowNumber}
                    </td>
                    <td className="px-4 py-4 font-medium">
                      {String(
                        row.normalizedData?.name ??
                          Object.values(row.rawData)[0] ??
                          "—",
                      )}
                    </td>
                    <td className="px-4 py-4">
                      {String(row.normalizedData?.tax_id ?? "—")}
                    </td>
                    <td className="px-4 py-4">
                      <p>{String(row.normalizedData?.email ?? "—")}</p>
                      <p className="mt-1 text-xs text-muted">
                        {String(row.normalizedData?.phone ?? "—")}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <Badge
                        tone={
                          row.status === "valid" || row.status === "imported"
                            ? "success"
                            : row.status === "duplicate"
                              ? "warning"
                              : row.status === "invalid"
                                ? "danger"
                                : "neutral"
                        }
                      >
                        {row.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-4">
                      {row.errors.map((issue) => (
                        <p
                          key={`${issue.code}-${issue.column ?? ""}`}
                          className="flex items-start gap-1 text-xs text-danger"
                        >
                          <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                          {issue.message}
                        </p>
                      ))}
                      {row.warnings.map((issue) => (
                        <p
                          key={`${issue.code}-${issue.column ?? ""}`}
                          className="text-xs text-warning-strong"
                        >
                          {issue.message}
                        </p>
                      ))}
                      {row.status === "duplicate" && row.matchedEntityId ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <Link
                            href={`/app/khach-hang/${row.matchedEntityId}`}
                            className="text-xs font-semibold text-primary hover:underline"
                          >
                            Xem hồ sơ trùng
                          </Link>
                          <form
                            action={allowCustomerImportDuplicateAction.bind(
                              null,
                              record.id,
                              row.id,
                            )}
                          >
                            <button
                              className={buttonVariants({
                                variant: "ghost",
                                size: "sm",
                              })}
                            >
                              Vẫn tạo mới
                            </button>
                          </form>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {record.rows.length > previewRows.length ? (
            <p className="border-t px-4 py-3 text-xs text-muted">
              Đang hiển thị 100/{record.rows.length} dòng. File lỗi chứa đầy đủ
              các dòng cần xử lý.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
