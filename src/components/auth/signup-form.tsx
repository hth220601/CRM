"use client";

import Link from "next/link";
import { Building2, Mail, UserRound } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { PasswordField } from "@/src/components/auth/password-field";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  signUpAction,
  type AuthActionState,
} from "@/src/server/actions/auth";

const initialState: AuthActionState = { ok: true, data: {} };

export function SignupForm() {
  const [state, formAction] = useActionState(signUpAction, initialState);
  const errors = state.ok ? undefined : state.fieldErrors;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <AuthMessage state={state} />

      <div className="space-y-2">
        <Label htmlFor="fullName">Họ và tên</Label>
        <div className="relative">
          <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            id="fullName"
            name="fullName"
            autoComplete="name"
            placeholder="Nguyễn Minh Anh"
            className="pl-10"
            invalid={Boolean(errors?.fullName)}
            required
          />
        </div>
        <FieldError errors={errors} name="fullName" />
      </div>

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

      <div className="space-y-2">
        <Label htmlFor="workspaceName">Tên doanh nghiệp hoặc Workspace</Label>
        <div className="relative">
          <Building2 className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            id="workspaceName"
            name="workspaceName"
            autoComplete="organization"
            placeholder="Công ty CP Công nghệ Biosciences"
            className="pl-10"
            invalid={Boolean(errors?.workspaceName)}
            required
          />
        </div>
        <FieldError errors={errors} name="workspaceName" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="password">Mật khẩu</Label>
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
          <Label htmlFor="confirmPassword">Nhập lại mật khẩu</Label>
          <PasswordField
            id="confirmPassword"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Nhập lại"
            invalid={Boolean(errors?.confirmPassword)}
            required
          />
          <FieldError errors={errors} name="confirmPassword" />
        </div>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl py-1 text-sm leading-5 text-muted">
        <input
          type="checkbox"
          name="acceptedTerms"
          className="mt-0.5 size-4 rounded border-border accent-primary"
        />
        <span>
          Tôi đồng ý với{" "}
          <Link href="/dieu-khoan" className="font-medium text-primary hover:underline">
            điều khoản sử dụng
          </Link>{" "}
          và{" "}
          <Link href="/bao-mat" className="font-medium text-primary hover:underline">
            chính sách bảo mật
          </Link>
          .
        </span>
      </label>
      <FieldError errors={errors} name="acceptedTerms" />

      <SubmitButton className="w-full" size="lg" pendingLabel="Đang tạo tài khoản...">
        Tạo tài khoản
      </SubmitButton>

      <p className="text-center text-sm text-muted">
        Đã có tài khoản?{" "}
        <Link href="/dang-nhap" className="font-semibold text-primary hover:underline">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
