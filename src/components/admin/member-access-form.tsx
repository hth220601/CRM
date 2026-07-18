"use client";

import { Save } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import {
  updateMembershipAccessAction,
  type AdminActionState,
} from "@/src/server/actions/admin";
import type { AdminMember, AdminRole } from "@/src/server/queries/admin";

const initialState: AdminActionState = { ok: true, data: {} };
const selectClass =
  "min-h-10 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

export function MemberAccessForm({
  member,
  roles,
}: {
  member: AdminMember;
  roles: AdminRole[];
}) {
  const [state, action] = useActionState(
    updateMembershipAccessAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="membershipId" value={member.id} />
      <AuthMessage state={state} />
      <div className="grid gap-2 sm:grid-cols-3">
        <select
          name="roleId"
          defaultValue={member.roleId}
          className={selectClass}
          aria-label={`Vai trò của ${member.displayName}`}
        >
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </select>
        <select
          name="dataScope"
          defaultValue={member.dataScope}
          className={selectClass}
          aria-label={`Phạm vi dữ liệu của ${member.displayName}`}
        >
          <option value="own">Bản ghi phụ trách</option>
          <option value="team">Đội nhóm</option>
          <option value="all">Toàn công ty</option>
        </select>
        <select
          name="status"
          defaultValue={member.status === "suspended" ? "suspended" : "active"}
          className={selectClass}
          aria-label={`Trạng thái của ${member.displayName}`}
        >
          <option value="active">Đang hoạt động</option>
          <option value="suspended">Tạm đình chỉ</option>
        </select>
      </div>
      <SubmitButton
        size="sm"
        variant="outline"
        pendingLabel="Đang lưu..."
      >
        <Save className="size-4" />
        Lưu quyền
      </SubmitButton>
    </form>
  );
}
