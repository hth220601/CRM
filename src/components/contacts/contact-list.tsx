import Link from "next/link";
import { ArchiveRestore, Eye, Pencil } from "lucide-react";
import { ListToolbar } from "@/src/components/entity/list-toolbar";
import { Pagination } from "@/src/components/entity/pagination";
import { StatusBadge } from "@/src/components/entity/status-badge";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import { restoreContactAction } from "@/src/server/actions/contacts";
import type {
  ContactListFilters,
  ContactListResult,
  ContactCustomerOption,
} from "@/src/server/queries/contacts";

const selectClassName =
  "min-h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary/55";

export function ContactList({
  result,
  filters,
  customers,
}: {
  result: ContactListResult;
  filters: ContactListFilters;
  customers: ContactCustomerOption[];
}) {
  const searchParams = {
    q: filters.search,
    customer: filters.customerId,
    status: filters.status,
    role: filters.role,
    deleted: filters.deleted ? "true" : undefined,
    sort: result.sort,
    direction: result.direction,
  };

  return (
    <div className="space-y-4">
      <ListToolbar searchPlaceholder="Tìm tên, chức danh, email, điện thoại..." />
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-2xl border bg-surface p-4 shadow-card"
      >
        {filters.search ? (
          <input type="hidden" name="q" value={filters.search} />
        ) : null}
        <label className="grid gap-1.5 text-xs font-semibold text-muted">
          Khách hàng
          <select
            name="customer"
            defaultValue={filters.customerId ?? ""}
            className={selectClassName}
          >
            <option value="">Tất cả</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.code} · {customer.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-muted">
          Vai trò
          <select
            name="role"
            defaultValue={filters.role ?? ""}
            className={selectClassName}
          >
            <option value="">Tất cả</option>
            <option value="primary">Liên hệ chính</option>
            <option value="decision_maker">Người ra quyết định</option>
            <option value="influencer">Người ảnh hưởng</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-muted">
          Trạng thái
          <select
            name="status"
            defaultValue={filters.status ?? ""}
            className={selectClassName}
          >
            <option value="">Tất cả</option>
            <option value="active">Đang hoạt động</option>
            <option value="inactive">Ngừng hoạt động</option>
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
            filters.deleted ? "/app/lien-he?deleted=true" : "/app/lien-he"
          }
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Đặt lại
        </Link>
        <Link
          href={
            filters.deleted
              ? "/app/lien-he"
              : "/app/lien-he?deleted=true"
          }
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          {filters.deleted ? "Danh sách đang dùng" : "Thùng rác"}
        </Link>
      </form>

      <div className="overflow-hidden rounded-2xl border bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-ink/[0.025] text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">Họ tên</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Chức danh</th>
                <th className="px-4 py-3">Liên lạc</th>
                <th className="px-4 py-3">Vai trò</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {result.rows.map((contact) => (
                <tr key={contact.id} className="hover:bg-primary/[0.025]">
                  <td className="px-4 py-4">
                    <Link
                      href={`/app/lien-he/${contact.id}`}
                      className="font-semibold hover:text-primary"
                    >
                      {contact.fullName}
                    </Link>
                    {contact.tags.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {contact.tags.map((tag) => (
                          <Badge key={tag.id}>{tag.name}</Badge>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-4">
                    <Link
                      href={`/app/khach-hang/${contact.customerId}`}
                      className="font-medium hover:text-primary"
                    >
                      {contact.customerName}
                    </Link>
                    <p className="mt-1 font-mono text-xs text-muted">
                      {contact.customerCode}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p>{contact.jobTitle || "—"}</p>
                    <p className="mt-1 text-xs text-muted">
                      {contact.departmentName || "Chưa có phòng ban"}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p>{contact.phone || "—"}</p>
                    <p className="mt-1 text-xs text-muted">
                      {contact.email || "Chưa có email"}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex flex-wrap gap-1">
                      {contact.isPrimary ? (
                        <Badge tone="primary">Chính</Badge>
                      ) : null}
                      {contact.isDecisionMaker ? (
                        <Badge tone="warning">Quyết định</Badge>
                      ) : null}
                      {contact.isInfluencer ? (
                        <Badge tone="sky">Ảnh hưởng</Badge>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    {contact.deletedAt ? (
                      <Badge tone="danger">Đã xóa</Badge>
                    ) : (
                      <StatusBadge status={contact.status} />
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-1">
                      {contact.deletedAt ? (
                        <form action={restoreContactAction.bind(null, contact.id)}>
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
                            href={`/app/lien-he/${contact.id}`}
                            className={buttonVariants({
                              variant: "ghost",
                              size: "icon",
                            })}
                            aria-label={`Xem ${contact.fullName}`}
                          >
                            <Eye className="size-4" />
                          </Link>
                          <Link
                            href={`/app/lien-he/${contact.id}/edit`}
                            className={buttonVariants({
                              variant: "ghost",
                              size: "icon",
                            })}
                            aria-label={`Sửa ${contact.fullName}`}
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
                  <td colSpan={7} className="px-6 py-16 text-center text-muted">
                    Không có liên hệ phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <Pagination
          pathname="/app/lien-he"
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          searchParams={searchParams}
        />
      </div>
    </div>
  );
}
