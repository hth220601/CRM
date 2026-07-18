"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/src/lib/errors";
import { recordAuthAudit } from "@/src/lib/audit/auth";
import { getPublicEnvironment } from "@/src/lib/env";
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
    return {
      ok: false,
      error: "Email hoặc mật khẩu chưa chính xác.",
      code: "AUTH_REQUIRED",
    };
  }

  await recordAuthAudit(supabase, "login");
  redirect(safeInternalRedirect(parsed.data.redirectTo));
}

export async function signUpAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signUpSchema.safeParse({
    fullName: formValue(formData, "fullName"),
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

  const environment = getPublicEnvironment();
  const supabase = await createServerSupabaseClient();
  if (!environment || !supabase) return initialConfigurationError;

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

  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${environment.NEXT_PUBLIC_APP_URL}/auth/callback?next=/onboarding`,
    },
  });

  if (error) {
    return {
      ok: false,
      error:
        error.code === "user_already_exists"
          ? "Email này đã được đăng ký."
          : "Chưa thể tạo tài khoản. Vui lòng thử lại.",
      code: error.code === "user_already_exists" ? "CONFLICT" : "INTERNAL",
    };
  }

  return {
    ok: true,
    data: {},
    message:
      "Đã tạo tài khoản. Vui lòng kiểm tra email để xác minh trước khi đăng nhập.",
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

  const environment = getPublicEnvironment();
  const supabase = await createServerSupabaseClient();
  if (!environment || !supabase) return initialConfigurationError;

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

  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${environment.NEXT_PUBLIC_APP_URL}/auth/callback?next=/dat-lai-mat-khau`,
  });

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

  const environment = getPublicEnvironment();
  const supabase = await createServerSupabaseClient();
  if (!environment || !supabase) return initialConfigurationError;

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

  await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${environment.NEXT_PUBLIC_APP_URL}/auth/callback?next=/app`,
    },
  });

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
  redirect("/dang-nhap");
}
