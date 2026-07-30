import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export interface OrganizationSettingsData {
  organizationId: string;
  organizationName: string;
  legalName: string | null;
  industry: string | null;
  status: string;
  workspaceName: string;
  logoPath: string | null;
  faviconPath: string | null;
  primaryColor: string;
  address: {
    line1?: string;
    line2?: string;
    province?: string;
    country?: string;
  };
  taxId: string | null;
  email: string | null;
  phone: string | null;
  customerCodePrefix: string;
  quotationCodePrefix: string;
  orderCodePrefix: string;
  locale: string;
  currencyCode: string;
  timezone: string;
  defaultVatRate: string;
  requireTaxCodeForBusiness: boolean;
  requireTaxCodeForIndividual: boolean;
  pdfTemplateKey: string;
  emailSenderName: string | null;
}

export interface AdminRole {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
}

export interface AdminTeam {
  id: string;
  code: string;
  name: string;
  departmentId: string | null;
  memberIds: string[];
}

export interface AdminMember {
  id: string;
  userId: string;
  displayName: string;
  roleId: string;
  roleName: string;
  roleKey: string;
  dataScope: "own" | "team" | "all";
  status: string;
  title: string | null;
  joinedAt: string | null;
  teamNames: string[];
}

export interface PendingInvitation {
  id: string;
  email: string;
  roleName: string;
  dataScope: string;
  status: string;
  expiresAt: string;
}

export interface MemberAdministrationData {
  members: AdminMember[];
  roles: AdminRole[];
  teams: AdminTeam[];
  invitations: PendingInvitation[];
}

export interface PermissionAdministrationData {
  roles: Array<
    AdminRole & {
      permissionKeys: string[];
    }
  >;
  permissions: Array<{
    id: string;
    key: string;
    name: string;
    description: string | null;
  }>;
}

export interface SubscriptionAdministrationData {
  plan: {
    key: string;
    name: string;
    description: string | null;
  } | null;
  subscription: {
    status: string;
    provider: string;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    canOpenPortal: boolean;
  } | null;
  entitlements: Array<{
    key: string;
    enabled: boolean;
    limit: number | null;
  }>;
  usage: Array<{
    metricKey: string;
    quantity: number;
    hardLimit: number | null;
    period: string;
  }>;
  featureFlags: Array<{
    key: string;
    enabled: boolean;
  }>;
}

export interface BillingPlanOption {
  key: string;
  name: string;
  description: string | null;
  entitlements: Array<{
    key: string;
    enabled: boolean;
    limit: number | null;
  }>;
}

export interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorName: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

async function configuredClient() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase chưa được cấu hình cho khu vực quản trị.");
  }
  return supabase;
}

export async function getOrganizationSettings(
  context: ActiveTenantContext,
): Promise<OrganizationSettingsData> {
  const supabase = await configuredClient();
  const [organizationResult, settingsResult] = await Promise.all([
    supabase
      .from("organizations")
      .select("id, name, legal_name, industry, status")
      .eq("id", context.organizationId)
      .single(),
    supabase
      .from("organization_settings")
      .select(
        "organization_id, workspace_name, logo_path, favicon_path, primary_color, address, tax_id, email, phone, customer_code_prefix, quotation_code_prefix, order_code_prefix, locale, currency_code, timezone, default_vat_rate, require_tax_code_for_business_customer, require_tax_code_for_individual_customer, pdf_template_key, email_sender_name",
      )
      .eq("organization_id", context.organizationId)
      .single(),
  ]);

  if (organizationResult.error || settingsResult.error) {
    throw new Error(
      `Không thể tải cấu hình doanh nghiệp: ${
        organizationResult.error?.message ?? settingsResult.error?.message
      }`,
    );
  }

  const organization = organizationResult.data;
  const settings = settingsResult.data;
  const address =
    settings.address &&
    typeof settings.address === "object" &&
    !Array.isArray(settings.address)
      ? (settings.address as OrganizationSettingsData["address"])
      : {};

  return {
    organizationId: organization.id as string,
    organizationName: organization.name as string,
    legalName: (organization.legal_name as string | null) ?? null,
    industry: (organization.industry as string | null) ?? null,
    status: organization.status as string,
    workspaceName: settings.workspace_name as string,
    logoPath: (settings.logo_path as string | null) ?? null,
    faviconPath: (settings.favicon_path as string | null) ?? null,
    primaryColor: settings.primary_color as string,
    address,
    taxId: (settings.tax_id as string | null) ?? null,
    email: (settings.email as string | null) ?? null,
    phone: (settings.phone as string | null) ?? null,
    customerCodePrefix: settings.customer_code_prefix as string,
    quotationCodePrefix: settings.quotation_code_prefix as string,
    orderCodePrefix: settings.order_code_prefix as string,
    locale: settings.locale as string,
    currencyCode: settings.currency_code as string,
    timezone: settings.timezone as string,
    defaultVatRate: String(settings.default_vat_rate ?? "0"),
    requireTaxCodeForBusiness:
      settings.require_tax_code_for_business_customer !== false,
    requireTaxCodeForIndividual:
      settings.require_tax_code_for_individual_customer === true,
    pdfTemplateKey: settings.pdf_template_key as string,
    emailSenderName: (settings.email_sender_name as string | null) ?? null,
  };
}

