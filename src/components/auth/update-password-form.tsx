"use client";

import { useActionState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { PasswordField } from "@/src/components/auth/password-field";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Label } from "@/src/components/ui/label";
import {
  updatePasswordAction,
  type AuthActionState,
} from "@/src/server/actions/auth";

const initialState: AuthActionState = { ok: true, data: {} };

export function UpdatePasswordForm() {
  const [state, formAction] = useActionState(
    updatePasswordAction,
    initialState,
  );
  const errors = state.ok ? undefined : state.fieldErrors;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <AuthMessage state={state} />
      <div className="space-y-2">
        <Label htmlFor="password">Mật khẩu mới</Label>
        <PasswordField
          id="password"
          name="password"
          autoComplete="new-password"
          placeholder="Tối thiểu 10 ký tự"
          invalid={Boolean(errors?.password)}
          required
        />
        <FieldError errors={errors} name="password" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Nhập lại mật khẩu mới</Label>
        <PasswordField
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu"
          invalid={Boolean(errors?.confirmPassword)}
          required
        />
        <FieldError errors={errors} name="confirmPassword" />
      </div>
      <SubmitButton className="w-full" size="lg" pendingLabel="Đang cập nhật...">
        Cập nhật mật khẩu
      </SubmitButton>
    </form>
  );
}

