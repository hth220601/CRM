import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export interface PlatformTenant {
  organizationId: string;
  name: string;
  slug: string;
  status: string;
  createdAt: string;
  trialEndsAt: string | null;
  planName: string | null;
  subscriptionStatus: string | null;
  activeUserCount: number;
  customerCount: number;
  storageBytes: number;
}

interface PlatformTenantRow {
  organization_id: string;
  organization_slug: string;
  organization_name: string;
  organization_status: string;
  organization_created_at: string;
  trial_ends_at: string | null;
  plan_key: string | null;
  plan_name: string | null;
  subscription_status: string | null;
  active_user_count: number | string;
  usage_aggregates: Record<string, unknown> | null;
}

export async function resolvePlatformAdministrator() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { status: "not_configured" as const };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "unauthenticated" as const };

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name, platform_role")
    .eq("id", user.id)
    .single();
  if (error || profile?.platform_role !== "super_admin") {
    return { status: "forbidden" as const };
  }
  return {
    status: "ready" as const,
    userId: user.id,
    email: user.email ?? "",
    displayName:
      (profile.display_name as string | null) ??
      user.email?.split("@")[0] ??
      "Platform Admin",
    supabase,
  };
}

export async function getPlatformTenants(): Promise<PlatformTenant[]> {
  const admin = await resolvePlatformAdministrator();
  if (admin.status !== "ready") {
    throw new Error("Tài khoản không có quyền Platform Super Admin.");
  }
  const { data, error } = await admin.supabase.rpc("get_platform_tenants", {
    p_limit: 100,
    p_offset: 0,
  });
  if (error) {
    throw new Error(`Không thể tải danh sách tenant: ${error.message}`);
  }
  return ((data ?? []) as PlatformTenantRow[]).map((row) => ({
    organizationId: row.organization_id,
    name: row.organization_name,
    slug: row.organization_slug,
    status: row.organization_status,
    createdAt: row.organization_created_at,
    trialEndsAt: row.trial_ends_at,
    planName: row.plan_name,
    subscriptionStatus: row.subscription_status,
    activeUserCount: Number(row.active_user_count ?? 0),
    customerCount: Number(
      row.usage_aggregates?.customers ??
        row.usage_aggregates?.customer_count ??
        0,
    ),
    storageBytes: Number(
      row.usage_aggregates?.storage_bytes ??
        row.usage_aggregates?.file_storage_bytes ??
        0,
    ),
  }));
}