export async function getMemberAdministration(
  context: ActiveTenantContext,
): Promise<MemberAdministrationData> {
  const supabase = await configuredClient();
  const [membershipsResult, rolesResult, teamsResult, teamMembersResult, invitesResult] =
    await Promise.all([
      supabase
        .from("memberships")
        .select(
          "id, user_id, role_id, data_scope, status, title, joined_at, created_at",
        )
        .eq("organization_id", context.organizationId)
        .order("created_at"),
      supabase
        .from("roles")
        .select("id, key, name, description, is_system")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .order("name"),
      supabase
        .from("teams")
        .select("id, code, name, department_id")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .order("name"),
      supabase
        .from("team_members")
        .select("team_id, membership_id")
        .eq("organization_id", context.organizationId),
      supabase
        .from("invitations")
        .select("id, email, role_id, data_scope, status, expires_at")
        .eq("organization_id", context.organizationId)
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);

  const firstError = [
    membershipsResult.error,
    rolesResult.error,
    teamsResult.error,
    teamMembersResult.error,
    invitesResult.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải thành viên: ${firstError.message}`);
  }

  const memberships = membershipsResult.data ?? [];
  const userIds = memberships.map((row) => row.user_id as string);
  const profilesResult =
    userIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, display_name")
          .in("id", userIds)
      : { data: [], error: null };

  if (profilesResult.error) {
    throw new Error(
      `Không thể tải hồ sơ thành viên: ${profilesResult.error.message}`,
    );
  }

  const roles: AdminRole[] = (rolesResult.data ?? []).map((row) => ({
    id: row.id as string,
    key: row.key as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    isSystem: Boolean(row.is_system),
  }));
  const roleById = new Map(roles.map((role) => [role.id, role]));
  const profileById = new Map(
    (profilesResult.data ?? []).map((profile) => [
      profile.id as string,
      (profile.display_name as string | null) || "Thành viên",
    ]),
  );

  const rawTeams = teamsResult.data ?? [];
  const teamNameById = new Map(
    rawTeams.map((team) => [team.id as string, team.name as string]),
  );
  const teamIdsByMembership = new Map<string, string[]>();
  for (const link of teamMembersResult.data ?? []) {
    const membershipId = link.membership_id as string;
    const current = teamIdsByMembership.get(membershipId) ?? [];
    current.push(link.team_id as string);
    teamIdsByMembership.set(membershipId, current);
  }

  const teams: AdminTeam[] = rawTeams.map((team) => ({
    id: team.id as string,
    code: team.code as string,
    name: team.name as string,
    departmentId: (team.department_id as string | null) ?? null,
    memberIds: (teamMembersResult.data ?? [])
      .filter((link) => link.team_id === team.id)
      .map((link) => link.membership_id as string),
  }));

  const members: AdminMember[] = memberships.map((membership) => {
    const role = roleById.get(membership.role_id as string);
    const membershipTeamIds =
      teamIdsByMembership.get(membership.id as string) ?? [];
    return {
      id: membership.id as string,
      userId: membership.user_id as string,
      displayName:
        profileById.get(membership.user_id as string) ?? "Thành viên",
      roleId: membership.role_id as string,
      roleName: role?.name ?? "Chưa xác định",
      roleKey: role?.key ?? "viewer",
      dataScope: membership.data_scope as AdminMember["dataScope"],
      status: membership.status as string,
      title: (membership.title as string | null) ?? null,
      joinedAt:
        (membership.joined_at as string | null) ??
        (membership.created_at as string),
      teamNames: membershipTeamIds.flatMap((id) => {
        const name = teamNameById.get(id);
        return name ? [name] : [];
      }),
    };
  });

  const invitations: PendingInvitation[] = (invitesResult.data ?? []).map(
    (invitation) => ({
      id: invitation.id as string,
      email: invitation.email as string,
      roleName:
        roleById.get(invitation.role_id as string)?.name ?? "Chưa xác định",
      dataScope: invitation.data_scope as string,
      status: invitation.status as string,
      expiresAt: invitation.expires_at as string,
    }),
  );

  return { members, roles, teams, invitations };
}

export async function getPermissionAdministration(
  context: ActiveTenantContext,
): Promise<PermissionAdministrationData> {
  const supabase = await configuredClient();
  const [rolesResult, permissionsResult, linksResult] = await Promise.all([
    supabase
      .from("roles")
      .select("id, key, name, description, is_system")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name"),
    supabase
      .from("permissions")
      .select("id, key, name, description")
      .order("key"),
    supabase
      .from("role_permissions")
      .select("role_id, permission_id")
      .eq("organization_id", context.organizationId),
  ]);

  const firstError = [
    rolesResult.error,
    permissionsResult.error,
    linksResult.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải phân quyền: ${firstError.message}`);
  }

  const permissions = (permissionsResult.data ?? []).map((row) => ({
    id: row.id as string,
    key: row.key as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
  }));
  const permissionKeyById = new Map(
    permissions.map((permission) => [permission.id, permission.key]),
  );

  return {
    permissions,
    roles: (rolesResult.data ?? []).map((role) => ({
      id: role.id as string,
      key: role.key as string,
      name: role.name as string,
      description: (role.description as string | null) ?? null,
      isSystem: Boolean(role.is_system),
      permissionKeys: (linksResult.data ?? []).flatMap((link) => {
        if (link.role_id !== role.id) return [];
        const permissionKey = permissionKeyById.get(
          link.permission_id as string,
        );
        return permissionKey ? [permissionKey] : [];
      }),
    })),
  };
}

