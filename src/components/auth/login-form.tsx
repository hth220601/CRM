"use client";

import Link from "next/link";
import { LockKeyhole, Mail } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { PasswordField } from "@/src/components/auth/password-field";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  signInAction,
  type AuthActionState,
} from "@/src/server/actions/auth";

const initialState: AuthActionState = {
  ok: true,
  data: {},
};

export function LoginForm({
  redirectTo,
  externalError,
}: {
  redirectTo?: string;
  externalError?: string;
}) {
  const [state, formAction] = useActionState(signInAction, initialState);
  const errors = state.ok ? undefined : state.fieldErrors;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Link href="/demo" prefetch={false} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/20 bg-primary-soft px-4 py-3 text-sm font-semibold text-primary-strong transition hover:border-primary focus-visible:ring-2 focus-visible:ring-primary">
        Trải nghiệm BioCRM không cần đăng nhập →
      </Link>
      <input type="hidden" name="redirectTo" value={redirectTo ?? "/app"} />

      {externalError ? (
        <div role="alert" className="rounded-xl bg-danger/8 px-3.5 py-3 text-sm text-danger-strong">
          {externalError}
        </div>
      ) : null}
      <AuthMessage state={state} />
      {!state.ok && state.error.includes("chưa được xác thực") ? (
        <Link
          href="/xac-thuc-email"
          className="block text-sm font-semibold text-primary hover:underline"
        >
          Gửi lại email xác thực
        </Link>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="email">Email công việc</Label>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <Input
            id="email"
            name="email"
            type="email"
            autoFocus
            autoComplete="email"
            inputMode="email"
            placeholder="ten@congty.vn"
            className="pl-10"
            invalid={Boolean(errors?.email)}
            required
          />
        </div>
        <FieldError errors={errors} name="email" />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="password">Mật khẩu</Label>
          <Link
            href="/quen-mat-khau"
            className="text-xs font-semibold text-primary hover:text-primary-strong hover:underline"
          >
            Quên mật khẩu?
          </Link>
        </div>
        <div className="relative">
          <LockKeyhole
            className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <PasswordField
            id="password"
            name="password"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            className="pl-10"
            invalid={Boolean(errors?.password)}
            required
          />
        </div>
        <FieldError errors={errors} name="password" />
      </div>

      <SubmitButton className="w-full" size="lg" pendingLabel="Đang đăng nhập...">
        Đăng nhập
      </SubmitButton>

      <div className="relative py-1 text-center">
        <span className="absolute inset-x-0 top-1/2 border-t border-border" />
        <span className="relative bg-app px-3 text-xs text-muted">
          hoặc đăng nhập không cần mật khẩu
        </span>
      </div>

      <Link
        href="/magic-link"
        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-xs outline-none transition hover:border-primary/30 hover:bg-primary-soft/30 focus-visible:ring-3 focus-visible:ring-primary/20"
      >
        Gửi magic link qua email
      </Link>

      <p className="text-center text-sm text-muted">
        Chưa có tài khoản?{" "}
        <Link
          href="/dang-ky"
          className="font-semibold text-primary hover:text-primary-strong hover:underline"
        >
          Tạo workspace mới
        </Link>
      </p>
    </form>
  );
}
