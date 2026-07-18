import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { isFeatureEnabled } from "@/src/lib/entitlements";
import { hasPermission, type PermissionInput } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveDashboardFilters } from "@/src/server/queries/dashboard";

export const REPORT_DIMENSIONS = [
  "month",
  "quarter",
  "year",
  "owner",
  "team",
  "customer",
  "product",
  "brand",
  "category",
  "province",
] as const;

export type ReportDimension = (typeof REPORT_DIMENSIONS)[number];

export interface ReportFilterInput {
  range?: string;
  from?: string;
  to?: string;
  dimension?: string;
  ownerId?: string;
  teamId?: string;
  customerId?: string;
  productId?: string;
  brandId?: string;
  categoryId?: string;
  province?: string;
  inactiveDays?: string | number;
}

export interface ResolvedReportFilters {
  range: string;
  from: string;
  to: string;
  dimension: ReportDimension;
  ownerId?: string;
  teamId?: string;
  customerId?: string;
  productId?: string;
  brandId?: string;
  categoryId?: string;
  province?: string;
  inactiveDays: number;
}

export interface ReportSummary {
  orders: number;
  orderValue: number;
  recognizedRevenue: number;
  collected: number;
  receivable: number;
  pipeline: number;
  weightedForecast: number;
  conversionRate: number;
  quoteAcceptanceRate: number;
  newCustomers: number;
  repeatCustomers: number;
  inactiveCustomers: number;
  completedActivities: number;
  overdueActivities: number;
}

export interface SalesReportRow {
  key: string;
  label: string;
  orders: number;
  revenue: number;
  collected: number;
  receivable: number;
}

export interface ReportDimensionRow {
  key: string;
  label: string;
  orders: number;
  amount: number;
}

export interface PipelineReportRow {
  label: string;
  count: number;
  amount: number;
  weighted: number;
  color?: string;
}

export interface LostReasonRow {
  label: string;
  count: number;
  amount: number;
}

export interface ActivityReportRow {
  label: string;
  completed: number;
  open: number;
  overdue: number;
}

export interface ReceivableAgingRow {
  key: string;
  amount: number;
  count: number;
}

export interface TargetPerformanceRow {
  id: string;
  targetType: "employee" | "team" | "product" | "brand" | "category";
  targetId: string;
  targetName: string;
  periodType: "month" | "quarter" | "year";
  periodStart: string;
  periodEnd: string;
  targetAmount: number;
  currencyCode: string;
  actualAmount: number;
  forecastAmount: number;
  achievementPercentage: number;
  remainingAmount: number;
}

export interface ReportOption {
  id: string;
  name: string;
}

export interface ReportProductOption extends ReportOption {
  brandId?: string;
  categoryId?: string;
}

export interface SavedReportView {
  id: string;
  name: string;
  configuration: Record<string, string>;
  isDefault: boolean;
  isShared: boolean;
  isOwner: boolean;
}

