import { getServerEnvironment } from "@/src/lib/env";
import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import {
  type AiAnalysisInput,
  type AiCustomerContext,
  type AiDashboardContext,
  type AiFeature,
  type AiInactiveCustomer,
  type AiPipelineContext,
} from "@/src/server/services/ai/provider";
import { getDashboardData } from "@/src/server/queries/dashboard";

export interface AiCustomerOption {
  id: string;
  code: string;
  name: string;
}

export interface AiRunHistory {
  id: string;
  feature: string;
  provider: string | null;
  model: string | null;
  status: string;
  createdAt: string;
  responseExcerpt: string | null;
}

export interface AiPageData {
  serverEnabled: boolean;
  provider: string;
  model: string | null;
  tenantEnabled: boolean;
  customers: AiCustomerOption[];
  history: AiRunHistory[];
}

interface StageRelation {
  name?: string;
  stage_type?: string;
}

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function numeric(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function monthRange() {
  const now = new Date();
  const from = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const to = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0),
  );
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

async function client() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase chưa được cấu hình cho trợ lý AI.");
  }
  return supabase;
}

export async function getAiPageData(
  context: ActiveTenantContext,
): Promise<AiPageData> {
  const supabase = await client();
  const environment = getServerEnvironment();
  const [flagResult, customersResult, historyResult] = await Promise.all([
    supabase.rpc("is_feature_enabled", {
      p_organization_id: context.organizationId,
      p_feature_key: "ai",
    }),
    supabase
      .from("customers")
      .select("id, code, name")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("ai_runs")
      .select(
        "id, feature_key, provider_key, model_key, status, redacted_response_summary, started_at",
      )
      .eq("organization_id", context.organizationId)
      .eq("user_id", context.userId)
      .order("started_at", { ascending: false })
      .limit(12),
  ]);

  if (flagResult.error || customersResult.error || historyResult.error) {
    throw new Error(
      `Không thể tải trợ lý AI: ${
        flagResult.error?.message ??
        customersResult.error?.message ??
        historyResult.error?.message
      }`,
    );
  }

  return {
    serverEnabled:
      environment.AI_ENABLED === "true" &&
      environment.AI_PROVIDER !== "disabled",
    provider: environment.AI_PROVIDER,
    model: environment.AI_MODEL ?? null,
    tenantEnabled: flagResult.data === true,
    customers: (customersResult.data ?? []).map((row) => ({
      id: row.id as string,
      code: row.code as string,
      name: row.name as string,
    })),
    history: (historyResult.data ?? []).map((row) => {
      const summary =
        row.redacted_response_summary &&
        typeof row.redacted_response_summary === "object" &&
        !Array.isArray(row.redacted_response_summary)
          ? (row.redacted_response_summary as Record<string, unknown>)
          : {};
      return {
        id: row.id as string,
        feature: row.feature_key as string,
        provider: (row.provider_key as string | null) ?? null,
        model: (row.model_key as string | null) ?? null,
        status: row.status as string,
        createdAt: row.started_at as string,
        responseExcerpt:
          typeof summary.excerpt === "string" ? summary.excerpt : null,
      };
    }),
  };
}

async function memberNames(
  context: ActiveTenantContext,
  membershipIds: string[],
) {
  if (membershipIds.length === 0) return new Map<string, string>();
  const supabase = await client();
  const { data: memberships } = await supabase
    .from("memberships")
    .select("id, user_id")
    .eq("organization_id", context.organizationId)
    .in("id", [...new Set(membershipIds)]);
  const userIds = (memberships ?? []).map((row) => row.user_id as string);
  if (userIds.length === 0) return new Map<string, string>();
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, display_name")
    .in("id", userIds);
  const profileByUser = new Map(
    (profiles ?? []).map((profile) => [
      profile.id as string,
      (profile.display_name as string | null) ?? "Thành viên",
    ]),
  );
  return new Map(
    (memberships ?? []).map((membership) => [
      membership.id as string,
      profileByUser.get(membership.user_id as string) ?? "Thành viên",
    ]),
  );
}

