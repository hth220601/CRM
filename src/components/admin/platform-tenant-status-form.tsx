"use client";

import { Save } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import {
  setPlatformTenantStatusAction,
  type PlatformActionState,
} from "@/src/server/actions/platform";

const initialState: PlatformActionState = { ok: true, data: {} };

export function PlatformTenantStatusForm({
  organizationId,
  currentStatus,
}: {
  organizationId: string;
  currentStatus: string;
}) {
  const [state, action] = useActionState(
    setPlatformTenantStatusAction,
    initialState,
  );
  const errors = state.ok ? undefined : state.fieldErrors;

  return (
    <form action={action} className="min-w-72 space-y-2">
      <input type="hidden" name="organizationId" value={organizationId} />
      <AuthMessage state={state} />
      <div className="flex gap-2">
        <select
          name="status"
          defaultValue={currentStatus}
          aria-label="Trạng thái tenant"
          className="min-h-9 flex-1 rounded-lg border border-border bg-surface px-2 text-xs"
        >
          <option value="active">Hoạt động</option>
          <option value="suspended">Tạm khóa</option>
          <option value="closed">Đã đóng</option>
        </select>
        <SubmitButton size="sm" pendingLabel="Lưu...">
          <Save className="size-3.5" />
          Lưu
        </SubmitButton>
      </div>
      <Input
        name="reason"
        placeholder="Lý do (bắt buộc khi tạm khóa)"
        className="min-h-9 text-xs"
        invalid={Boolean(errors?.reason)}
      />
      <FieldError errors={errors} name="reason" />
    </form>
  );
}
