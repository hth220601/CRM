import { PageHeader } from "@/src/components/entity/page-header";
import { EmptyState } from "@/src/components/entity/empty-state";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { formatInTimeZone } from "@/src/lib/dates";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getAuditEntries } from "@/src/server/queries/admin";

export const dynamic = "force-dynamic";

export default async function AuditLogPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể tải nhật ký">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (!hasPermission(session.context.permissions, "audit.read")) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Bạn không có quyền xem nhật ký kiểm toán.
      </Alert>
    );
  }
  const entries = await getAuditEntries(session.context);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bảo mật & truy vết"
        title="Nhật ký kiểm toán"
        description="100 sự kiện mới nhất của workspace. Nhật ký chỉ ghi metadata cần thiết và không lưu secret."
      />
      {entries.length === 0 ? (
        <EmptyState
          title="Chưa có sự kiện kiểm toán"
          description="Các hành động quan trọng sẽ xuất hiện tại đây khi hệ thống bắt đầu vận hành."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-app text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Thời gian</th>
                  <th className="px-4 py-3 font-semibold">Người thực hiện</th>
                  <th className="px-4 py-3 font-semibold">Hành động</th>
                  <th className="px-4 py-3 font-semibold">Đối tượng</th>
                  <th className="px-4 py-3 font-semibold">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {entries.map((entry) => (
                  <tr key={entry.id} className="align-top hover:bg-ink/2">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {formatInTimeZone(
                        entry.createdAt,
                        "dd/MM/yyyy HH:mm:ss",
                        session.context.timezone,
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {entry.actorName}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="primary">{entry.action}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{entry.entityType}</p>
                      {entry.entityId ? (
                        <p className="mt-1 max-w-36 truncate font-mono text-xs text-muted">
                          {entry.entityId}
                        </p>
                      ) : null}
                    </td>
                    <td className="max-w-sm px-4 py-3">
                      <code className="line-clamp-3 break-all text-xs text-muted">
                        {JSON.stringify(entry.metadata)}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
