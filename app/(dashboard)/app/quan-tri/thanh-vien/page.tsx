import { CalendarClock, UsersRound } from "lucide-react";
import { InviteMemberForm } from "@/src/components/admin/invite-member-form";
import { MemberAccessForm } from "@/src/components/admin/member-access-form";
import { TeamManager } from "@/src/components/admin/team-manager";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { formatInTimeZone } from "@/src/lib/dates";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getMemberAdministration } from "@/src/server/queries/admin";

export const dynamic = "force-dynamic";

export default async function MembersAdministrationPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể tải thành viên">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (!hasPermission(session.context.permissions, "members.read")) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Bạn không có quyền xem thành viên của workspace.
      </Alert>
    );
  }
  const data = await getMemberAdministration(session.context);
  const canManage = hasPermission(
    session.context.permissions,
    "members.manage",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quản trị"
        title="Thành viên & đội nhóm"
        description={`${data.members.length} thành viên, ${data.teams.length} đội và ${data.invitations.length} lời mời đang chờ.`}
      />

      {canManage ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <TeamManager teams={data.teams} members={data.members} />
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="font-semibold">Mời nhân viên</h2>
            <p className="mb-5 mt-1 text-sm text-muted">
              Lời mời có hiệu lực 7 ngày và chỉ dùng được một lần.
            </p>
            <InviteMemberForm
              teams={data.teams.map((team) => ({
                id: team.id,
                name: team.name,
              }))}
            />
          </section>
        </div>
      ) : (
        <Alert title="Chế độ chỉ xem">
          Bạn có thể xem nhưng không thể thay đổi thành viên và đội nhóm.
        </Alert>
      )}

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <UsersRound className="size-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">Danh sách thành viên</h2>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {data.members.map((member) => (
            <article
              key={member.id}
              className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold">
                    {member.displayName}
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    {member.title ?? member.roleName}
                  </p>
                </div>
                <Badge
                  tone={
                    member.status === "active" ? "success" : "warning"
                  }
                >
                  {member.status === "active" ? "Hoạt động" : "Tạm dừng"}
                </Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone="primary">{member.roleName}</Badge>
                <Badge>
                  {member.dataScope === "all"
                    ? "Toàn công ty"
                    : member.dataScope === "team"
                      ? "Đội nhóm"
                      : "Bản ghi phụ trách"}
                </Badge>
                {member.teamNames.map((teamName) => (
                  <Badge key={teamName} tone="sky">
                    {teamName}
                  </Badge>
                ))}
              </div>
              <p className="mt-3 flex items-center gap-2 text-xs text-muted">
                <CalendarClock className="size-3.5" aria-hidden="true" />
                Tham gia{" "}
                {member.joinedAt
                  ? formatInTimeZone(
                      member.joinedAt,
                      "dd/MM/yyyy",
                      session.context.timezone,
                    )
                  : "chưa xác định"}
              </p>
              {canManage ? (
                <div className="mt-4 border-t border-border pt-4">
                  <MemberAccessForm member={member} roles={data.roles} />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </section>

      {data.invitations.length > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="font-semibold">Lời mời đang chờ</h2>
          <div className="mt-4 divide-y divide-border">
            {data.invitations.map((invitation) => (
              <div
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="font-medium">{invitation.email}</p>
                  <p className="mt-1 text-xs text-muted">
                    {invitation.roleName} · hết hạn{" "}
                    {formatInTimeZone(
                      invitation.expiresAt,
                      "dd/MM/yyyy HH:mm",
                      session.context.timezone,
                    )}
                  </p>
                </div>
                <Badge tone="warning">Đang chờ</Badge>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
