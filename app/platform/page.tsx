import { Building2, Database, HardDrive, UsersRound } from "lucide-react";
import { PlatformTenantStatusForm } from "@/src/components/admin/platform-tenant-status-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { EmptyState } from "@/src/components/entity/empty-state";
import { Badge } from "@/src/components/ui/badge";
import { formatInTimeZone } from "@/src/lib/dates";
import { getPlatformTenants } from "@/src/server/queries/platform";

export const dynamic = "force-dynamic";

function statusTone(
  status: string,
): "neutral" | "primary" | "success" | "warning" | "danger" {
  if (status === "active") return "success";
  if (status === "trial") return "primary";
  if (status === "past_due") return "warning";
  if (status === "suspended" || status === "closed") return "danger";
  return "neutral";
}

function bytes(value: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "unit",
    unit: value >= 1_073_741_824 ? "gigabyte" : "megabyte",
    unitDisplay: "short",
    maximumFractionDigits: 1,
  }).format(
    value >= 1_073_741_824
      ? value / 1_073_741_824
      : value / 1_048_576,
  );
}

export default async function PlatformPage() {
  const tenants = await getPlatformTenants();
  const totals = tenants.reduce(
    (sum, tenant) => ({
      users: sum.users + tenant.activeUserCount,
      customers: sum.customers + tenant.customerCount,
      storage: sum.storage + tenant.storageBytes,
    }),
    { users: 0, customers: 0, storage: 0 },
  );

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Platform Super Admin"
        title="Quản lý tenant"
        description="Chỉ hiển thị metadata vận hành và usage. Dữ liệu kinh doanh của tenant không được đọc nếu chưa có support access hợp lệ."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Tenant",
            value: tenants.length.toLocaleString("vi-VN"),
            icon: Building2,
          },
          {
            label: "Người dùng hoạt động",
            value: totals.users.toLocaleString("vi-VN"),
            icon: UsersRound,
          },
          {
            label: "Khách hàng đã ghi nhận",
            value: totals.customers.toLocaleString("vi-VN"),
            icon: Database,
          },
          {
            label: "Dung lượng tệp",
            value: bytes(totals.storage),
            icon: HardDrive,
          },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <div
              key={metric.label}
              className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
            >
              <Icon className="size-5 text-primary" aria-hidden="true" />
              <p className="mt-4 text-2xl font-semibold">{metric.value}</p>
              <p className="mt-1 text-sm text-muted">{metric.label}</p>
            </div>
          );
        })}
      </div>

      {tenants.length === 0 ? (
        <EmptyState
          title="Chưa có tenant"
          description="Tenant mới sẽ xuất hiện sau khi người dùng hoàn tất tạo workspace."
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-left text-sm">
              <thead className="bg-app text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Workspace</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Gói</th>
                  <th className="px-4 py-3 text-right font-semibold">User</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Khách hàng
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Dung lượng
                  </th>
                  <th className="px-4 py-3 font-semibold">Ngày tạo</th>
                  <th className="px-4 py-3 font-semibold">Điều khiển</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tenants.map((tenant) => (
                  <tr key={tenant.organizationId} className="align-top">
                    <td className="px-4 py-4">
                      <p className="font-semibold">{tenant.name}</p>
                      <p className="mt-1 text-xs text-muted">{tenant.slug}</p>
                    </td>
                    <td className="px-4 py-4">
                      <Badge tone={statusTone(tenant.status)}>
                        {tenant.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-medium">
                        {tenant.planName ?? "Nội bộ"}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {tenant.subscriptionStatus ?? "—"}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      {tenant.activeUserCount.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      {tenant.customerCount.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      {bytes(tenant.storageBytes)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-muted">
                      {formatInTimeZone(
                        tenant.createdAt,
                        "dd/MM/yyyy",
                        "Asia/Ho_Chi_Minh",
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <PlatformTenantStatusForm
                        organizationId={tenant.organizationId}
                        currentStatus={tenant.status}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
