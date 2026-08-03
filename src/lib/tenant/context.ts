import { cache } from "react";
import { cookies } from "next/headers";
import type {
  DataScope,
  MembershipContext,
  RoleKey,
  UUID,
} from "@/src/types/crm";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export const ACTIVE_ORGANIZATION_COOKIE = "biocrm_active_organization";

const KNOWN_ROLE_KEYS = new Set<RoleKey>([
  "platform_super_admin",
  "owner",
  "admin",
  "sales_manager",
  "sales_representative",
  "accountant",
  "warehouse",
  "viewer",
]);

interface MembershipProfile {
  id?: UUID;
  display_name?: string | null;
  avatar_path?: string | null;
  timezone?: string | null;
}

interface MembershipContextRow {
  user_id: UUID;
  membership_id: UUID;
  profile: MembershipProfile | null;
  organization_id: UUID;
  organization_slug: string;
  organization_name: string;
  logo_path: string | null;
  role_id: UUID;
  role_key: string;
  role_name: string;
  data_scope: "own" | "team" | "all";
  team_ids: UUID[] | null;
  permissions: string[] | null;
}

interface OrganizationSettingsRow {
  organization_id: UUID;
  currency_code: string;
  timezone: string;
  favicon_path: string | null;
  primary_color: string;
}

export interface OrganizationMembershipOption {
  membershipId: UUID;
  organizationId: UUID;
  organizationSlug: string;
  organizationName: string;
  organizationLogoPath: string | null;
  currencyCode: string;
  timezone: string;
  faviconPath: string | null;
  primaryColor: string;
  roleId: UUID;
  roleKey: RoleKey;
  roleName: string;
  dataScope: DataScope;
}

export interface ActiveTenantContext extends MembershipContext {
  membershipId: UUID;
  roleName: string;
  currencyCode: string;
  timezone: string;
  displayName: string;
  email: string;
  avatarPath: string | null;
  organizationFaviconPath: string | null;
  organizationPrimaryColor: string;
}

export type TenantSession =
  | { status: "not_configured" }
  | { status: "unauthenticated" }
  | { status: "no_membership"; userId: UUID }
  | { status: "error"; message: string }
  | {
      status: "ready";
      context: ActiveTenantContext;
      organizations: OrganizationMembershipOption[];
    };

function normalizeRoleKey(value: string): RoleKey {
  return KNOWN_ROLE_KEYS.has(value as RoleKey)
    ? (value as RoleKey)
    : "viewer";
}

function normalizeDataScope(value: MembershipContextRow["data_scope"]): DataScope {
  return value === "all" ? "organization" : value;
}

function isValidTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the active workspace through the database's SECURITY DEFINER
 * membership-context function. That function binds every row to auth.uid() and
 * returns only active memberships. The cookie is merely a preference candidate
 * and is accepted only after matching one of those verified rows.
 */
export const resolveTenantSession = cache(async (): Promise<TenantSession> => {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { status: "not_configured" };

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return { status: "unauthenticated" };

  const contextResult = await supabase.rpc("get_my_membership_context");

  if (contextResult.error) {
    return {
      status: "error",
      message: "Không thể xác minh tư cách thành viên của tài khoản.",
    };
  }

  const contextRows = (contextResult.data ?? []) as MembershipContextRow[];
  if (contextRows.length === 0) {
    return { status: "no_membership", userId: user.id };
  }

  const verifiedContexts = contextRows.filter(
    (row) => row.user_id === user.id,
  );

  if (verifiedContexts.length === 0) {
    return { status: "no_membership", userId: user.id };
  }

  const organizationIds = verifiedContexts.map((row) => row.organization_id);
  const settingsResult = await supabase
    .from("organization_settings")
    .select(
      "organization_id, currency_code, timezone, favicon_path, primary_color",
    )
    .in("organization_id", organizationIds);

  if (settingsResult.error) {
    return {
      status: "error",
      message: "Không thể tải cấu hình doanh nghiệp đã xác thực.",
    };
  }

  const organizationSettings = (settingsResult.data ??
    []) as OrganizationSettingsRow[];
  const settingsByOrganizationId = new Map(
    organizationSettings.map((setting) => [
      setting.organization_id,
      setting,
    ]),
  );
  if (
    new Set(organizationSettings.map((setting) => setting.organization_id))
      .size !== new Set(organizationIds).size
  ) {
    return {
      status: "error",
      message: "Doanh nghiệp chưa có cấu hình tiền tệ và múi giờ hợp lệ.",
    };
  }
  const contextByOrganizationId = new Map(
    verifiedContexts.map((row) => [row.organization_id, row]),
  );

  const options: OrganizationMembershipOption[] = [];
  for (const row of verifiedContexts) {
    const settings = settingsByOrganizationId.get(row.organization_id);
    if (!settings) {
      return {
        status: "error",
        message: "Thiếu cấu hình doanh nghiệp đã được xác minh.",
      };
    }
    if (!isValidTimeZone(settings.timezone)) {
      return {
        status: "error",
        message: "Múi giờ của doanh nghiệp chưa được cấu hình hợp lệ.",
      };
    }
    options.push({
      membershipId: row.membership_id,
      organizationId: row.organization_id,
      organizationSlug: row.organization_slug,
      organizationName: row.organization_name,
      organizationLogoPath: row.logo_path,
      currencyCode: settings.currency_code,
      timezone: settings.timezone,
      faviconPath: settings.favicon_path,
      primaryColor: settings.primary_color,
      roleId: row.role_id,
      roleKey: normalizeRoleKey(row.role_key),
      roleName: row.role_name,
      dataScope: normalizeDataScope(row.data_scope),
    });
  }

  if (options.length === 0) {
    return { status: "no_membership", userId: user.id };
  }

  const cookieStore = await cookies();
  const candidateOrganizationId = cookieStore.get(
    ACTIVE_ORGANIZATION_COOKIE,
  )?.value;
  const activeOption =
    options.find(
      (option) => option.organizationId === candidateOrganizationId,
    ) ?? options[0];
  const activeContext = contextByOrganizationId.get(
    activeOption.organizationId,
  );

  if (!activeContext) {
    return {
      status: "error",
      message: "Không thể xác minh doanh nghiệp đang hoạt động.",
    };
  }

  const displayName =
    activeContext.profile?.display_name?.trim() ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "") ||
    user.email?.split("@")[0] ||
    "Thành viên";

  return {
    status: "ready",
    organizations: options,
    context: {
      userId: user.id,
      profileId: activeContext.profile?.id ?? user.id,
      membershipId: activeOption.membershipId,
      organizationId: activeOption.organizationId,
      organizationSlug: activeOption.organizationSlug,
      organizationName: activeOption.organizationName,
      organizationLogoPath: activeOption.organizationLogoPath,
      roleId: activeOption.roleId,
      roleKey: activeOption.roleKey,
      roleName: activeOption.roleName,
      dataScope: activeOption.dataScope,
      teamIds: activeContext.team_ids ?? [],
      permissions: activeContext.permissions ?? [],
      currencyCode: activeOption.currencyCode,
      timezone: activeOption.timezone,
      displayName,
      email: user.email ?? "",
      avatarPath: activeContext.profile?.avatar_path ?? null,
      organizationFaviconPath: activeOption.faviconPath,
      organizationPrimaryColor: activeOption.primaryColor,
    },
  };
});
