import type { AuthError, EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { recordAuthAudit } from "@/src/lib/audit/auth";
import { mapAuthError } from "@/src/lib/auth/registration";
import {
  createAuthRequestContext,
  writeAuthTelemetry,
} from "@/src/lib/auth/telemetry";
import { safeInternalRedirect } from "@/src/lib/security/redirect";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

function recoveryPath(error: Pick<AuthError, "code" | "status"> | null) {
  const failure = mapAuthError(error, "callback");
  const reason =
    failure.code === "AUTH_CODE_EXPIRED"
      ? "expired-link"
      : error?.code === "bad_code_verifier"
        ? "bad-code-verifier"
        : "invalid-link";
  return { failure, path: `/xac-thuc-email?error=${reason}` };
}

export async function GET(request: NextRequest) {
  const telemetry = await createAuthRequestContext(
    "/auth/callback",
    "verification_callback",
  );
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const providerErrorCode = url.searchParams.get("error_code");
  const nextPath = safeInternalRedirect(url.searchParams.get("next"));
  const supabase = await createServerSupabaseClient();

  writeAuthTelemetry({
    action: telemetry.action,
    correlationId: telemetry.correlationId,
    result: "started",
    route: telemetry.route,
  });

  if (!supabase) {
    return NextResponse.redirect(
      new URL("/dang-nhap?error=configuration", request.url),
    );
  }

  let verificationError: AuthError | null = null;

  if (providerErrorCode) {
    verificationError = {
      code: providerErrorCode,
      status: Number(url.searchParams.get("error") ?? 400) || 400,
    } as AuthError;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    verificationError = error;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    verificationError = error;
  } else {
    verificationError = {
      code: "validation_failed",
      status: 400,
    } as AuthError;
  }

  if (verificationError) {
    const recovery = recoveryPath(verificationError);
    writeAuthTelemetry({
      action: telemetry.action,
      correlationId: telemetry.correlationId,
      durationMs: Math.round(performance.now() - telemetry.startedAt),
      errorCode: verificationError.code ?? recovery.failure.code,
      result: "failure",
      route: telemetry.route,
    });
    return NextResponse.redirect(new URL(recovery.path, request.url));
  }

  const {
    data: { user },
    error: sessionError,
  } = await supabase.auth.getUser();
  if (sessionError || !user) {
    writeAuthTelemetry({
      action: telemetry.action,
      correlationId: telemetry.correlationId,
      durationMs: Math.round(performance.now() - telemetry.startedAt),
      errorCode: sessionError?.code ?? "AUTH_SESSION_FAILED",
      result: "failure",
      route: telemetry.route,
    });
    return NextResponse.redirect(
      new URL("/xac-thuc-email?error=invalid-link", request.url),
    );
  }

  await recordAuthAudit(supabase, "login");
  writeAuthTelemetry({
    action: telemetry.action,
    correlationId: telemetry.correlationId,
    durationMs: Math.round(performance.now() - telemetry.startedAt),
    result: "success",
    route: telemetry.route,
    userId: user.id,
  });

  if (nextPath === "/dat-lai-mat-khau") {
    return NextResponse.redirect(new URL(nextPath, request.url));
  }

  const completionUrl = new URL("/hoan-tat-dang-ky", request.url);
  completionUrl.searchParams.set("next", nextPath);
  completionUrl.searchParams.set("correlation", telemetry.correlationId);
  return NextResponse.redirect(completionUrl);
}
