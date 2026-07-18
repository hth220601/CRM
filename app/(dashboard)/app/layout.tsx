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
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { title: tenantSession.context.organizationName };
  }
  const { data: settings } = await supabase
    .from("organization_settings")
    .select("favicon_path")
    .eq("organization_id", tenantSession.context.organizationId)
    .maybeSingle();
  const faviconPath = (settings?.favicon_path as string | null) ?? null;
  const faviconUrl = faviconPath
    ? supabase.storage
        .from("tenant-branding")
        .getPublicUrl(faviconPath).data.publicUrl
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
  let primaryColor: string | undefined;
  try {
    notifications = await getShellNotifications(tenantSession.context);
  } catch {
    notificationsUnavailable = true;
  }
  try {
    const supabase = await createServerSupabaseClient();
    const { data: branding } = supabase
      ? await supabase
          .from("organization_settings")
          .select("primary_color")
          .eq("organization_id", tenantSession.context.organizationId)
          .maybeSingle()
      : { data: null };
    if (
      typeof branding?.primary_color === "string" &&
      /^#[0-9a-f]{6}$/i.test(branding.primary_color)
    ) {
      primaryColor = branding.primary_color;
    }
  } catch {
    primaryColor = undefined;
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