export async function getSubscriptionAdministration(
  context: ActiveTenantContext,
): Promise<SubscriptionAdministrationData> {
  const supabase = await configuredClient();
  const [subscriptionResult, limitsResult, countersResult, flagsResult] =
    await Promise.all([
      supabase
        .from("subscriptions")
        .select(
          "plan_id, status, provider, provider_customer_id, trial_ends_at, current_period_end, cancel_at_period_end",
        )
        .eq("organization_id", context.organizationId)
        .in("status", ["trialing", "active", "past_due", "paused"])
        .maybeSingle(),
      supabase
        .from("usage_limits")
        .select("metric_key, hard_limit, period")
        .eq("organization_id", context.organizationId),
      supabase
        .from("usage_counters")
        .select("metric_key, quantity, period_start")
        .eq("organization_id", context.organizationId)
        .order("period_start", { ascending: false }),
      supabase
        .from("feature_flags")
        .select("key, enabled")
        .eq("organization_id", context.organizationId)
        .order("key"),
    ]);

  const firstError = [
    subscriptionResult.error,
    limitsResult.error,
    countersResult.error,
    flagsResult.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải gói dịch vụ: ${firstError.message}`);
  }

  const rawSubscription = subscriptionResult.data;
  let plan: SubscriptionAdministrationData["plan"] = null;
  let entitlements: SubscriptionAdministrationData["entitlements"] = [];
  if (rawSubscription?.plan_id) {
    const [planResult, entitlementsResult] = await Promise.all([
      supabase
        .from("plans")
        .select("key, name, description")
        .eq("id", rawSubscription.plan_id)
        .single(),
      supabase
        .from("plan_entitlements")
        .select("entitlement_key, enabled, limit_value")
        .eq("plan_id", rawSubscription.plan_id)
        .order("entitlement_key"),
    ]);
    if (planResult.error || entitlementsResult.error) {
      throw new Error(
        `Không thể tải quyền lợi gói: ${
          planResult.error?.message ?? entitlementsResult.error?.message
        }`,
      );
    }
    plan = {
      key: planResult.data.key as string,
      name: planResult.data.name as string,
      description: (planResult.data.description as string | null) ?? null,
    };
    entitlements = (entitlementsResult.data ?? []).map((row) => ({
      key: row.entitlement_key as string,
      enabled: Boolean(row.enabled),
      limit:
        row.limit_value === null || row.limit_value === undefined
          ? null
          : Number(row.limit_value),
    }));
  }

  const latestCounter = new Map<string, number>();
  for (const counter of countersResult.data ?? []) {
    const key = counter.metric_key as string;
    if (!latestCounter.has(key)) {
      latestCounter.set(key, Number(counter.quantity ?? 0));
    }
  }

  const configuredLimits = new Map(
    (limitsResult.data ?? []).map((limit) => [
      limit.metric_key as string,
      {
        hardLimit:
          limit.hard_limit === null || limit.hard_limit === undefined
            ? null
            : Number(limit.hard_limit),
        period: limit.period as string,
      },
    ]),
  );
  const usageMetricKeys = new Set([
    "users",
    "customers",
    "storage_bytes",
    "ai_requests",
  ]);
  const effectiveUsageLimits = new Map(configuredLimits);
  for (const entitlement of entitlements) {
    if (
      entitlement.enabled &&
      usageMetricKeys.has(entitlement.key) &&
      !effectiveUsageLimits.has(entitlement.key)
    ) {
      effectiveUsageLimits.set(entitlement.key, {
        hardLimit: entitlement.limit,
        period:
          entitlement.key === "ai_requests" ? "month" : "lifetime",
      });
    }
  }

  return {
    plan,
    subscription: rawSubscription
      ? {
          status: rawSubscription.status as string,
          provider: rawSubscription.provider as string,
          trialEndsAt:
            (rawSubscription.trial_ends_at as string | null) ?? null,
          currentPeriodEnd:
            (rawSubscription.current_period_end as string | null) ?? null,
          cancelAtPeriodEnd: Boolean(rawSubscription.cancel_at_period_end),
          canOpenPortal:
            rawSubscription.provider === "stripe" &&
            typeof rawSubscription.provider_customer_id === "string",
        }
      : null,
    entitlements,
    usage: Array.from(effectiveUsageLimits, ([metricKey, limit]) => ({
      metricKey,
      quantity: latestCounter.get(metricKey) ?? 0,
      hardLimit: limit.hardLimit,
      period: limit.period,
    })),
    featureFlags: (flagsResult.data ?? []).map((flag) => ({
      key: flag.key as string,
      enabled: Boolean(flag.enabled),
    })),
  };
}

export async function getPublicBillingPlans(): Promise<BillingPlanOption[]> {
  const supabase = await configuredClient();
  const plansResult = await supabase
    .from("plans")
    .select("id, key, name, description, sort_order")
    .eq("is_active", true)
    .eq("is_public", true)
    .neq("key", "free_trial")
    .order("sort_order");
  if (plansResult.error) {
    throw new Error(
      `Không thể tải danh sách gói: ${plansResult.error.message}`,
    );
  }
  const planIds = (plansResult.data ?? []).map((plan) => plan.id as string);
  const entitlementsResult =
    planIds.length === 0
      ? { data: [], error: null }
      : await supabase
          .from("plan_entitlements")
          .select("plan_id, entitlement_key, enabled, limit_value")
          .in("plan_id", planIds)
          .order("entitlement_key");
  if (entitlementsResult.error) {
    throw new Error(
      `Không thể tải quyền lợi gói: ${entitlementsResult.error.message}`,
    );
  }
  return (plansResult.data ?? []).map((plan) => ({
    key: plan.key as string,
    name: plan.name as string,
    description: (plan.description as string | null) ?? null,
    entitlements: (entitlementsResult.data ?? []).flatMap((entitlement) =>
      entitlement.plan_id === plan.id
        ? [
            {
              key: entitlement.entitlement_key as string,
              enabled: Boolean(entitlement.enabled),
              limit:
                entitlement.limit_value === null ||
                entitlement.limit_value === undefined
                  ? null
                  : Number(entitlement.limit_value),
            },
          ]
        : [],
    ),
  }));
}

export async function getAuditEntries(
  context: ActiveTenantContext,
  limit = 100,
): Promise<AuditEntry[]> {
  const supabase = await configuredClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select(
      "id, actor_user_id, action, entity_type, entity_id, metadata, created_at",
    )
    .eq("organization_id", context.organizationId)
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200));

  if (error) {
    throw new Error(`Không thể tải nhật ký kiểm toán: ${error.message}`);
  }

  const actorIds = [
    ...new Set(
      (data ?? []).flatMap((row) =>
        typeof row.actor_user_id === "string" ? [row.actor_user_id] : [],
      ),
    ),
  ];
  const profilesResult =
    actorIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, display_name")
          .in("id", actorIds)
      : { data: [], error: null };
  if (profilesResult.error) {
    throw new Error(
      `Không thể tải người thực hiện: ${profilesResult.error.message}`,
    );
  }
  const actorNameById = new Map(
    (profilesResult.data ?? []).map((profile) => [
      profile.id as string,
      (profile.display_name as string | null) ?? "Thành viên",
    ]),
  );

  return (data ?? []).map((row) => ({
    id: row.id as string,
    action: row.action as string,
    entityType: row.entity_type as string,
    entityId: (row.entity_id as string | null) ?? null,
    actorName:
      actorNameById.get(row.actor_user_id as string) ?? "Hệ thống",
    metadata:
      row.metadata &&
      typeof row.metadata === "object" &&
      !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {},
    createdAt: row.created_at as string,
  }));
}
