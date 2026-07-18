"use client";

import Link from "next/link";
import { Mail } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import type { AuthActionState } from "@/src/server/actions/auth";

const initialState: AuthActionState = { ok: true, data: {} };

export function EmailActionForm({
  action,
  submitLabel,
  pendingLabel,
}: {
  action: (
    previousState: AuthActionState,
    formData: FormData,
  ) => Promise<AuthActionState>;
  submitLabel: string;
  pendingLabel: string;
}) {
  const [state, formAction] = useActionState(action, initialState);
  const errors = state.ok ? undefined : state.fieldErrors;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <AuthMessage state={state} />
      <div className="space-y-2">
        <Label htmlFor="email">Email công việc</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ten@congty.vn"
            className="pl-10"
            invalid={Boolean(errors?.email)}
            required
          />
        </div>
        <FieldError errors={errors} name="email" />
      </div>
      <SubmitButton className="w-full" size="lg" pendingLabel={pendingLabel}>
        {submitLabel}
      </SubmitButton>
      <p className="text-center text-sm text-muted">
        <Link href="/dang-nhap" className="font-semibold text-primary hover:underline">
          Quay lại đăng nhập
        </Link>
      </p>
    </form>
  );
}

