"use client";

import { Copy, Mail, UserPlus } from "lucide-react";
import { useActionState, useState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  inviteMemberAction,
  type InviteMemberState,
} from "@/src/server/actions/members";

const initialState: InviteMemberState = {
  ok: true,
  data: { delivered: false },
};

export function InviteMemberForm({
  teams,
}: {
  teams: Array<{ id: string; name: string }>;
}) {
  const [state, formAction] = useActionState(
    inviteMemberAction,
    initialState,
  );
  const [copied, setCopied] = useState(false);
  const errors = state.ok ? undefined : state.fieldErrors;
  const invitationUrl = state.ok ? state.data.invitationUrl : undefined;

  async function copyInvitation() {
    if (!invitationUrl) return;
    await navigator.clipboard.writeText(invitationUrl);
    setCopied(true);
  }

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <AuthMessage state={state} />
      {invitationUrl ? (
        <div className="rounded-xl border border-primary/20 bg-primary/6 p-3">
          <p className="text-xs font-semibold text-primary-strong">
            Liên kết lời mời local
          </p>
          <div className="mt-2 flex gap-2">
            <Input readOnly value={invitationUrl} className="text-xs" />
            <button
              type="button"
              onClick={copyInvitation}
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-surface text-muted hover:text-primary"
              aria-label="Sao chép liên kết lời mời"
            >
              <Copy className="size-4" />
            </button>
          </div>
          {copied ? (
            <p role="status" className="mt-1.5 text-xs text-success-strong">
              Đã sao chép.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="inviteEmail">Email nhân viên</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            id="inviteEmail"
            name="email"
            type="email"
            placeholder="nhanvien@congty.vn"
            className="pl-10"
            invalid={Boolean(errors?.email)}
            required
          />
        </div>
        <FieldError errors={errors} name="email" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="roleKey">Vai trò</Label>
          <select
            id="roleKey"
            name="roleKey"
            defaultValue="sales_representative"
            className="min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm"
          >
            <option value="admin">Quản trị viên</option>
            <option value="sales_manager">Quản lý kinh doanh</option>
            <option value="sales_representative">Nhân viên kinh doanh</option>
            <option value="accountant">Kế toán</option>
            <option value="warehouse">Kho & vận hành</option>
            <option value="viewer">Chỉ xem</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="dataScope">Phạm vi dữ liệu</Label>
          <select
            id="dataScope"
            name="dataScope"
            defaultValue="own"
            className="min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm"
          >
            <option value="own">Bản ghi phụ trách</option>
            <option value="team">Bản ghi đội nhóm</option>
            <option value="organization">Toàn công ty</option>
          </select>
        </div>
      </div>

      {teams.length ? (
        <div className="space-y-2">
          <Label htmlFor="teamId">Đội nhóm ban đầu</Label>
          <select
            id="teamId"
            name="teamId"
            className="min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm"
          >
            <option value="">Chưa gán đội nhóm</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <SubmitButton pendingLabel="Đang gửi lời mời...">
        <UserPlus className="size-4" />
        Mời thành viên
      </SubmitButton>
    </form>
  );
}
