"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { ActionResult } from "@/src/lib/errors";
import { recordAuthAudit } from "@/src/lib/audit/auth";
import {
  mapAuthError,
  slugifyWorkspaceName,
} from "@/src/lib/auth/registration";
import {
  createAuthRequestContext,
  writeAuthTelemetry,
} from "@/src/lib/auth/telemetry";
import { getApplicationUrl } from "@/src/lib/env";
import { safeInternalRedirect } from "@/src/lib/security/redirect";
import {
  consumeRateLimit,
  hashSensitiveKey,
  requestNetworkFingerprint,
} from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import {
  forgotPasswordSchema,
  signInSchema,
  signUpSchema,
  updatePasswordSchema,
} from "@/src/lib/validation/auth";

export type AuthActionState = ActionResult<{
  destination?: string;
}>;

const initialConfigurationError: AuthActionState = {
  ok: false,
  error:
    "Hệ thống xác thực chưa được kết nối. Quản trị viên cần cấu hình Supabase.",
  code: "CONFIGURATION",
};

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function fieldErrors(error: {
  flatten: () => { fieldErrors: Record<string, string[]> };
}) {
  return error.flatten().fieldErrors;
}

export async function signInAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signInSchema.safeParse({
    email: formValue(formData, "email"),
    password: formValue(formData, "password"),
    redirectTo: formValue(formData, "redirectTo"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Vui lòng kiểm tra lại thông tin đăng nhập.",
      code: "VALIDATION",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return initialConfigurationError;
  const telemetry = await createAuthRequestContext("/dang-nhap", "login");

  try {
    const networkKey = await requestNetworkFingerprint();
    await consumeRateLimit({
      bucket: "auth_signin",
      key: await hashSensitiveKey(
        `signin:${parsed.data.email}:${networkKey}`,
      ),
      limit: 10,
      windowSeconds: 15 * 60,
    });
  } catch {
    return {
      ok: false,
      error: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng chờ 15 phút.",
      code: "RATE_LIMITED",
    };
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    const failure = mapAuthError(error, "login");
    writeAuthTelemetry({
      action: telemetry.action,
      correlationId: telemetry.correlationId,
      durationMs: Math.round(performance.now() - telemetry.startedAt),
      errorCode: error.code ?? failure.code,
      result: "failure",
      route: telemetry.route,
    });
    return {
      ok: false,
      error: failure.message,
      code: "AUTH_REQUIRED",
    };
  }

  await recordAuthAudit(supabase, "login");
  writeAuthTelemetry({
    action: telemetry.action,
    correlationId: telemetry.correlationId,
    durationMs: Math.round(performance.now() - telemetry.startedAt),
    result: "success",
    route: telemetry.route,
  });
  const destination = safeInternalRedirect(parsed.data.redirectTo);
  redirect(`/hoan-tat-dang-ky?next=${encodeURIComponent(destination)}`);
}

export async function signUpAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signUpSchema.safeParse({
    fullName: formValue(formData, "fullName"),
    workspaceName: formValue(formData, "workspaceName"),
    email: formValue(formData, "email"),
    password: formValue(formData, "password"),
    confirmPassword: formValue(formData, "confirmPassword"),
    acceptedTerms: formValue(formData, "acceptedTerms"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Vui lòng kiểm tra lại thông tin đăng ký.",
      code: "VALIDATION",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const applicationUrl = getApplicationUrl();
  const supabase = await createServerSupabaseClient();
  if (!applicationUrl || !supabase) return initialConfigurationError;
  const telemetry = await createAuthRequestContext("/dang-ky", "registration");

  try {
    const networkKey = await requestNetworkFingerprint();
    await consumeRateLimit({
      bucket: "auth_signup",
      key: await hashSensitiveKey(
        `signup:${parsed.data.email}:${networkKey}`,
      ),
      limit: 5,
      windowSeconds: 60 * 60,
    });
  } catch {
    return {
      ok: false,
      error: "Đã có quá nhiều yêu cầu đăng ký. Vui lòng thử lại sau.",
      code: "RATE_LIMITED",
    };
  }

  writeAuthTelemetry({
    action: telemetry.action,
    correlationId: telemetry.correlationId,
    result: "started",
    route: telemetry.route,
  });

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
        onboarding_intent_version: 1,
        requested_workspace_name: parsed.data.workspaceName,
        requested_workspace_slug: slugifyWorkspaceName(parsed.data.workspaceName),
      },
      emailRedirectTo: `${applicationUrl}/auth/callback?next=/app`,
    },
  });

  if (error) {
    const failure = mapAuthError(error, "signup");
    writeAuthTelemetry({
      action: telemetry.action,
      correlationId: telemetry.correlationId,
      durationMs: Math.round(performance.now() - telemetry.startedAt),
      errorCode: error.code ?? failure.code,
      result: "failure",
      route: telemetry.route,
    });
    return {
      ok: false,
      error: failure.message,
      code:
        failure.code === "AUTH_RATE_LIMITED"
          ? "RATE_LIMITED"
          : error.code === "user_already_exists"
            ? "CONFLICT"
            : "INTERNAL",
    };
  }

  writeAuthTelemetry({
    action: telemetry.action,
    correlationId: telemetry.correlationId,
    durationMs: Math.round(performance.now() - telemetry.startedAt),
    result: "success",
    route: telemetry.route,
    userId: data.user?.id,
  });

  redirect(`/xac-thuc-email?email=${encodeURIComponent(parsed.data.email)}`);
}

