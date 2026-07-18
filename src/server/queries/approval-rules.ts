import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export interface ApprovalRuleStep {
  id: string;
  stepNumber: number;
  approverType: "role" | "membership";
  approverId: string;
  approverName: string;
  requiredApprovals: number;
}

export interface ApprovalRule {
  id: string;
  name: string;
  minimumDiscountPercentage: number | null;
  maximumMarginPercentage: number | null;
  minimumTotal: number | null;
  currencyCode: string | null;
  priority: number;
  isActive: boolean;
  pendingRequestCount: number;
  steps: ApprovalRuleStep[];
}

export interface ApprovalRoleOption {
  id: string;
  name: string;
  key: string;
  activeApproverCount: number;
}

export interface ApprovalMemberOption {
  id: string;
  name: string;
  roleName: string;
}

export interface ApprovalConfigurationData {
  rules: ApprovalRule[];
  roles: ApprovalRoleOption[];
  members: ApprovalMemberOption[];
  defaultCurrencyCode: string;
}

function numericOrNull(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export async function getQuotationApprovalConfiguration(
  context: ActiveTenantContext,
): Promise<ApprovalConfigurationData> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase chưa được cấu hình.");
  }

  const [
    rulesResult,
    stepsResult,
    rolesResult,
    membershipsResult,
    permissionResult,
    settingsResult,
    pendingResult,
  ] = await Promise.all([
    supabase
      .from("approval_rules")
      .select(
        "id, name, minimum_discount_percentage, maximum_margin_percentage, minimum_total, currency_code, priority, is_active",
      )
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("priority", { ascending: false })
      .order("created_at"),
    supabase
      .from("approval_rule_steps")
      .select(
        "id, approval_rule_id, step_number, approver_role_id, approver_membership_id, required_approvals",
      )
      .eq("organization_id", context.organizationId)
      .order("step_number"),
    supabase
      .from("roles")
      .select("id, key, name")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name"),
    supabase
      .from("memberships")
      .select("id, user_id, role_id")
      .eq("organization_id", context.organizationId)
      .eq("status", "active"),
    supabase
      .from("role_permissions")
      .select("role_id, permissions!inner(key)")
      .eq("organization_id", context.organizationId)
      .eq("permissions.key", "quotations.approve"),
    supabase
      .from("organization_settings")
      .select("currency_code")
      .eq("organization_id", context.organizationId)
      .single(),
    supabase
      .from("approval_requests")
      .select("approval_rule_id")
      .eq("organization_id", context.organizationId)
      .eq("status", "pending"),
  ]);

  const firstError = [
    rulesResult.error,
    stepsResult.error,
    rolesResult.error,
    membershipsResult.error,
    permissionResult.error,
    settingsResult.error,
    pendingResult.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải quy trình duyệt: ${firstError.message}`);
  }

  const memberships = membershipsResult.data ?? [];
  const userIds = memberships.map((membership) => membership.user_id as string);
  const profilesResult =
    userIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, display_name")
          .in("id", userIds)
      : { data: [], error: null };
  if (profilesResult.error) {
    throw new Error(`Không thể tải người duyệt: ${profilesResult.error.message}`);
  }

  const approverRoleIds = new Set(
    (permissionResult.data ?? []).map((row) => row.role_id as string),
  );
  const roleRows = rolesResult.data ?? [];
  const roleById = new Map(
    roleRows.map((role) => [
      role.id as string,
      { name: role.name as string, key: role.key as string },
    ]),
  );
  const profileById = new Map(
    (profilesResult.data ?? []).map((profile) => [
      profile.id as string,
      (profile.display_name as string | null) || "Thành viên",
    ]),
  );
  const activeCountByRole = new Map<string, number>();
  for (const membership of memberships) {
    const roleId = membership.role_id as string;
    activeCountByRole.set(roleId, (activeCountByRole.get(roleId) ?? 0) + 1);
  }

  const roles: ApprovalRoleOption[] = roleRows
    .filter(
      (role) =>
        approverRoleIds.has(role.id as string) &&
        (activeCountByRole.get(role.id as string) ?? 0) > 0,
    )
    .map((role) => ({
      id: role.id as string,
      name: role.name as string,
      key: role.key as string,
      activeApproverCount: activeCountByRole.get(role.id as string) ?? 0,
    }));

  const members: ApprovalMemberOption[] = memberships
    .filter(
      (membership) =>
        approverRoleIds.has(membership.role_id as string) &&
        roleById.has(membership.role_id as string),
    )
    .map((membership) => ({
      id: membership.id as string,
      name:
        profileById.get(membership.user_id as string) ?? "Thành viên chưa đặt tên",
      roleName:
        roleById.get(membership.role_id as string)?.name ?? "Vai trò chưa xác định",
    }))
    .sort((left, right) => left.name.localeCompare(right.name, "vi"));

  const memberById = new Map(members.map((member) => [member.id, member]));
  const pendingCountByRule = new Map<string, number>();
  for (const request of pendingResult.data ?? []) {
    const ruleId = request.approval_rule_id as string | null;
    if (ruleId) {
      pendingCountByRule.set(ruleId, (pendingCountByRule.get(ruleId) ?? 0) + 1);
    }
  }
  const stepsByRule = new Map<string, ApprovalRuleStep[]>();
  for (const step of stepsResult.data ?? []) {
    const ruleId = step.approval_rule_id as string;
    const roleId = (step.approver_role_id as string | null) ?? null;
    const membershipId =
      (step.approver_membership_id as string | null) ?? null;
    const approverType = roleId ? "role" : "membership";
    const approverId = roleId ?? membershipId ?? "";
    const approverName = roleId
      ? roleById.get(roleId)?.name ?? "Vai trò không còn tồn tại"
      : memberById.get(approverId)?.name ?? "Thành viên không còn hoạt động";
    const mapped: ApprovalRuleStep = {
      id: step.id as string,
      stepNumber: Number(step.step_number),
      approverType,
      approverId,
      approverName,
      requiredApprovals: Number(step.required_approvals),
    };
    const current = stepsByRule.get(ruleId) ?? [];
    current.push(mapped);
    stepsByRule.set(ruleId, current);
  }

  const rules: ApprovalRule[] = (rulesResult.data ?? []).map((rule) => ({
    id: rule.id as string,
    name: rule.name as string,
    minimumDiscountPercentage: numericOrNull(
      rule.minimum_discount_percentage,
    ),
    maximumMarginPercentage: numericOrNull(rule.maximum_margin_percentage),
    minimumTotal: numericOrNull(rule.minimum_total),
    currencyCode: (rule.currency_code as string | null) ?? null,
    priority: Number(rule.priority),
    isActive: Boolean(rule.is_active),
    pendingRequestCount: pendingCountByRule.get(rule.id as string) ?? 0,
    steps: stepsByRule.get(rule.id as string) ?? [],
  }));

  return {
    rules,
    roles,
    members,
    defaultCurrencyCode:
      (settingsResult.data?.currency_code as string | null | undefined) ??
      "VND",
  };
}