async function customerContext(
  context: ActiveTenantContext,
  customerId: string,
): Promise<AiCustomerContext> {
  const supabase = await client();
  const [customerResult, contactsResult, opportunitiesResult, activitiesResult] =
    await Promise.all([
      supabase
        .from("customers")
        .select(
          "id, code, name, status, industry, owner_membership_id, last_interaction_at, last_purchase_at, total_revenue, total_receivable",
        )
        .eq("organization_id", context.organizationId)
        .eq("id", customerId)
        .is("deleted_at", null)
        .single(),
      supabase
        .from("contacts")
        .select("id, full_name, is_primary")
        .eq("organization_id", context.organizationId)
        .eq("customer_id", customerId)
        .is("deleted_at", null)
        .order("is_primary", { ascending: false })
        .limit(100),
      supabase
        .from("opportunities")
        .select("id, name, expected_value, stage_id, pipeline_stages(stage_type)")
        .eq("organization_id", context.organizationId)
        .eq("customer_id", customerId)
        .is("deleted_at", null)
        .is("closed_at", null)
        .limit(100),
      supabase
        .from("activities")
        .select("id, title, status, due_at, created_at")
        .eq("organization_id", context.organizationId)
        .eq("customer_id", customerId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  if (customerResult.error || !customerResult.data) {
    throw new Error("Không tìm thấy khách hàng trong phạm vi được phép.");
  }
  const firstError = [
    contactsResult.error,
    opportunitiesResult.error,
    activitiesResult.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tổng hợp hồ sơ: ${firstError.message}`);
  }

  const customer = customerResult.data;
  const opportunities = (opportunitiesResult.data ?? []).filter((row) => {
    const stage = relationOne(
      row.pipeline_stages as StageRelation | StageRelation[] | null,
    );
    return stage?.stage_type !== "won" && stage?.stage_type !== "lost";
  });
  const now = Date.now();
  const activities = activitiesResult.data ?? [];
  const ownerNames = await memberNames(
    context,
    customer.owner_membership_id
      ? [customer.owner_membership_id as string]
      : [],
  );

  return {
    id: customer.id as string,
    name: customer.name as string,
    code: customer.code as string,
    status: customer.status as string,
    industry: (customer.industry as string | null) ?? null,
    ownerName: customer.owner_membership_id
      ? ownerNames.get(customer.owner_membership_id as string) ?? null
      : null,
    lastInteractionAt:
      (customer.last_interaction_at as string | null) ?? null,
    lastPurchaseAt: (customer.last_purchase_at as string | null) ?? null,
    totalOrderValue: numeric(customer.total_revenue),
    receivableBalance: numeric(customer.total_receivable),
    primaryContactName:
      ((contactsResult.data ?? []).find((row) => row.is_primary)?.full_name as
        | string
        | undefined) ??
      ((contactsResult.data ?? [])[0]?.full_name as string | undefined) ??
      null,
    contactCount: contactsResult.data?.length ?? 0,
    openOpportunityCount: opportunities.length,
    openOpportunityValue: opportunities.reduce(
      (total, row) => total + numeric(row.expected_value),
      0,
    ),
    overdueActivityCount: activities.filter(
      (activity) =>
        activity.status !== "completed" &&
        activity.status !== "cancelled" &&
        typeof activity.due_at === "string" &&
        new Date(activity.due_at).getTime() < now,
    ).length,
    recentEvents: activities.slice(0, 10).map((activity) => ({
      type: "activity",
      title: activity.title as string,
      occurredAt: (activity.created_at as string) ?? new Date().toISOString(),
    })),
  };
}

async function pipelineContext(
  context: ActiveTenantContext,
): Promise<AiPipelineContext> {
  const supabase = await client();
  const { data, error } = await supabase
    .from("opportunities")
    .select(
      "id, expected_value, weighted_value, expected_close_date, pipeline_stages(name, stage_type)",
    )
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null)
    .is("closed_at", null)
    .limit(2_000);
  if (error) throw new Error(`Không thể tải pipeline: ${error.message}`);

  const today = new Date().toISOString().slice(0, 10);
  const stageMap = new Map<string, { count: number; value: number }>();
  let pipelineValue = 0;
  let weightedValue = 0;
  let overdueCloseCount = 0;
  let openOpportunityCount = 0;
  for (const row of data ?? []) {
    const stage = relationOne(
      row.pipeline_stages as StageRelation | StageRelation[] | null,
    );
    if (!stage || stage.stage_type !== "open") continue;
    const value = numeric(row.expected_value);
    openOpportunityCount += 1;
    pipelineValue += value;
    weightedValue += numeric(row.weighted_value);
    if (
      typeof row.expected_close_date === "string" &&
      row.expected_close_date < today
    ) {
      overdueCloseCount += 1;
    }
    const current = stageMap.get(stage.name ?? "Chưa xác định") ?? {
      count: 0,
      value: 0,
    };
    current.count += 1;
    current.value += value;
    stageMap.set(stage.name ?? "Chưa xác định", current);
  }
  return {
    openOpportunityCount,
    pipelineValue,
    weightedValue,
    overdueCloseCount,
    stages: [...stageMap.entries()].map(([name, value]) => ({
      name,
      ...value,
    })),
  };
}

async function dashboardContext(
  context: ActiveTenantContext,
): Promise<AiDashboardContext> {
  const range = monthRange();
  const dashboard = await getDashboardData(context, {
    scope: context.dataScope,
    range: "custom",
    from: range.from,
    to: range.to,
  });
  return {
    from: range.from,
    to: range.to,
    orderCount: dashboard.metrics.orderCount,
    orderValue: numeric(dashboard.metrics.orderValue),
    recognizedRevenue: numeric(dashboard.metrics.recognizedRevenue),
    cashReceived: numeric(dashboard.metrics.collectedAmount),
    receivableOutstanding: numeric(dashboard.metrics.receivableAmount),
    quoteValue: numeric(dashboard.metrics.quotationValue),
    pipelineValue: numeric(dashboard.metrics.pipelineValue),
    conversionRate: dashboard.metrics.conversionRate,
    newCustomers: dashboard.metrics.newCustomers,
    repeatCustomers: dashboard.metrics.repeatCustomers,
    overdueOrders: dashboard.metrics.overdueOrders,
  };
}

async function inactiveCustomers(
  context: ActiveTenantContext,
): Promise<AiInactiveCustomer[]> {
  const supabase = await client();
  const threshold = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, owner_membership_id, last_interaction_at, created_at")
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null)
    .or(`last_interaction_at.is.null,last_interaction_at.lt.${threshold}`)
    .order("last_interaction_at", { ascending: true, nullsFirst: true })
    .limit(20);
  if (error) {
    throw new Error(`Không thể tải khách hàng ít tương tác: ${error.message}`);
  }
  const membershipIds = (data ?? []).flatMap((row) =>
    typeof row.owner_membership_id === "string"
      ? [row.owner_membership_id]
      : [],
  );
  const names = await memberNames(context, membershipIds);
  const now = Date.now();
  return (data ?? []).map((row) => {
    const last =
      (row.last_interaction_at as string | null) ??
      (row.created_at as string);
    return {
      id: row.id as string,
      name: row.name as string,
      ownerName:
        typeof row.owner_membership_id === "string"
          ? names.get(row.owner_membership_id) ?? null
          : null,
      lastInteractionAt:
        (row.last_interaction_at as string | null) ?? null,
      daysInactive: Math.max(
        0,
        Math.floor((now - new Date(last).getTime()) / 86_400_000),
      ),
    };
  });
}

export async function buildAiAnalysisInput(
  context: ActiveTenantContext,
  feature: AiFeature,
  options: { customerId?: string; userInstruction?: string | null },
): Promise<AiAnalysisInput> {
  const base = {
    feature,
    organizationName: context.organizationName,
    currencyCode: context.currencyCode,
    generatedAt: new Date().toISOString(),
    userInstruction: options.userInstruction?.trim() || null,
  };

  if (
    feature === "customer_summary" ||
    feature === "next_action" ||
    feature === "followup_email"
  ) {
    if (!options.customerId) {
      throw new Error("Vui lòng chọn khách hàng cần phân tích.");
    }
    return {
      ...base,
      customer: await customerContext(context, options.customerId),
    };
  }
  if (feature === "pipeline_analysis") {
    return { ...base, pipeline: await pipelineContext(context) };
  }
  if (feature === "dashboard_analysis") {
    return { ...base, dashboard: await dashboardContext(context) };
  }
  return { ...base, inactiveCustomers: await inactiveCustomers(context) };
}
