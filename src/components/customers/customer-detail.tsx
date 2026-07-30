import Link from "next/link";
import {
  Archive,
  Building2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ScanSearch,
} from "lucide-react";
import { StatusBadge } from "@/src/components/entity/status-badge";
import { CustomFieldValueForm } from "@/src/components/entity/custom-field-value-form";
import { CustomerCollaborationForms } from "@/src/components/customers/customer-collaboration-forms";
import { CustomerQuickActions } from "@/src/components/customers/customer-quick-actions";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import {
  dismissCustomerDuplicateAction,
  mergeCustomersAction,
  saveCustomerDuplicateSuggestionsAction,
  softDeleteCustomerAction,
} from "@/src/server/actions/customers";
import type {
  CustomerDetail as CustomerDetailData,
  CustomerDuplicateSuggestion,
} from "@/src/server/queries/customers";
import type { EntityCustomField } from "@/src/server/queries/custom-fields";
import type { CustomerQuickAction } from "@/src/server/services/customers";

export type CustomerDetailTab =
  | "overview"
  | "contacts"
  | "opportunities"
  | "activities"
  | "quotations"
  | "orders"
  | "finance"
  | "files"
  | "notes"
  | "custom"
  | "duplicates";

const tabs: Array<{ key: CustomerDetailTab; label: string }> = [
  { key: "overview", label: "Tổng quan" },
  { key: "contacts", label: "Liên hệ" },
  { key: "opportunities", label: "Cơ hội" },
  { key: "activities", label: "Hoạt động" },
  { key: "quotations", label: "Báo giá" },
  { key: "orders", label: "Đơn hàng" },
  { key: "finance", label: "Tài chính" },
  { key: "files", label: "Tệp" },
  { key: "notes", label: "Ghi chú" },
  { key: "custom", label: "Trường tùy chỉnh" },
  { key: "duplicates", label: "Trùng lặp" },
];

function formatMoney(value: string, currencyCode: string) {
  const number = Number(value);
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(Number.isFinite(number) ? number : 0);
}

function formatDate(value: string | null, includeTime = false) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    ...(includeTime ? { timeStyle: "short" } : {}),
  }).format(date);
}

function DataEmpty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border px-5 py-12 text-center text-sm text-muted">
      {children}
    </div>
  );
}

