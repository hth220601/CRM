"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  ACTIVE_ORGANIZATION_COOKIE,
  resolveTenantSession,
} from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function safeAppPath(value: string) {
  return (value === "/app" || value.startsWith("/app/")) &&
    !value.startsWith("//")
    ? value
    : "/app";
}

export async function switchOrganizationAction(formData: FormData) {
  const requestedOrganizationId = formString(formData, "organizationId");
  const returnTo = safeAppPath(formString(formData, "returnTo"));
  const tenantSession = await resolveTenantSession();

  if (tenantSession.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app");
  }

  const verifiedMembership = tenantSession.organizations.find(
    (membership) => membership.organizationId === requestedOrganizationId,
  );

  if (!verifiedMembership) {
    redirect("/app?workspace=invalid");
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_ORGANIZATION_COOKIE, verifiedMembership.organizationId, {
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  revalidatePath("/app", "layout");
  redirect(returnTo);
}

export async function markAllNotificationsReadAction() {
  const tenantSession = await resolveTenantSession();
  if (tenantSession.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app");
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    redirect("/dang-nhap?reason=configuration");
  }

  const { error } = await supabase.rpc("mark_all_notifications_read", {
    p_organization_id: tenantSession.context.organizationId,
  });

  if (error) {
    throw new Error("Không thể cập nhật trạng thái thông báo.");
  }

  revalidatePath("/app", "layout");
}

export async function markNotificationReadAction(formData: FormData) {
  const notificationId = formString(formData, "notificationId");
  const returnTo = safeAppPath(formString(formData, "returnTo"));
  if (!/^[0-9a-f-]{36}$/i.test(notificationId)) {
    redirect("/app?notification=invalid");
  }
  const tenantSession = await resolveTenantSession();
  if (tenantSession.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app");
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/dang-nhap?reason=configuration");
  const { error } = await supabase.rpc("mark_notification_read", {
    p_organization_id: tenantSession.context.organizationId,
    p_notification_id: notificationId,
  });
  if (error) throw new Error("Không thể cập nhật thông báo.");
  revalidatePath("/app", "layout");
  redirect(returnTo);
}
