"use client";

import { Building2, CheckCircle2 } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import {
  acceptInvitationAction,
  type InvitationActionState,
} from "@/src/server/actions/invitations";

const initialState: InvitationActionState = { ok: true, data: {} };

export function AcceptInvitationForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(
    acceptInvitationAction,
    initialState,
  );

  return (
    <form action={formAction} className="mt-8">
      <input type="hidden" name="token" value={token} />
      <AuthMessage state={state} />
      <div className="mt-6 rounded-2xl border border-border bg-app p-5">
        <div className="flex gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Building2 className="size-5" />
          </span>
          <div>
            <p className="font-semibold">Tham gia workspace</p>
            <p className="mt-1 text-sm leading-6 text-muted">
              BioCRM sẽ kiểm tra email đăng nhập, vai trò và thời hạn lời mời ở
              phía server trước khi cấp quyền.
            </p>
          </div>
        </div>
        <ul className="mt-5 space-y-2 text-sm text-muted">
          <li className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-success" />
            Dữ liệu được cô lập theo doanh nghiệp
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-success" />
            Quyền truy cập áp dụng ngay khi chấp nhận
          </li>
        </ul>
      </div>
      <SubmitButton className="mt-6 w-full" size="lg" pendingLabel="Đang xác minh...">
        Chấp nhận lời mời
      </SubmitButton>
    </form>
  );
}