export interface ReportCenterData {
  enabled: boolean;
  filters: ResolvedReportFilters;
  currencyCode: string;
  summary: ReportSummary;
  salesRows: SalesReportRow[];
  dimensionRows: ReportDimensionRow[];
  pipeline: PipelineReportRow[];
  lostReasons: LostReasonRow[];
  activities: ActivityReportRow[];
  receivables: ReceivableAgingRow[];
  targets: TargetPerformanceRow[];
  options: {
    owners: ReportOption[];
    teams: ReportOption[];
    customers: ReportOption[];
    products: ReportProductOption[];
    brands: ReportOption[];
    categories: ReportOption[];
    provinces: string[];
  };
  savedViews: SavedReportView[];
  canExport: boolean;
  canShare: boolean;
  canManageTargets: boolean;
  hasData: boolean;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMPTY_SUMMARY: ReportSummary = {
  orders: 0,
  orderValue: 0,
  recognizedRevenue: 0,
  collected: 0,
  receivable: 0,
  pipeline: 0,
  weightedForecast: 0,
  conversionRate: 0,
  quoteAcceptanceRate: 0,
  newCustomers: 0,
  repeatCustomers: 0,
  inactiveCustomers: 0,
  completedActivities: 0,
  overdueActivities: 0,
};

export function canExportReport(
  permissions: PermissionInput,
  exportsEnabled: boolean,
) {
  return exportsEnabled && hasPermission(permissions, "reports.export");
}

function numeric(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function safeUuid(value: string | undefined) {
  return value && UUID_PATTERN.test(value) ? value : undefined;
}

function safeText(value: string | undefined, maximum = 120) {
  const normalized = value?.trim();
  return normalized ? normalized.slice(0, maximum) : undefined;
}

export function resolveReportFilters(
  input: ReportFilterInput,
  context: ActiveTenantContext,
): ResolvedReportFilters {
  const dashboardFilters = resolveDashboardFilters(
    {
      range: input.range,
      from: input.from,
      to: input.to,
    },
    context,
  );
  const dimension = REPORT_DIMENSIONS.includes(
    input.dimension as ReportDimension,
  )
    ? (input.dimension as ReportDimension)
    : "month";
  const inactiveDays = Math.min(
    730,
    Math.max(30, Math.round(numeric(input.inactiveDays) || 90)),
  );

  return {
    range: dashboardFilters.range,
    from: dashboardFilters.from,
    to: dashboardFilters.to,
    dimension,
    ownerId: safeUuid(input.ownerId),
    teamId: safeUuid(input.teamId),
    customerId: safeUuid(input.customerId),
    productId: safeUuid(input.productId),
    brandId: safeUuid(input.brandId),
    categoryId: safeUuid(input.categoryId),
    province: safeText(input.province),
    inactiveDays,
  };
}

function parseAdvancedReport(value: unknown) {
  const payload = record(value);
  const summary = record(payload.summary);
  return {
    summary: {
      ...EMPTY_SUMMARY,
      orders: numeric(summary.orders),
      orderValue: numeric(summary.orderValue),
      recognizedRevenue: numeric(summary.recognizedRevenue),
      collected: numeric(summary.collected),
      receivable: numeric(summary.receivable),
      pipeline: numeric(summary.pipeline),
      weightedForecast: numeric(summary.weightedForecast),
      conversionRate: numeric(summary.conversionRate),
      quoteAcceptanceRate: numeric(summary.quoteAcceptanceRate),
      newCustomers: numeric(summary.newCustomers),
      repeatCustomers: numeric(summary.repeatCustomers),
      inactiveCustomers: numeric(summary.inactiveCustomers),
      completedActivities: numeric(summary.completedActivities),
      overdueActivities: numeric(summary.overdueActivities),
    },
    dimensionRows: rows(payload.dimensionRows).map((row) => ({
      key: String(row.key ?? ""),
      label: String(row.label ?? "Chưa xác định"),
      orders: numeric(row.orders),
      amount: numeric(row.amount),
    })),
    pipeline: rows(payload.pipeline).map((row) => ({
      label: String(row.label ?? "Chưa xác định"),
      count: numeric(row.count),
      amount: numeric(row.amount),
      weighted: numeric(row.weighted),
      color: typeof row.color === "string" ? row.color : undefined,
    })),
    lostReasons: rows(payload.lostReasons).map((row) => ({
      label: String(row.label ?? "Không nêu lý do"),
      count: numeric(row.count),
      amount: numeric(row.amount),
    })),
    activities: rows(payload.activities).map((row) => ({
      label: String(row.label ?? "Chưa xác định"),
      completed: numeric(row.completed),
      open: numeric(row.open),
      overdue: numeric(row.overdue),
    })),
    receivables: rows(payload.receivables).map((row) => ({
      key: String(row.key ?? "not_due"),
      amount: numeric(row.amount),
      count: numeric(row.count),
    })),
  };
}

async function getOwnerOptions(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  organizationId: string,
) {
  if (!supabase) return [];
  const membershipResult = await supabase
    .from("memberships")
    .select("id, user_id, title")
    .eq("organization_id", organizationId)
    .eq("status", "active")
    .order("created_at");
  if (membershipResult.error) throw new Error(membershipResult.error.message);
  const membershipRows = (membershipResult.data ?? []) as Array<{
    id: string;
    user_id: string;
    title: string | null;
  }>;
  const userIds = membershipRows.map((item) => item.user_id);
  const profileResult = userIds.length
    ? await supabase.from("profiles").select("id, display_name").in("id", userIds)
    : { data: [], error: null };
  if (profileResult.error) throw new Error(profileResult.error.message);
  const names = new Map(
    ((profileResult.data ?? []) as Array<{ id: string; display_name: string | null }>).map(
      (item) => [item.id, item.display_name?.trim() || "Thành viên"],
    ),
  );
  return membershipRows.map((item) => ({
    id: item.id,
    name: names.get(item.user_id) ?? item.title ?? "Thành viên",
  }));
}

function savedConfiguration(value: unknown) {
  const source = record(value);
  return Object.fromEntries(
    Object.entries(source)
      .filter(([, item]) => typeof item === "string")
      .map(([key, item]) => [key, String(item).slice(0, 160)]),
  );
}

export async function getReportCenterData(
  context: ActiveTenantContext,
  input: ReportFilterInput,
): Promise<ReportCenterData> {
  if (!hasPermission(context.permissions, "reports.read")) {
    throw new Error("Bạn không có quyền xem báo cáo.");
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const filters = resolveReportFilters(input, context);
  const [enabled, exportsEnabled] = await Promise.all([
    isFeatureEnabled(
      supabase,
      context.organizationId,
      "advanced_reports",
    ),
    isFeatureEnabled(supabase, context.organizationId, "exports"),
  ]);
  const canExport = canExportReport(context.permissions, exportsEnabled);
  const canShare = hasPermission(context.permissions, "reports.share");
  const canManageTargets = hasPermission(context.permissions, "targets.write");

  const optionQueries = await Promise.all([
    getOwnerOptions(supabase, context.organizationId),
    supabase
      .from("teams")
      .select("id, name")
      .eq("organization_id", context.organizationId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("name"),
    supabase
      .from("customers")
      .select("id, name, province")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name")
      .limit(1000),
    supabase
      .from("products")
      .select("id, name, brand_id, category_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name")
      .limit(1000),
    supabase
      .from("brands")
      .select("id, name")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name"),
    supabase
      .from("product_categories")
      .select("id, name")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name"),
    supabase
      .from("saved_views")
      .select("id, owner_user_id, name, configuration, is_default, is_shared")
      .eq("organization_id", context.organizationId)
      .eq("entity_type", "report_center")
      .is("deleted_at", null)
      .order("is_default", { ascending: false })
      .order("updated_at", { ascending: false }),
  ]);

  for (const query of optionQueries.slice(1)) {
    if ("error" in query && query.error) throw new Error(query.error.message);
  }
  const owners = optionQueries[0] as ReportOption[];
  const teamsResult = optionQueries[1];
  const customersResult = optionQueries[2];
  const productsResult = optionQueries[3];
  const brandsResult = optionQueries[4];
  const categoriesResult = optionQueries[5];
  const viewsResult = optionQueries[6];
  const customerRows = (customersResult.data ?? []) as Array<{
    id: string;
    name: string;
    province: string | null;
  }>;
  const options = {
    owners,
    teams: (teamsResult.data ?? []) as ReportOption[],
    customers: customerRows.map(({ id, name }) => ({ id, name })),
    products: ((productsResult.data ?? []) as Array<{
      id: string;
      name: string;
      brand_id: string | null;
      category_id: string | null;
    }>).map((item) => ({
      id: item.id,
      name: item.name,
      brandId: item.brand_id ?? undefined,
      categoryId: item.category_id ?? undefined,
    })),
    brands: (brandsResult.data ?? []) as ReportOption[],
    categories: (categoriesResult.data ?? []) as ReportOption[],
    provinces: [...new Set(customerRows.map((item) => item.province?.trim()).filter(Boolean) as string[])].sort(
      (left, right) => left.localeCompare(right, "vi"),
    ),
  };
  const savedViews = ((viewsResult.data ?? []) as Array<{
    id: string;
    owner_user_id: string;
    name: string;
    configuration: unknown;
    is_default: boolean;
    is_shared: boolean;
  }>).map((item) => ({
    id: item.id,
    name: item.name,
    configuration: savedConfiguration(item.configuration),
    isDefault: item.is_default,
    isShared: item.is_shared,
    isOwner: item.owner_user_id === context.userId,
  }));

  if (!enabled) {
    return {
      enabled,
      filters,
      currencyCode: context.currencyCode,
      summary: EMPTY_SUMMARY,
      salesRows: [],
      dimensionRows: [],
      pipeline: [],
      lostReasons: [],
      activities: [],
      receivables: [],
      targets: [],
      options,
      savedViews,
      canExport,
      canShare,
      canManageTargets,
      hasData: false,
    };
  }

  const rpcFilters = {
    ownerId: filters.ownerId,
    teamId: filters.teamId,
    customerId: filters.customerId,
    productId: filters.productId,
    brandId: filters.brandId,
    categoryId: filters.categoryId,
    province: filters.province,
    inactiveDays: filters.inactiveDays,
  };
  const compatibleSalesDimension = [
    "month",
    "quarter",
    "year",
    "owner",
    "team",
    "customer",
  ].includes(filters.dimension)
    ? filters.dimension
    : "month";
  const [advancedResult, salesResult, targetResult] = await Promise.all([
    supabase.rpc("get_advanced_report", {
      p_organization_id: context.organizationId,
      p_from: filters.from,
      p_to: filters.to,
      p_dimension: filters.dimension,
      p_filters: rpcFilters,
    }),
    supabase.rpc("get_sales_report", {
      p_organization_id: context.organizationId,
      p_from: filters.from,
      p_to: filters.to,
      p_dimension: compatibleSalesDimension,
      p_owner_membership_id: filters.ownerId ?? null,
      p_team_ids: filters.teamId ? [filters.teamId] : null,
    }),
    supabase.rpc("get_sales_target_performance", {
      p_organization_id: context.organizationId,
      p_from: filters.from,
      p_to: filters.to,
    }),
  ]);
  const firstError = advancedResult.error ?? salesResult.error ?? targetResult.error;
  if (firstError) throw new Error(`Không thể tải báo cáo: ${firstError.message}`);
  const advanced = parseAdvancedReport(advancedResult.data);
  const hasAdvancedEntityFilters = Boolean(
    filters.customerId ||
      filters.productId ||
      filters.brandId ||
      filters.categoryId ||
      filters.province,
  );
  const salesRows = hasAdvancedEntityFilters
    ? advanced.dimensionRows.map((item) => ({
        key: item.key,
        label: item.label,
        orders: item.orders,
        revenue: item.amount,
        collected: 0,
        receivable: 0,
      }))
    : ((salesResult.data ?? []) as Array<Record<string, unknown>>).map((item) => ({
        key: String(item.bucket_key ?? ""),
        label: String(item.label ?? ""),
        orders: numeric(item.orders),
        revenue: numeric(item.revenue),
        collected: numeric(item.collected),
        receivable: numeric(item.receivable),
      }));
  const targets = ((targetResult.data ?? []) as Array<Record<string, unknown>>).map(
    (item) => ({
      id: String(item.id),
      targetType: String(item.target_type) as TargetPerformanceRow["targetType"],
      targetId: String(item.target_id),
      targetName: String(item.target_name ?? "Không xác định"),
      periodType: String(item.period_type) as TargetPerformanceRow["periodType"],
      periodStart: String(item.period_start),
      periodEnd: String(item.period_end),
      targetAmount: numeric(item.target_amount),
      currencyCode: String(item.currency_code ?? context.currencyCode),
      actualAmount: numeric(item.actual_amount),
      forecastAmount: numeric(item.forecast_amount),
      achievementPercentage: numeric(item.achievement_percentage),
      remainingAmount: numeric(item.remaining_amount),
    }),
  );

  return {
    enabled,
    filters,
    currencyCode: context.currencyCode,
    ...advanced,
    salesRows,
    targets,
    options,
    savedViews,
    canExport,
    canShare,
    canManageTargets,
    hasData:
      advanced.summary.orders > 0 ||
      advanced.summary.pipeline > 0 ||
      advanced.summary.newCustomers > 0 ||
      targets.length > 0,
  };
}

export async function getReportDataForExport(
  context: ActiveTenantContext,
  input: ReportFilterInput,
) {
  return getReportCenterData(context, input);
}
