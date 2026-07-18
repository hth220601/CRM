"use client";

import Link from "next/link";
import {
  ArchiveRestore,
  ArrowUpDown,
  Bookmark,
  Eye,
  Pencil,
  Trash2,
} from "lucide-react";
import { useActionState, useState } from "react";
import { AuthMessage } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { ListToolbar } from "@/src/components/entity/list-toolbar";
import { Pagination } from "@/src/components/entity/pagination";
import { StatusBadge } from "@/src/components/entity/status-badge";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import {
  bulkUpdateCustomersAction,
  deleteCustomerViewAction,
  restoreCustomerAction,
  saveCustomerViewAction,
  type CustomerViewActionState,
} from "@/src/server/actions/customers";
import type {
  CustomerFormOptions,
  CustomerListFilters,
  CustomerListResult,
  CustomerSavedView,
} from "@/src/server/queries/customers";

const selectClassName =
  "min-h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";
const initialViewState: CustomerViewActionState = { ok: true, data: {} };

function queryString(
  filters: CustomerListFilters,
  overrides: Record<string, string | undefined>,
) {
  const parameters = new URLSearchParams();
  const values: Record<string, string | undefined> = {
    q: filters.search,
    status: filters.status,
    type: filters.customerTypeId,
    source: filters.sourceId,
    owner: filters.ownerMembershipId,
    team: filters.teamId,
    tag: filters.tagId,
    province: filters.province,
    deleted: filters.deleted ? "true" : undefined,
    sort: filters.sort,
    direction: filters.direction,
    ...overrides,
  };
  Object.entries(values).forEach(([key, value]) => {
    if (value) parameters.set(key, value);
  });
  return parameters.toString();
}

function SortLink({
  field,
  label,
  filters,
  result,
}: {
  field: string;
  label: string;
  filters: CustomerListFilters;
  result: CustomerListResult;
}) {
  const active = result.sort === field;
  const direction = active && result.direction === "asc" ? "desc" : "asc";
  return (
    <Link
      href={`/app/khach-hang?${queryString(filters, {
        sort: field,
        direction,
        page: undefined,
      })}`}
      className="inline-flex items-center gap-1 hover:text-primary"
    >
      {label}
      <ArrowUpDown className="size-3" aria-hidden="true" />
    </Link>
  );
}

