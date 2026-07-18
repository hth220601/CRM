"use client";

import { Plus, UserPlus } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  addTeamMemberAction,
  createTeamAction,
  type AdminActionState,
} from "@/src/server/actions/admin";
import type {
  AdminMember,
  AdminTeam,
} from "@/src/server/queries/admin";

const initialState: AdminActionState = { ok: true, data: {} };
const selectClass =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

export function TeamManager({
  teams,
  members,
}: {
  teams: AdminTeam[];
  members: AdminMember[];
}) {
  const [createState, createAction] = useActionState(
    createTeamAction,
    initialState,
  );
  const [memberState, memberAction] = useActionState(
    addTeamMemberAction,
    initialState,
  );
  const createErrors = createState.ok ? undefined : createState.fieldErrors;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <form
        action={createAction}
        className="space-y-4 rounded-2xl border border-border bg-surface p-5"
      >
        <div>
          <h3 className="font-semibold">Tạo đội nhóm</h3>
          <p className="mt-1 text-sm text-muted">
            Nhóm được dùng cho phân công và data scope.
          </p>
        </div>
        <AuthMessage state={createState} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="teamCode">Mã đội</Label>
            <Input
              id="teamCode"
              name="code"
              placeholder="SALES-SOUTH"
              invalid={Boolean(createErrors?.code)}
              required
            />
            <FieldError errors={createErrors} name="code" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="teamName">Tên đội</Label>
            <Input
              id="teamName"
              name="name"
              placeholder="Kinh doanh miền Nam"
              invalid={Boolean(createErrors?.name)}
              required
            />
            <FieldError errors={createErrors} name="name" />
          </div>
        </div>
        <SubmitButton pendingLabel="Đang tạo đội...">
          <Plus className="size-4" />
          Tạo đội
        </SubmitButton>
      </form>

      <form
        action={memberAction}
        className="space-y-4 rounded-2xl border border-border bg-surface p-5"
      >
        <div>
          <h3 className="font-semibold">Thêm thành viên vào đội</h3>
          <p className="mt-1 text-sm text-muted">
            Một thành viên có thể tham gia nhiều đội nhóm.
          </p>
        </div>
        <AuthMessage state={memberState} />
        {teams.length > 0 && members.length > 0 ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="teamId">Đội nhóm</Label>
              <select id="teamId" name="teamId" className={selectClass}>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name} ({team.memberIds.length})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="teamMembershipId">Thành viên</Label>
              <select
                id="teamMembershipId"
                name="membershipId"
                className={selectClass}
              >
                {members
                  .filter((member) => member.status === "active")
                  .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.displayName} · {member.roleName}
                    </option>
                  ))}
              </select>
            </div>
            <SubmitButton pendingLabel="Đang thêm thành viên...">
              <UserPlus className="size-4" />
              Thêm vào đội
            </SubmitButton>
          </>
        ) : (
          <p className="rounded-xl bg-ink/4 p-4 text-sm text-muted">
            Cần có ít nhất một đội và một thành viên đang hoạt động.
          </p>
        )}
      </form>
    </div>
  );
}