function Overview({
  customer,
  currencyCode,
}: {
  customer: CustomerDetailData;
  currencyCode: string;
}) {
  return (
    <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Thông tin doanh nghiệp</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {[
            ["Tên giao dịch", customer.tradingName],
            ["Tên viết tắt", customer.shortName],
            ["Loại khách hàng", customer.customerTypeName],
            ["Nguồn", customer.sourceName],
            ["Mã số thuế", customer.taxId],
            ["Ngành", customer.industry],
            ["Quy mô", customer.companySize],
            ["Người phụ trách", customer.ownerName],
            ["Đội phụ trách", customer.teamName],
            ["Website", customer.website],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                {label}
              </p>
              <p className="mt-1.5 text-sm font-medium">{value || "—"}</p>
            </div>
          ))}
          <div className="sm:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Ghi chú nội bộ
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6">
              {customer.notesPlain || "Chưa có ghi chú."}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle>Chỉ số thương mại</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4">
            <div className="rounded-xl bg-primary/[0.06] p-4">
              <p className="text-xs font-semibold text-muted">Tổng doanh số</p>
              <p className="mt-2 text-lg font-bold">
                {formatMoney(customer.totalRevenue, currencyCode)}
              </p>
            </div>
            <div className="rounded-xl bg-danger/[0.06] p-4">
              <p className="text-xs font-semibold text-muted">Công nợ</p>
              <p className="mt-2 text-lg font-bold">
                {formatMoney(customer.totalReceivable, currencyCode)}
              </p>
            </div>
            <div className="col-span-2 rounded-xl bg-ink/[0.035] p-4">
              <p className="text-xs font-semibold text-muted">
                Doanh thu dự kiến
              </p>
              <p className="mt-2 text-lg font-bold">
                {formatMoney(customer.estimatedRevenue, currencyCode)}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Địa chỉ</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {customer.addresses.length > 0 ? (
              customer.addresses.map((address) => (
                <div key={address.id} className="rounded-xl border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">
                      {address.label || address.addressType}
                    </p>
                    {address.isPrimary ? <Badge tone="primary">Chính</Badge> : null}
                  </div>
                  <p className="mt-2 leading-6 text-muted">
                    {[
                      address.line1,
                      address.ward,
                      address.district,
                      address.province,
                      address.countryCode,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted">
                {[
                  customer.ward,
                  customer.district,
                  customer.province,
                  customer.countryCode,
                ]
                  .filter(Boolean)
                  .join(", ") || "Chưa có địa chỉ."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Contacts({ customer }: { customer: CustomerDetailData }) {
  if (customer.contacts.length === 0) {
    return <DataEmpty>Khách hàng chưa có người liên hệ.</DataEmpty>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {customer.contacts.map((contact) => (
        <Card key={contact.id}>
          <CardContent className="pt-5 sm:pt-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Link
                  href={`/app/lien-he/${contact.id}`}
                  className="font-semibold hover:text-primary"
                >
                  {contact.fullName}
                </Link>
                <p className="mt-1 text-sm text-muted">
                  {[contact.jobTitle, contact.departmentName]
                    .filter(Boolean)
                    .join(" · ") || "Chưa có chức danh"}
                </p>
              </div>
              {contact.isPrimary ? <Badge tone="primary">Liên hệ chính</Badge> : null}
            </div>
            <div className="mt-4 space-y-2 text-sm">
              <p className="flex items-center gap-2">
                <Phone className="size-4 text-muted" />
                {contact.phone || "—"}
              </p>
              <p className="flex items-center gap-2">
                <Mail className="size-4 text-muted" />
                {contact.email || "—"}
              </p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Opportunities({
  customer,
}: {
  customer: CustomerDetailData;
}) {
  if (customer.opportunities.length === 0) {
    return <DataEmpty>Chưa có cơ hội bán hàng.</DataEmpty>;
  }
  return (
    <div className="overflow-x-auto rounded-2xl border bg-surface">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-ink/[0.025] text-xs uppercase text-muted">
          <tr>
            <th className="px-4 py-3">Cơ hội</th>
            <th className="px-4 py-3">Giai đoạn</th>
            <th className="px-4 py-3">Giá trị</th>
            <th className="px-4 py-3">Xác suất</th>
            <th className="px-4 py-3">Dự kiến chốt</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {customer.opportunities.map((item) => (
            <tr key={item.id}>
              <td className="px-4 py-4">
                <Link
                  href={`/app/co-hoi/${item.id}`}
                  className="font-semibold hover:text-primary"
                >
                  {item.name}
                </Link>
                <p className="text-xs text-muted">{item.code}</p>
              </td>
              <td className="px-4 py-4">{item.stageName || "—"}</td>
              <td className="px-4 py-4 font-semibold">
                {formatMoney(item.expectedValue, item.currencyCode)}
              </td>
              <td className="px-4 py-4">{item.probability}%</td>
              <td className="px-4 py-4">
                {formatDate(item.expectedCloseDate)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Activities({ customer }: { customer: CustomerDetailData }) {
  if (customer.activities.length === 0) {
    return <DataEmpty>Chưa có hoạt động trong dòng thời gian.</DataEmpty>;
  }
  return (
    <div className="space-y-3">
      {customer.activities.map((item) => (
        <Card key={item.id}>
          <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between sm:pt-6">
            <div>
              <p className="font-semibold">{item.title}</p>
              <p className="mt-1 text-sm text-muted">
                {item.typeName || "Hoạt động"} · tạo {formatDate(item.createdAt, true)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Badge>{item.priority}</Badge>
              <StatusBadge status={item.status} />
              <span className="text-sm text-muted">
                {formatDate(item.dueAt ?? item.startsAt, true)}
              </span>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Quotations({ customer }: { customer: CustomerDetailData }) {
  if (customer.quotations.length === 0) {
    return <DataEmpty>Chưa có báo giá.</DataEmpty>;
  }
  return (
    <div className="grid gap-3">
      {customer.quotations.map((item) => (
        <Card key={item.id}>
          <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between sm:pt-6">
            <div>
              <Link
                href={`/app/bao-gia/${item.id}`}
                className="font-semibold hover:text-primary"
              >
                {item.number}
              </Link>
              <p className="mt-1 text-xs text-muted">
                Phiên bản {item.versionNumber ?? "—"} · {formatDate(item.issueDate)}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <StatusBadge status={item.status} />
              <p className="font-bold">
                {formatMoney(item.grandTotal, item.currencyCode)}
              </p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Orders({ customer }: { customer: CustomerDetailData }) {
  if (customer.orders.length === 0) {
    return <DataEmpty>Chưa có đơn hàng.</DataEmpty>;
  }
  return (
    <div className="overflow-x-auto rounded-2xl border bg-surface">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-ink/[0.025] text-xs uppercase text-muted">
          <tr>
            <th className="px-4 py-3">Đơn hàng</th>
            <th className="px-4 py-3">Ngày</th>
            <th className="px-4 py-3">Thực hiện</th>
            <th className="px-4 py-3">Thanh toán</th>
            <th className="px-4 py-3">Tổng tiền</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {customer.orders.map((item) => (
            <tr key={item.id}>
              <td className="px-4 py-4">
                <Link
                  href={`/app/don-hang/${item.id}`}
                  className="font-semibold hover:text-primary"
                >
                  {item.number}
                </Link>
              </td>
              <td className="px-4 py-4">{formatDate(item.orderDate)}</td>
              <td className="px-4 py-4">
                <StatusBadge status={item.status} />
              </td>
              <td className="px-4 py-4">
                <StatusBadge status={item.paymentStatus} />
              </td>
              <td className="px-4 py-4 font-semibold">
                {formatMoney(item.grandTotal, item.currencyCode)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Finance({ customer }: { customer: CustomerDetailData }) {
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Khoản phải thu</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {customer.receivables.length > 0 ? (
            customer.receivables.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 rounded-xl border p-3 text-sm"
              >
                <div>
                  <p className="font-semibold">
                    {item.orderNumber || item.orderId}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Hạn {formatDate(item.dueDate)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold">
                    {formatMoney(item.outstandingAmount, item.currencyCode)}
                  </p>
                  <StatusBadge status={item.status} />
                </div>
              </div>
            ))
          ) : (
            <DataEmpty>Không có khoản phải thu.</DataEmpty>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Thanh toán</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {customer.payments.length > 0 ? (
            customer.payments.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 rounded-xl border p-3 text-sm"
              >
                <div>
                  <p className="font-semibold">{item.paymentNumber}</p>
                  <p className="mt-1 text-xs text-muted">
                    {formatDate(item.receivedAt, true)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold">
                    {formatMoney(item.amount, item.currencyCode)}
                  </p>
                  <StatusBadge status={item.status} />
                </div>
              </div>
            ))
          ) : (
            <DataEmpty>Chưa có thanh toán.</DataEmpty>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Files({ customer }: { customer: CustomerDetailData }) {
  if (customer.attachments.length === 0) {
    return <DataEmpty>Chưa có tệp được liên kết với khách hàng.</DataEmpty>;
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {customer.attachments.map((file) => (
        <Card key={file.id}>
          <CardContent className="pt-5 sm:pt-6">
            <p className="break-all font-semibold">{file.originalFileName}</p>
            <p className="mt-2 text-xs text-muted">
              {file.categoryName || file.mimeType} ·{" "}
              {new Intl.NumberFormat("vi-VN").format(file.sizeBytes)} byte
            </p>
            <p className="mt-1 text-xs text-muted">
              Tải lên {formatDate(file.uploadedAt ?? file.createdAt, true)}
            </p>
            {file.status === "available" ? (
              <a
                href={`/api/files/${file.id}/download`}
                className={`${buttonVariants({ variant: "outline", size: "sm" })} mt-3`}
              >
                Tải xuống
              </a>
            ) : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Notes({
  customer,
  canWrite,
  mentionableMembers,
}: {
  customer: CustomerDetailData;
  canWrite: boolean;
  mentionableMembers: Array<{ userId: string; displayName: string }>;
}) {
  return (
    <div className="space-y-5">
      {canWrite ? (
        <CustomerCollaborationForms
          customerId={customer.id}
          mentionableMembers={mentionableMembers}
        />
      ) : null}
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="space-y-3">
          <h3 className="font-semibold">Ghi chú</h3>
          {customer.notes.length > 0 ? (
            customer.notes.map((note) => (
              <Card key={note.id}>
                <CardContent className="pt-5 sm:pt-6">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold">{note.title || "Ghi chú"}</p>
                    {note.isPinned ? (
                      <Badge tone="primary">Đã ghim</Badge>
                    ) : null}
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6">
                    {note.contentPlain || "—"}
                  </p>
                  <p className="mt-3 text-xs text-muted">
                    {note.authorName || "Thành viên"} ·{" "}
                    {formatDate(note.createdAt, true)}
                  </p>
                </CardContent>
              </Card>
            ))
          ) : (
            <DataEmpty>Chưa có ghi chú.</DataEmpty>
          )}
        </div>
        <div className="space-y-3">
          <h3 className="font-semibold">Thảo luận</h3>
          {customer.comments.length > 0 ? (
            customer.comments.map((comment) => (
              <Card key={comment.id}>
                <CardContent className="pt-5 sm:pt-6">
                  <p className="whitespace-pre-wrap text-sm leading-6">
                    {comment.contentPlain}
                  </p>
                  <p className="mt-3 text-xs text-muted">
                    {comment.authorName || "Thành viên"} ·{" "}
                    {formatDate(comment.createdAt, true)}
                  </p>
                </CardContent>
              </Card>
            ))
          ) : (
            <DataEmpty>Chưa có thảo luận.</DataEmpty>
          )}
        </div>
      </div>
    </div>
  );
}

function Duplicates({
  customer,
  suggestions,
  canWrite,
}: {
  customer: CustomerDetailData;
  suggestions: CustomerDuplicateSuggestion[];
  canWrite: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface p-4">
        <div>
          <h3 className="font-semibold">Đối soát hồ sơ trùng</h3>
          <p className="mt-1 text-sm text-muted">
            So khớp mã số thuế, email, điện thoại, website và tên gần giống.
          </p>
        </div>
        {canWrite ? (
          <form action={saveCustomerDuplicateSuggestionsAction.bind(null, customer.id)}>
            <button className={buttonVariants({ variant: "outline" })}>
              <ScanSearch className="size-4" />
              Quét và lưu gợi ý
            </button>
          </form>
        ) : null}
      </div>
      {suggestions.length === 0 ? (
        <DataEmpty>Không tìm thấy hồ sơ có khả năng trùng.</DataEmpty>
      ) : (
        suggestions.map((suggestion) => (
          <Card key={suggestion.id}>
            <CardContent className="grid gap-4 pt-5 lg:grid-cols-[1fr_auto] lg:items-center sm:pt-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/app/khach-hang/${suggestion.id}`}
                    className="font-semibold hover:text-primary"
                  >
                    {suggestion.name}
                  </Link>
                  <Badge
                    tone={
                      suggestion.confidence === "exact"
                        ? "danger"
                        : suggestion.confidence === "likely"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    Điểm {suggestion.score}/100
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted">{suggestion.code}</p>
                <p className="mt-3 text-sm text-muted">
                  Khớp: {suggestion.matchedFields.join(", ") || "tên gần giống"}
                </p>
                <p className="mt-1 text-sm">
                  {[suggestion.taxId, suggestion.phone, suggestion.email]
                    .filter(Boolean)
                    .join(" · ") || "Chưa có định danh phụ"}
                </p>
              </div>
              {canWrite ? (
                <div className="flex flex-col gap-2">
                  <form
                    action={mergeCustomersAction.bind(
                      null,
                      customer.id,
                      suggestion.id,
                    )}
                    className="flex flex-wrap gap-2"
                  >
                    <input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={500}
                      placeholder="Lý do hợp nhất"
                      className="min-h-10 rounded-xl border bg-surface px-3 text-sm outline-none focus:border-primary"
                    />
                    <button className={buttonVariants({ size: "sm" })}>
                      Hợp nhất vào hồ sơ này
                    </button>
                  </form>
                  <form
                    action={dismissCustomerDuplicateAction.bind(
                      null,
                      customer.id,
                      suggestion.id,
                    )}
                    className="text-right"
                  >
                    <button
                      className={buttonVariants({
                        variant: "ghost",
                        size: "sm",
                      })}
                    >
                      Không phải bản trùng
                    </button>
                  </form>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

export function CustomerDetail({
  customer,
  activeTab,
  currencyCode,
  suggestions,
  canWrite,
  canViewDuplicates,
  canDelete,
  customFields,
  mentionableMembers,
  quickActions,
}: {
  customer: CustomerDetailData;
  activeTab: CustomerDetailTab;
  currencyCode: string;
  suggestions: CustomerDuplicateSuggestion[];
  canWrite: boolean;
  canViewDuplicates: boolean;
  canDelete: boolean;
  customFields: EntityCustomField[];
  mentionableMembers: Array<{ userId: string; displayName: string }>;
  quickActions: CustomerQuickAction[];
}) {
  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-border bg-surface p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="flex gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Building2 className="size-6" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight">
                  {customer.name}
                </h1>
                <StatusBadge status={customer.status} />
              </div>
              <p className="mt-1 font-mono text-xs font-semibold text-muted">
                {customer.code}
              </p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="size-4" />
                  {customer.phone || "Chưa có điện thoại"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="size-4" />
                  {customer.email || "Chưa có email"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4" />
                  {customer.province || "Chưa có địa bàn"}
                </span>
              </div>
              {customer.tags.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {customer.tags.map((tag) => (
                    <Badge key={tag.id}>{tag.name}</Badge>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/app/khach-hang"
              className={buttonVariants({ variant: "outline" })}
            >
              Danh sách
            </Link>
            {canWrite ? (
              <Link
                href={`/app/khach-hang/${customer.id}/edit`}
                className={buttonVariants({ variant: "primary" })}
              >
                <Pencil className="size-4" />
                Chỉnh sửa
              </Link>
            ) : null}
            {canDelete ? (
              <form
                action={softDeleteCustomerAction.bind(null, customer.id)}
                className="flex gap-2"
              >
                <input
                  name="reason"
                  required
                  minLength={3}
                  maxLength={500}
                  placeholder="Lý do xóa"
                  className="min-h-10 w-36 rounded-xl border bg-surface px-3 text-sm outline-none focus:border-danger"
                />
                <button className={buttonVariants({ variant: "danger" })}>
                  <Archive className="size-4" />
                  Xóa
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </header>

      <CustomerQuickActions actions={quickActions} />

      <nav
        className="flex gap-1 overflow-x-auto rounded-2xl border bg-surface p-1.5 shadow-card"
        aria-label="Hồ sơ khách hàng"
      >
        {tabs
          .filter((tab) => tab.key !== "duplicates" || canViewDuplicates)
          .map((tab) => (
          <Link
            key={tab.key}
            href={`/app/khach-hang/${customer.id}?tab=${tab.key}`}
            className={
              activeTab === tab.key
                ? "shrink-0 rounded-xl bg-primary px-3.5 py-2 text-sm font-semibold text-white"
                : "shrink-0 rounded-xl px-3.5 py-2 text-sm font-semibold text-muted hover:bg-ink/5 hover:text-foreground"
            }
          >
            {tab.label}
          </Link>
          ))}
      </nav>

      {activeTab === "overview" ? (
        <Overview customer={customer} currencyCode={currencyCode} />
      ) : null}
      {activeTab === "contacts" ? <Contacts customer={customer} /> : null}
      {activeTab === "opportunities" ? (
        <Opportunities customer={customer} />
      ) : null}
      {activeTab === "activities" ? <Activities customer={customer} /> : null}
      {activeTab === "quotations" ? <Quotations customer={customer} /> : null}
      {activeTab === "orders" ? <Orders customer={customer} /> : null}
      {activeTab === "finance" ? <Finance customer={customer} /> : null}
      {activeTab === "files" ? <Files customer={customer} /> : null}
      {activeTab === "notes" ? (
        <Notes
          customer={customer}
          canWrite={canWrite}
          mentionableMembers={mentionableMembers}
        />
      ) : null}
      {activeTab === "custom" ? (
        <CustomFieldValueForm
          entityType="customer"
          entityId={customer.id}
          fields={customFields}
          canWrite={canWrite}
        />
      ) : null}
      {activeTab === "duplicates" && canViewDuplicates ? (
        <Duplicates
          customer={customer}
          suggestions={suggestions}
          canWrite={canWrite}
        />
      ) : null}
    </div>
  );
}