function formatMoney(value: string, currency: string) {
  const amount = Number(value);
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function CustomerList({
  result,
  filters,
  options,
  currencyCode,
  canImport,
  canExport,
  canWrite,
  canDelete,
  canShare,
  savedViews,
  selectedViewId,
}: {
  result: CustomerListResult;
  filters: CustomerListFilters;
  options: CustomerFormOptions;
  currencyCode: string;
  canImport: boolean;
  canExport: boolean;
  canWrite: boolean;
  canDelete: boolean;
  canShare: boolean;
  savedViews: CustomerSavedView[];
  selectedViewId?: string;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOperation, setBulkOperation] = useState(
    canWrite ? "assign_owner" : "archive",
  );
  const [viewState, viewAction] = useActionState(
    saveCustomerViewAction,
    initialViewState,
  );
  const preserved = {
    q: filters.search,
    status: filters.status,
    type: filters.customerTypeId,
    source: filters.sourceId,
    owner: filters.ownerMembershipId,
    team: filters.teamId,
    tag: filters.tagId,
    province: filters.province,
    deleted: filters.deleted ? "true" : undefined,
    sort: result.sort,
    direction: result.direction,
  };
  const exportQuery = queryString(filters, {
    reason: "Xuất danh sách khách hàng theo bộ lọc hiện tại",
  });
  const viewConfiguration = JSON.stringify(
    Object.fromEntries(
      Object.entries({
        q: filters.search,
        status: filters.status,
        type: filters.customerTypeId,
        source: filters.sourceId,
        owner: filters.ownerMembershipId,
        team: filters.teamId,
        tag: filters.tagId,
        province: filters.province,
        deleted: filters.deleted ? "true" : undefined,
        sort: result.sort,
        direction: result.direction,
      }).filter((entry): entry is [string, string] => Boolean(entry[1])),
    ),
  );
  const selectable = canWrite || canDelete;
  const pageIds = result.rows.map((customer) => customer.id);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  function toggleCustomer(customerId: string) {
    setSelectedIds((current) =>
      current.includes(customerId)
        ? current.filter((id) => id !== customerId)
        : [...current, customerId],
    );
  }

  return (
    <div className="space-y-4">
      <ListToolbar
        searchPlaceholder="Tìm theo tên, mã, MST, email, điện thoại..."
        importHref={canImport ? "/app/khach-hang/import" : undefined}
        exportHref={
          canExport ? `/api/customers/export?${exportQuery}` : undefined
        }
      />

      <section className="grid gap-4 rounded-2xl border border-border bg-surface p-4 shadow-card lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
        <div>
          <div className="flex items-center gap-2">
            <Bookmark className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Bộ lọc đã lưu</h2>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {savedViews.map((view) => (
              <span
                key={view.id}
                className="inline-flex items-center rounded-xl border border-border bg-app/55"
              >
                <Link
                  href={`/app/khach-hang?view=${view.id}`}
                  className={`px-3 py-2 text-sm font-medium ${
                    selectedViewId === view.id
                      ? "text-primary"
                      : "text-muted-strong"
                  }`}
                >
                  {view.name}
                  {view.isShared ? " · Chung" : ""}
                </Link>
                {view.isOwner ? (
                  <form action={deleteCustomerViewAction.bind(null, view.id)}>
                    <button
                      type="submit"
                      className="mr-1 grid size-8 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger-strong"
                      aria-label={`Xóa bộ lọc ${view.name}`}
                      title="Xóa bộ lọc"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </form>
                ) : null}
              </span>
            ))}
            {savedViews.length === 0 ? (
              <p className="text-sm text-muted">
                Chưa có bộ lọc cá nhân hoặc được chia sẻ.
              </p>
            ) : null}
          </div>
        </div>
        <form action={viewAction} className="grid gap-2">
          <input
            type="hidden"
            name="configuration"
            value={viewConfiguration}
          />
          <label className="text-xs font-semibold text-muted" htmlFor="viewName">
            Lưu bộ lọc hiện tại
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="viewName"
              name="name"
              required
              minLength={2}
              maxLength={120}
              placeholder="Ví dụ: Khách hàng miền Nam"
              className="min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus:ring-3 focus:ring-primary/12"
            />
            <SubmitButton pendingLabel="Đang lưu..." className="min-h-10">
              <Bookmark className="size-4" aria-hidden="true" />
              Lưu
            </SubmitButton>
          </div>
          {canShare ? (
            <label className="flex items-center gap-2 text-xs text-muted-strong">
              <input
                type="checkbox"
                name="isShared"
                className="size-4 accent-primary"
              />
              Chia sẻ với thành viên có quyền xem báo cáo
            </label>
          ) : null}
          <AuthMessage state={viewState} />
        </form>
      </section>

      {selectable ? (
        <form
          action={bulkUpdateCustomersAction}
          onSubmit={(event) => {
            if (
              !window.confirm(
                `Áp dụng thao tác cho ${selectedIds.length} khách hàng?`,
              )
            ) {
              event.preventDefault();
            }
          }}
          className="flex flex-wrap items-end gap-3 rounded-2xl border border-primary/15 bg-primary-soft/45 p-4"
        >
          <input
            type="hidden"
            name="customerIds"
            value={JSON.stringify(selectedIds)}
          />
          <p className="min-w-32 pb-2 text-sm font-semibold">
            Đã chọn {selectedIds.length}
          </p>
          <label className="grid gap-1.5 text-xs font-semibold text-muted">
            Thao tác hàng loạt
            <select
              name="operation"
              value={bulkOperation}
              onChange={(event) => setBulkOperation(event.target.value)}
              className={selectClassName}
            >
              {canWrite ? (
                <>
                  <option value="assign_owner">Giao người phụ trách</option>
                  <option value="assign_team">Chuyển đội nhóm</option>
                  <option value="add_tag">Gắn thẻ</option>
                </>
              ) : null}
              {canDelete ? (
                <>
                  <option value="archive">Đưa vào thùng rác</option>
                  <option value="restore">Khôi phục</option>
                </>
              ) : null}
            </select>
          </label>
          {bulkOperation === "assign_owner" ? (
            <label className="grid gap-1.5 text-xs font-semibold text-muted">
              Người phụ trách
              <select name="targetId" required className={selectClassName}>
                <option value="">Chọn thành viên</option>
                {options.members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
          ) : bulkOperation === "assign_team" ? (
            <label className="grid gap-1.5 text-xs font-semibold text-muted">
              Đội nhóm
              <select name="targetId" required className={selectClassName}>
                <option value="">Chọn đội</option>
                {options.teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          ) : bulkOperation === "add_tag" ? (
            <label className="grid gap-1.5 text-xs font-semibold text-muted">
              Thẻ
              <select name="targetId" required className={selectClassName}>
                <option value="">Chọn thẻ</option>
                {options.tags.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </label>
          ) : bulkOperation === "archive" ? (
            <label className="grid min-w-64 flex-1 gap-1.5 text-xs font-semibold text-muted">
              Lý do lưu trữ
              <input
                name="reason"
                required
                minLength={3}
                maxLength={500}
                className="min-h-10 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus:ring-3 focus:ring-primary/12"
              />
            </label>
          ) : null}
          <button
            type="submit"
            disabled={selectedIds.length === 0}
            className={buttonVariants({ size: "sm" })}
          >
            Áp dụng
          </button>
        </form>
      ) : null}

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card"
      >
        {filters.search ? (
          <input type="hidden" name="q" value={filters.search} />
        ) : null}
        <label className="grid gap-1.5 text-xs font-semibold text-muted">
          Trạng thái
          <select
            name="status"
            defaultValue={filters.status ?? ""}
            className={selectClassName}
          >
            <option value="">Tất cả</option>
            <option value="prospect">Tiềm năng</option>
            <option value="active">Đang hoạt động</option>
            <option value="inactive">Ngừng hoạt động</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-muted">
          Loại khách hàng
          <select
            name="type"
            defaultValue={filters.customerTypeId ?? ""}
            className={selectClassName}
          >
            <option value="">Tất cả</option>
            {options.customerTypes.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-muted">
          Nguồn
          <select
            name="source"
            defaultValue={filters.sourceId ?? ""}
            className={selectClassName}
          >
            <option value="">Tất cả</option>
            {options.sources.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-muted">
          Thẻ
          <select
            name="tag"
            defaultValue={filters.tagId ?? ""}
            className={selectClassName}
          >
            <option value="">Tất cả</option>
            {options.tags.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        {filters.deleted ? (
          <input type="hidden" name="deleted" value="true" />
        ) : null}
        <button className={buttonVariants({ variant: "outline", size: "sm" })}>
          Áp dụng
        </button>
        <Link
          href={
            filters.deleted
              ? "/app/khach-hang?deleted=true"
              : "/app/khach-hang"
          }
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Đặt lại
        </Link>
        <Link
          href={
            filters.deleted
              ? "/app/khach-hang"
              : "/app/khach-hang?deleted=true"
          }
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          {filters.deleted ? "Danh sách đang dùng" : "Thùng rác"}
        </Link>
        {canExport ? (
          <Link
            href={`/api/customers/export?${exportQuery}&format=xlsx`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Xuất XLSX
          </Link>
        ) : null}
      </form>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
            <thead className="bg-ink/[0.025] text-xs uppercase tracking-wide text-muted">
              <tr>
                {selectable ? (
                  <th className="w-12 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      onChange={() =>
                        setSelectedIds((current) =>
                          allPageSelected
                            ? current.filter((id) => !pageIds.includes(id))
                            : [...new Set([...current, ...pageIds])],
                        )
                      }
                      aria-label="Chọn toàn bộ khách hàng trên trang"
                      className="size-4 accent-primary"
                    />
                  </th>
                ) : null}
                <th className="px-4 py-3">
                  <SortLink
                    field="code"
                    label="Mã"
                    filters={filters}
                    result={result}
                  />
                </th>
                <th className="px-4 py-3">
                  <SortLink
                    field="name"
                    label="Khách hàng"
                    filters={filters}
                    result={result}
                  />
                </th>
                <th className="px-4 py-3">Liên lạc</th>
                <th className="px-4 py-3">Phân loại</th>
                <th className="px-4 py-3">
                  <SortLink
                    field="total_revenue"
                    label="Doanh số"
                    filters={filters}
                    result={result}
                  />
                </th>
                <th className="px-4 py-3">
                  <SortLink
                    field="total_receivable"
                    label="Công nợ"
                    filters={filters}
                    result={result}
                  />
                </th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.rows.map((customer) => (
                <tr key={customer.id} className="hover:bg-primary/[0.025]">
                  {selectable ? (
                    <td className="px-4 py-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(customer.id)}
                        onChange={() => toggleCustomer(customer.id)}
                        aria-label={`Chọn ${customer.name}`}
                        className="size-4 accent-primary"
                      />
                    </td>
                  ) : null}
                  <td className="px-4 py-4 font-mono text-xs font-semibold text-muted-strong">
                    {customer.code}
                  </td>
                  <td className="px-4 py-4">
                    <Link
                      href={`/app/khach-hang/${customer.id}`}
                      className="font-semibold text-foreground hover:text-primary"
                    >
                      {customer.name}
                    </Link>
                    <p className="mt-1 text-xs text-muted">
                      {[customer.shortName, customer.province]
                        .filter(Boolean)
                        .join(" · ") || "Chưa có tên viết tắt / địa bàn"}
                    </p>
                    {customer.tags.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {customer.tags.slice(0, 3).map((tag) => (
                          <Badge key={tag.id}>{tag.name}</Badge>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-4">
                    <p>{customer.phone || "—"}</p>
                    <p className="mt-1 text-xs text-muted">
                      {customer.email || "Chưa có email"}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p>{customer.customerTypeName || "Chưa phân loại"}</p>
                    <p className="mt-1 text-xs text-muted">
                      {customer.sourceName || customer.industry || "—"}
                    </p>
                  </td>
                  <td className="px-4 py-4 font-semibold">
                    {formatMoney(customer.totalRevenue, currencyCode)}
                  </td>
                  <td className="px-4 py-4 font-semibold">
                    {formatMoney(customer.totalReceivable, currencyCode)}
                  </td>
                  <td className="px-4 py-4">
                    {customer.deletedAt ? (
                      <Badge tone="danger">Đã xóa</Badge>
                    ) : (
                      <StatusBadge status={customer.status} />
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-1">
                      {customer.deletedAt ? (
                        <form action={restoreCustomerAction.bind(null, customer.id)}>
                          <button
                            className={buttonVariants({
                              variant: "outline",
                              size: "sm",
                            })}
                          >
                            <ArchiveRestore className="size-4" />
                            Khôi phục
                          </button>
                        </form>
                      ) : (
                        <>
                          <Link
                            href={`/app/khach-hang/${customer.id}`}
                            className={buttonVariants({
                              variant: "ghost",
                              size: "icon",
                            })}
                            aria-label={`Xem ${customer.name}`}
                          >
                            <Eye className="size-4" />
                          </Link>
                          <Link
                            href={`/app/khach-hang/${customer.id}/edit`}
                            className={buttonVariants({
                              variant: "ghost",
                              size: "icon",
                            })}
                            aria-label={`Sửa ${customer.name}`}
                          >
                            <Pencil className="size-4" />
                          </Link>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {result.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={selectable ? 9 : 8}
                    className="px-6 py-16 text-center text-muted"
                  >
                    Không có khách hàng phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <Pagination
          pathname="/app/khach-hang"
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          searchParams={preserved}
        />
      </div>
    </div>
  );
}
