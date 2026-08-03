"use client";

import Link from "next/link";
import { MailCheck, RotateCcw } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  resendVerificationAction,
  type AuthActionState,
} from "@/src/server/actions/auth";

const initialState: AuthActionState = { ok: true, data: {} };
const RESEND_COOLDOWN_SECONDS = 60;

export function VerificationWaiting({
  initialEmail,
  externalError,
}: {
  initialEmail?: string;
  externalError?: string;
}) {
  const [state, formAction] = useActionState(
    resendVerificationAction,
    initialState,
  );
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const errors = state.ok ? undefined : state.fieldErrors;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(
      () => setCooldown((remaining) => Math.max(0, remaining - 1)),
      1_000,
    );
    return () => window.clearInterval(timer);
  }, [cooldown]);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4 rounded-2xl border border-primary/15 bg-primary-soft/35 p-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface text-primary shadow-xs">
          <MailCheck className="size-5" aria-hidden="true" />
        </span>
        <div>
          <p className="font-semibold text-foreground">Kiểm tra hộp thư của bạn</p>
          <p className="mt-1 text-sm leading-6 text-muted">
            {initialEmail ? (
              <>
                BioCRM đã tiếp nhận yêu cầu gửi email tới{" "}
                <strong className="text-foreground">{initialEmail}</strong>.
              </>
            ) : (
              "Nhập lại email đăng ký để yêu cầu một liên kết xác thực mới."
            )}
          </p>
        </div>
      </div>

      {externalError ? (
        <div role="alert" className="rounded-xl bg-danger/8 px-3.5 py-3 text-sm text-danger-strong">
          {externalError}
        </div>
      ) : null}

      <div className="space-y-2 text-sm leading-6 text-muted">
        <p>1. Mở Inbox và tìm email xác thực từ BioCRM.</p>
        <p>2. Nếu chưa thấy, kiểm tra Spam, Quảng cáo hoặc thư rác.</p>
        <p>3. Mở liên kết trên điện thoại hoặc thiết bị khác vẫn được hỗ trợ.</p>
      </div>

      <form action={formAction} className="space-y-4" noValidate>
        <AuthMessage state={state} />
        {initialEmail ? (
          <input type="hidden" name="email" value={initialEmail} />
        ) : (
          <div className="space-y-2">
            <Label htmlFor="verificationEmail">Email đăng ký</Label>
            <Input
              id="verificationEmail"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="ten@congty.vn"
              invalid={Boolean(errors?.email)}
              required
            />
            <FieldError errors={errors} name="email" />
          </div>
        )}

        <SubmitButton
          className="w-full"
          variant="outline"
          pendingLabel="Đang yêu cầu gửi lại..."
          disabled={cooldown > 0}
          onClick={() => setCooldown(RESEND_COOLDOWN_SECONDS)}
        >
          <RotateCcw aria-hidden="true" />
          {cooldown > 0
            ? `Gửi lại sau ${cooldown} giây`
            : "Gửi lại email xác thực"}
        </SubmitButton>
      </form>

      <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
        <Link href="/dang-ky" className="font-semibold text-primary hover:underline">
          Đổi email hoặc đăng ký lại
        </Link>
        <Link href="/dang-nhap" className="font-semibold text-primary hover:underline">
          Quay về đăng nhập
        </Link>
      </div>
    </div>
  );
}
