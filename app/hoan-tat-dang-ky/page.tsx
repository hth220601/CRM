import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  createAuthRequestContext,
  writeAuthTelemetry,
} from "@/src/lib/auth/telemetry";
import { safeInternalRedirect } from "@/src/lib/security/redirect";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export const dynamic = "force-dynamic";

type ProvisioningResult = {
  onboarding_request_id: string | null;
  organization_id: string | null;
  organization_slug: string | null;
  provisioning_status:
    | "completed"
    | "expired"
    | "failed"
    | "not_required";
};

export default async function RegistrationCompletionPage({
  searchParams,
}: {
  searchParams: Promise<{ correlation?: string; next?: string }>;
}) {
  const parameters = await searchParams;
  const nextPath = safeInternalRedirect(parameters.next);
  const telemetry = await createAuthRequestContext(
    "/hoan-tat-dang-ky",
    "workspace_provisioning",
  );
  const correlationId =
    parameters.correlation?.slice(0, 200) || telemetry.correlationId;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/dang-nhap?error=configuration");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/dang-nhap?redirectTo=/hoan-tat-dang-ky");

  writeAuthTelemetry({
    action: telemetry.action,
    correlationId,
    result: "started",
    route: telemetry.route,
    userId: user.id,
  });

  const { data, error } = await supabase.rpc(
    "provision_registration_workspace",
  );
  const result = (Array.isArray(data) ? data[0] : data) as
    | ProvisioningResult
    | null;

  if (error || !result) {
    writeAuthTelemetry({
      action: telemetry.action,
      correlationId,
      durationMs: Math.round(performance.now() - telemetry.startedAt),
      errorCode: error?.code ?? "WORKSPACE_PROVISION_FAILED",
      result: "failure",
      route: telemetry.route,
      userId: user.id,
    });
    redirect("/xac-thuc-email?error=provision-failed");
  }

  if (result.provisioning_status === "expired") {
    redirect("/xac-thuc-email?error=expired-link");
  }
  if (result.provisioning_status === "failed") {
    writeAuthTelemetry({
      action: telemetry.action,
      correlationId,
      durationMs: Math.round(performance.now() - telemetry.startedAt),
      errorCode: "WORKSPACE_PROVISION_FAILED",
      onboardingRequestId: result.onboarding_request_id ?? undefined,
      result: "failure",
      route: telemetry.route,
      userId: user.id,
    });
    redirect("/xac-thuc-email?error=provision-failed");
  }

  if (result.organization_id) {
    const cookieStore = await cookies();
    cookieStore.set("biocrm_active_organization", result.organization_id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  writeAuthTelemetry({
    action: telemetry.action,
    correlationId,
    durationMs: Math.round(performance.now() - telemetry.startedAt),
    onboardingRequestId: result.onboarding_request_id ?? undefined,
    organizationId: result.organization_id ?? undefined,
    result: "success",
    route: telemetry.route,
    userId: user.id,
  });

  redirect(nextPath);
}
