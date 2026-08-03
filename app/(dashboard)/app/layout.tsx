import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/src/components/layout/app-shell";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getShellNotifications,
  type ShellNotification,
} from "@/src/server/queries/dashboard";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const tenantSession = await resolveTenantSession();
  if (tenantSession.status !== "ready") return {};
  const faviconPath = tenantSession.context.organizationFaviconPath;
  const supabase = faviconPath ? await createServerSupabaseClient() : null;
  const faviconUrl = faviconPath
    ? supabase?.storage
        .from("tenant-branding")
        .getPublicUrl(faviconPath).data.publicUrl ?? null
    : null;
  return {
    title: tenantSession.context.organizationName,
    icons: faviconUrl
      ? { icon: faviconUrl, shortcut: faviconUrl }
      : undefined,
  };
}

export default async function AuthenticatedAppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const tenantSession = await resolveTenantSession();

  if (tenantSession.status === "not_configured") {
    redirect("/dang-nhap?reason=configuration");
  }
  if (tenantSession.status === "unauthenticated") {
    redirect("/dang-nhap?redirectTo=/app");
  }
  if (tenantSession.status === "no_membership") {
    redirect("/onboarding?reason=workspace-required");
  }
  if (tenantSession.status === "error") {
    redirect("/onboarding?reason=workspace-configuration");
  }

  let notifications: ShellNotification[] = [];
  let notificationsUnavailable = false;
  const primaryColor = /^#[0-9a-f]{6}$/i.test(
    tenantSession.context.organizationPrimaryColor,
  )
    ? tenantSession.context.organizationPrimaryColor
    : undefined;
  try {
    notifications = await getShellNotifications(tenantSession.context);
  } catch {
    notificationsUnavailable = true;
  }

  return (
    <AppShell
      context={tenantSession.context}
      organizations={tenantSession.organizations}
      notifications={notifications}
      notificationsUnavailable={notificationsUnavailable}
      primaryColor={primaryColor}
    >
      {children}
    </AppShell>
  );
}