export async function resendVerificationAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formValue(formData, "email"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: "Email không hợp lệ.",
      code: "VALIDATION",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const applicationUrl = getApplicationUrl();
  const supabase = await createServerSupabaseClient();
  if (!applicationUrl || !supabase) return initialConfigurationError;
  const telemetry = await createAuthRequestContext(
    "/xac-thuc-email",
    "verification_resend",
  );

  try {
    const networkKey = await requestNetworkFingerprint();
    await consumeRateLimit({
      bucket: "auth_signup",
      key: await hashSensitiveKey(`resend:${parsed.data.email}:${networkKey}`),
      limit: 3,
      windowSeconds: 60 * 60,
    });
  } catch {
    return {
      ok: false,
      error: "Bạn đã gửi lại quá nhiều lần. Vui lòng chờ trước khi thử lại.",
      code: "RATE_LIMITED",
    };
  }

  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: {
      emailRedirectTo: `${applicationUrl}/auth/callback?next=/app`,
    },
  });

  if (error) {
    const failure = mapAuthError(error, "resend");
    writeAuthTelemetry({
      action: telemetry.action,
      correlationId: telemetry.correlationId,
      durationMs: Math.round(performance.now() - telemetry.startedAt),
      errorCode: error.code ?? failure.code,
      result: "failure",
      route: telemetry.route,
    });
    return {
      ok: false,
      error: failure.message,
      code:
        failure.code === "AUTH_RATE_LIMITED" ? "RATE_LIMITED" : "INTERNAL",
    };
  }

  writeAuthTelemetry({
    action: telemetry.action,
    correlationId: telemetry.correlationId,
    durationMs: Math.round(performance.now() - telemetry.startedAt),
    result: "success",
    route: telemetry.route,
  });
  return {
    ok: true,
    data: {},
    message: "Yêu cầu gửi lại đã được tiếp nhận. Hãy kiểm tra Inbox và Spam.",
  };
}

export async function requestPasswordResetAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formValue(formData, "email"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Email không hợp lệ.",
      code: "VALIDATION",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const applicationUrl = getApplicationUrl();
  const supabase = await createServerSupabaseClient();
  if (!applicationUrl || !supabase) return initialConfigurationError;

  try {
    const networkKey = await requestNetworkFingerprint();
    await consumeRateLimit({
      bucket: "auth_recovery",
      key: await hashSensitiveKey(
        `reset:${parsed.data.email}:${networkKey}`,
      ),
      limit: 5,
      windowSeconds: 60 * 60,
    });
  } catch {
    return {
      ok: false,
      error: "Đã có quá nhiều yêu cầu. Vui lòng thử lại sau.",
      code: "RATE_LIMITED",
    };
  }

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${applicationUrl}/auth/callback?next=/dat-lai-mat-khau`,
  });

  if (error) {
    const failure = mapAuthError(error, "password-reset");
    return {
      ok: false,
      error: failure.message,
      code:
        failure.code === "AUTH_RATE_LIMITED" ? "RATE_LIMITED" : "INTERNAL",
    };
  }

  return {
    ok: true,
    data: {},
    message:
      "Nếu email tồn tại, hướng dẫn đặt lại mật khẩu đã được gửi. Vui lòng kiểm tra hộp thư.",
  };
}

export async function requestMagicLinkAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formValue(formData, "email"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Email không hợp lệ.",
      code: "VALIDATION",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const applicationUrl = getApplicationUrl();
  const supabase = await createServerSupabaseClient();
  if (!applicationUrl || !supabase) return initialConfigurationError;

  try {
    const networkKey = await requestNetworkFingerprint();
    await consumeRateLimit({
      bucket: "auth_magic",
      key: await hashSensitiveKey(
        `magic:${parsed.data.email}:${networkKey}`,
      ),
      limit: 5,
      windowSeconds: 60 * 60,
    });
  } catch {
    return {
      ok: false,
      error: "Đã có quá nhiều yêu cầu. Vui lòng thử lại sau.",
      code: "RATE_LIMITED",
    };
  }

  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${applicationUrl}/auth/callback?next=/app`,
    },
  });

  if (error) {
    const failure = mapAuthError(error, "magic-link");
    return {
      ok: false,
      error: failure.message,
      code:
        failure.code === "AUTH_RATE_LIMITED" ? "RATE_LIMITED" : "INTERNAL",
    };
  }

  return {
    ok: true,
    data: {},
    message:
      "Nếu tài khoản tồn tại, liên kết đăng nhập đã được gửi đến email của bạn.",
  };
}

export async function updatePasswordAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = updatePasswordSchema.safeParse({
    password: formValue(formData, "password"),
    confirmPassword: formValue(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Mật khẩu mới chưa đáp ứng yêu cầu.",
      code: "VALIDATION",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return initialConfigurationError;

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      ok: false,
      error: "Liên kết đã hết hạn hoặc không hợp lệ. Vui lòng yêu cầu lại.",
      code: "AUTH_REQUIRED",
    };
  }

  redirect("/app");
}

export async function signOutAction() {
  const supabase = await createServerSupabaseClient();
  if (supabase) {
    await recordAuthAudit(supabase, "logout");
    await supabase.auth.signOut();
  }
  const cookieStore = await cookies();
  cookieStore.delete("biocrm_active_organization");
  redirect("/dang-nhap");
}
