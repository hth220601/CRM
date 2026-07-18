import { TZDate } from "@date-fns/tz";
import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import type { ChartDatum, DashboardMetrics } from "@/src/types/crm";

export type DashboardScope = "own" | "team" | "organization";
export type DashboardRange =
  | "today"
  | "week"
  | "month"
  | "quarter"
  | "year"
  | "custom";

export interface DashboardFilterInput {
  scope?: string;
  range?: string;
  from?: string;
  to?: string;
}

export interface ResolvedDashboardFilters {
  scope: DashboardScope;
  range: DashboardRange;
  from: string;
  to: string;
  fromTimestamp: string;
  toExclusiveTimestamp: string;
  allowedScopes: DashboardScope[];
}

export interface SalesChartDatum {
  label: string;
  orderValue: number;
  recognizedRevenue: number;
}

export interface PipelineChartDatum extends ChartDatum {
  sortOrder: number;
  color?: string;
}

export interface DashboardData {
  metrics: DashboardMetrics;
  sales: SalesChartDatum[];
  pipeline: PipelineChartDatum[];
  topProducts: ChartDatum[];
  filters: ResolvedDashboardFilters;
  currencyCode: string;
  hasData: boolean;
}

export interface ShellNotification {
  id: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

interface QueryError {
  message: string;
}

interface PageResponse<T> {
  data: T[] | null;
  error: QueryError | null;
}

interface RangeQuery<T> extends PromiseLike<PageResponse<T>> {
  range(from: number, to: number): RangeQuery<T>;
}

interface OrderRow {
  id: string;
  customer_id: string;
  order_date: string;
  base_currency_total: number | string;
}

interface RelatedOrder {
  id?: string;
  exchange_rate?: number | string;
}

interface RevenueRow {
  recognition_date: string;
  amount: number | string;
  reversal_of_event_id: string | null;
  orders: RelatedOrder | RelatedOrder[] | null;
}

interface PaymentRow {
  amount: number | string;
  exchange_rate: number | string;
}

interface ReceivableRow {
  order_id: string;
  outstanding_amount: number | string;
  due_date: string;
  orders: RelatedOrder | RelatedOrder[] | null;
}

interface QuotationRow {
  quotation_versions:
    | { base_currency_total: number | string }
    | { base_currency_total: number | string }[]
    | null;
}

interface PipelineStage {
  name: string;
  color: string | null;
  sort_order: number;
  stage_type?: string;
}

interface OpportunityRow {
  expected_value: number | string;
  pipeline_stages: PipelineStage | PipelineStage[] | null;
}

interface ClosedOpportunityRow {
  pipeline_stages:
    | Pick<PipelineStage, "stage_type">
    | Pick<PipelineStage, "stage_type">[]
    | null;
}

interface OrderItemRow {
  product_name_snapshot: string;
  gross_amount: number | string;
  orders: RelatedOrder | RelatedOrder[] | null;
}

interface NewCustomerRow {
  id: string;
}

const PAGE_SIZE = 1_000;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CUSTOM_RANGE_DAYS = 731;

function asRangeQuery<T>(query: unknown) {
  return query as RangeQuery<T>;
}

async function fetchPaged<T>(
  createQuery: () => RangeQuery<T>,
  label: string,
): Promise<T[]> {
  const rows: T[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await createQuery().range(
      from,
      from + PAGE_SIZE - 1,
    );

    if (error) {
      throw new Error(`Không thể tải ${label}: ${error.message}`);
    }

    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function numeric(value: number | string | null | undefined) {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dateParts(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

function dateFromUtc(date: string) {
  const { year, month, day } = dateParts(date);
  return new Date(Date.UTC(year, month - 1, day));
}

function isoDate(date: Date) {
  return [
    date.getUTCFullYear().toString().padStart(4, "0"),
    (date.getUTCMonth() + 1).toString().padStart(2, "0"),
    date.getUTCDate().toString().padStart(2, "0"),
  ].join("-");
}

function shiftDate(date: string, days: number) {
  const result = dateFromUtc(date);
  result.setUTCDate(result.getUTCDate() + days);
  return isoDate(result);
}

function daysBetween(from: string, to: string) {
  return Math.floor(
    (dateFromUtc(to).getTime() - dateFromUtc(from).getTime()) / 86_400_000,
  );
}

function todayInTimeZone(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  }).formatToParts(new Date());
  const byType = new Map(parts.map((part) => [part.type, part.value]));
  return `${byType.get("year")}-${byType.get("month")}-${byType.get("day")}`;
}

function startOfWeek(date: string) {
  const value = dateFromUtc(date);
  const day = value.getUTCDay();
  value.setUTCDate(value.getUTCDate() - (day === 0 ? 6 : day - 1));
  return isoDate(value);
}

function validDate(value: string | undefined) {
  if (!value || !ISO_DATE_PATTERN.test(value)) return false;
  return isoDate(dateFromUtc(value)) === value;
}

function timestampAtStartOfDate(date: string, timeZone: string) {
  const { year, month, day } = dateParts(date);
  return TZDate.tz(timeZone, year, month - 1, day).toISOString();
}

function allowedScopesFor(context: ActiveTenantContext): DashboardScope[] {
  if (context.dataScope === "own") return ["own"];
  if (context.dataScope === "team") return ["own", "team"];
  return ["own", "team", "organization"];
}

function defaultScope(allowedScopes: DashboardScope[]) {
  return allowedScopes[allowedScopes.length - 1];
}

export function resolveDashboardFilters(
  input: DashboardFilterInput,
  context: ActiveTenantContext,
): ResolvedDashboardFilters {
  const today = todayInTimeZone(context.timezone);
  const allowedScopes = allowedScopesFor(context);
  const requestedScope = input.scope as DashboardScope;
  const scope = allowedScopes.includes(requestedScope)
    ? requestedScope
    : defaultScope(allowedScopes);

  const requestedRange = input.range as DashboardRange;
  let range: DashboardRange = [
    "today",
    "week",
    "month",
    "quarter",
    "year",
    "custom",
  ].includes(requestedRange)
    ? requestedRange
    : "month";

  let from = today;
  let to = today;
  const current = dateFromUtc(today);

  if (range === "week") {
    from = startOfWeek(today);
  } else if (range === "month") {
    current.setUTCDate(1);
    from = isoDate(current);
  } else if (range === "quarter") {
    current.setUTCMonth(Math.floor(current.getUTCMonth() / 3) * 3, 1);
    from = isoDate(current);
  } else if (range === "year") {
    current.setUTCMonth(0, 1);
    from = isoDate(current);
  } else if (range === "custom") {
    if (
      validDate(input.from) &&
      validDate(input.to) &&
      input.from! <= input.to!
    ) {
      from = input.from!;
      to = input.to!;
      if (daysBetween(from, to) > MAX_CUSTOM_RANGE_DAYS) {
        to = shiftDate(from, MAX_CUSTOM_RANGE_DAYS);
      }
    } else {
      range = "month";
      current.setUTCDate(1);
      from = isoDate(current);
    }
  }

  return {
    scope,
    range,
    from,
    to,
    fromTimestamp: timestampAtStartOfDate(from, context.timezone),
    toExclusiveTimestamp: timestampAtStartOfDate(
      shiftDate(to, 1),
      context.timezone,
    ),
    allowedScopes,
  };
}

function scopeExpression(context: ActiveTenantContext, scope: DashboardScope) {
  if (scope === "organization") return null;
  if (scope === "own" || context.teamIds.length === 0) {
    return `owner_membership_id.eq.${context.membershipId}`;
  }
  return `owner_membership_id.eq.${context.membershipId},team_id.in.(${context.teamIds.join(",")})`;
}

type BucketSize = "day" | "week" | "month";

function bucketSize(from: string, to: string): BucketSize {
  const dayCount = daysBetween(from, to) + 1;
  if (dayCount <= 31) return "day";
  if (dayCount <= 124) return "week";
  return "month";
}

function bucketKey(date: string, size: BucketSize) {
  if (size === "day") return date;
  if (size === "week") return startOfWeek(date);
  return `${date.slice(0, 7)}-01`;
}

function bucketLabel(date: string, size: BucketSize) {
  const { year, month, day } = dateParts(date);
  if (size === "month") {
    return `${month.toString().padStart(2, "0")}/${year}`;
  }
  return `${day.toString().padStart(2, "0")}/${month
    .toString()
    .padStart(2, "0")}`;
}

function nextBucket(date: string, size: BucketSize) {
  if (size === "day") return shiftDate(date, 1);
  if (size === "week") return shiftDate(date, 7);
  const value = dateFromUtc(date);
  value.setUTCMonth(value.getUTCMonth() + 1, 1);
  return isoDate(value);
}

function createSalesSeries(
  orders: OrderRow[],
  revenue: RevenueRow[],
  filters: ResolvedDashboardFilters,
) {
  const size = bucketSize(filters.from, filters.to);
  const start = bucketKey(filters.from, size);
  const end = bucketKey(filters.to, size);
  const buckets = new Map<
    string,
    { orderValue: number; recognizedRevenue: number }
  >();

  for (let cursor = start; cursor <= end; cursor = nextBucket(cursor, size)) {
    buckets.set(cursor, { orderValue: 0, recognizedRevenue: 0 });
  }

  for (const order of orders) {
    const key = bucketKey(order.order_date, size);
    const entry = buckets.get(key);
    if (entry) entry.orderValue += numeric(order.base_currency_total);
  }

  for (const event of revenue) {
    const key = bucketKey(event.recognition_date, size);
    const entry = buckets.get(key);
    if (!entry) continue;
    const order = relationOne(event.orders);
    const value = numeric(event.amount) * numeric(order?.exchange_rate ?? 1);
    entry.recognizedRevenue += event.reversal_of_event_id ? -value : value;
  }

  return [...buckets.entries()].map(([date, value]) => ({
    label: bucketLabel(date, size),
    orderValue: value.orderValue,
    recognizedRevenue: value.recognizedRevenue,
  }));
}

export async function getDashboardData(
  context: ActiveTenantContext,
  input: DashboardFilterInput,
): Promise<DashboardData> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase chưa được cấu hình cho dashboard.");
  }

  const filters = resolveDashboardFilters(input, context);
  const directScope = scopeExpression(context, filters.scope);
  const yesterday = shiftDate(todayInTimeZone(context.timezone), -1);

  const [
    orders,
    revenue,
    payments,
    receivables,
    quotations,
    pipelineOpportunities,
    closedOpportunities,
    newCustomers,
    repeatCustomers,
    orderItems,
  ] = await Promise.all([
    fetchPaged<OrderRow>(() => {
      let query = supabase
        .from("orders")
        .select("id, customer_id, order_date, base_currency_total")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .neq("status", "cancelled")
        .gte("order_date", filters.from)
        .lte("order_date", filters.to);
      if (directScope) query = query.or(directScope);
      return asRangeQuery<OrderRow>(query);
    }, "đơn hàng"),
    fetchPaged<RevenueRow>(() => {
      let query = supabase
        .from("revenue_recognition_events")
        .select(
          "recognition_date, amount, reversal_of_event_id, orders!inner(exchange_rate, owner_membership_id, team_id)",
        )
        .eq("organization_id", context.organizationId)
        .gte("recognition_date", filters.from)
        .lte("recognition_date", filters.to);
      if (directScope) {
        query = query.or(directScope, { referencedTable: "orders" });
      }
      return asRangeQuery<RevenueRow>(query);
    }, "doanh thu ghi nhận"),
    fetchPaged<PaymentRow>(() => {
      let query = supabase
        .from("payments")
        .select(
          "amount, exchange_rate, customers!inner(owner_membership_id, team_id)",
        )
        .eq("organization_id", context.organizationId)
        .eq("status", "posted")
        .gte("received_at", filters.fromTimestamp)
        .lt("received_at", filters.toExclusiveTimestamp);
      if (directScope) {
        query = query.or(directScope, { referencedTable: "customers" });
      }
      return asRangeQuery<PaymentRow>(query);
    }, "thực thu"),
    fetchPaged<ReceivableRow>(() => {
      let query = supabase
        .from("receivables")
        .select(
          "order_id, outstanding_amount, due_date, orders!inner(id, exchange_rate, owner_membership_id, team_id)",
        )
        .eq("organization_id", context.organizationId)
        .in("status", ["open", "partially_paid"])
        .gte("due_date", filters.from)
        .lte("due_date", filters.to);
      if (directScope) {
        query = query.or(directScope, { referencedTable: "orders" });
      }
      return asRangeQuery<ReceivableRow>(query);
    }, "công nợ"),
    fetchPaged<QuotationRow>(() => {
      let query = supabase
        .from("quotations")
        .select(
          "quotation_versions!quotations_current_version_fk(base_currency_total)",
        )
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .neq("status", "cancelled")
        .gte("created_at", filters.fromTimestamp)
        .lt("created_at", filters.toExclusiveTimestamp);
      if (directScope) query = query.or(directScope);
      return asRangeQuery<QuotationRow>(query);
    }, "báo giá"),
    fetchPaged<OpportunityRow>(() => {
      let query = supabase
        .from("opportunities")
        .select(
          "expected_value, pipeline_stages!inner(name, color, sort_order)",
        )
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .is("closed_at", null)
        .gte("expected_close_date", filters.from)
        .lte("expected_close_date", filters.to);
      if (directScope) query = query.or(directScope);
      return asRangeQuery<OpportunityRow>(query);
    }, "pipeline"),
    fetchPaged<ClosedOpportunityRow>(() => {
      let query = supabase
        .from("opportunities")
        .select("pipeline_stages!inner(stage_type)")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .gte("closed_at", filters.fromTimestamp)
        .lt("closed_at", filters.toExclusiveTimestamp);
      if (directScope) query = query.or(directScope);
      return asRangeQuery<ClosedOpportunityRow>(query);
    }, "cơ hội đã đóng"),
    fetchPaged<NewCustomerRow>(() => {
      let query = supabase
        .from("customers")
        .select("id")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .gte("created_at", filters.fromTimestamp)
        .lt("created_at", filters.toExclusiveTimestamp);
      if (directScope) query = query.or(directScope);
      return asRangeQuery<NewCustomerRow>(query);
    }, "khách hàng mới"),
    fetchPaged<NewCustomerRow>(() => {
      let query = supabase
        .from("customers")
        .select("id")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .not("first_purchase_at", "is", null)
        .lt("first_purchase_at", filters.fromTimestamp)
        .gte("last_purchase_at", filters.fromTimestamp)
        .lt("last_purchase_at", filters.toExclusiveTimestamp);
      if (directScope) query = query.or(directScope);
      return asRangeQuery<NewCustomerRow>(query);
    }, "khách hàng mua lại"),
    fetchPaged<OrderItemRow>(() => {
      let query = supabase
        .from("order_items")
        .select(
          "product_name_snapshot, gross_amount, orders!inner(exchange_rate, owner_membership_id, team_id, order_date, status)",
        )
        .eq("organization_id", context.organizationId)
        .neq("orders.status", "cancelled")
        .gte("orders.order_date", filters.from)
        .lte("orders.order_date", filters.to);
      if (directScope) {
        query = query.or(directScope, { referencedTable: "orders" });
      }
      return asRangeQuery<OrderItemRow>(query);
    }, "sản phẩm bán chạy"),
  ]);

  const orderValue = orders.reduce(
    (total, row) => total + numeric(row.base_currency_total),
    0,
  );
  const recognizedRevenue = revenue.reduce((total, row) => {
    const order = relationOne(row.orders);
    const amount = numeric(row.amount) * numeric(order?.exchange_rate ?? 1);
    return total + (row.reversal_of_event_id ? -amount : amount);
  }, 0);
  const collectedAmount = payments.reduce(
    (total, row) => total + numeric(row.amount) * numeric(row.exchange_rate),
    0,
  );
  const receivableAmount = receivables.reduce((total, row) => {
    const order = relationOne(row.orders);
    return (
      total +
      numeric(row.outstanding_amount) * numeric(order?.exchange_rate ?? 1)
    );
  }, 0);
  const quotationValue = quotations.reduce((total, row) => {
    const version = relationOne(row.quotation_versions);
    return total + numeric(version?.base_currency_total);
  }, 0);

  const pipelineByStage = new Map<
    string,
    { value: number; sortOrder: number; color?: string }
  >();
  for (const row of pipelineOpportunities) {
    const stage = relationOne(row.pipeline_stages);
    if (!stage) continue;
    const current = pipelineByStage.get(stage.name) ?? {
      value: 0,
      sortOrder: stage.sort_order,
      color: stage.color ?? undefined,
    };
    current.value += numeric(row.expected_value);
    pipelineByStage.set(stage.name, current);
  }

  const pipeline = [...pipelineByStage.entries()]
    .map(([label, value]) => ({ label, ...value }))
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const pipelineValue = pipeline.reduce((total, row) => total + row.value, 0);

  let wonCount = 0;
  let lostCount = 0;
  for (const row of closedOpportunities) {
    const stage = relationOne(row.pipeline_stages);
    if (stage?.stage_type === "won") wonCount += 1;
    if (stage?.stage_type === "lost") lostCount += 1;
  }
  const conversionBase = wonCount + lostCount;

  const productTotals = new Map<string, number>();
  for (const row of orderItems) {
    const order = relationOne(row.orders);
    const value = numeric(row.gross_amount) * numeric(order?.exchange_rate ?? 1);
    productTotals.set(
      row.product_name_snapshot,
      (productTotals.get(row.product_name_snapshot) ?? 0) + value,
    );
  }
  const topProducts = [...productTotals.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((left, right) => right.value - left.value)
    .slice(0, 7);

  const metrics: DashboardMetrics = {
    orderCount: orders.length,
    orderValue: orderValue.toString(),
    recognizedRevenue: recognizedRevenue.toString(),
    collectedAmount: collectedAmount.toString(),
    receivableAmount: receivableAmount.toString(),
    quotationValue: quotationValue.toString(),
    pipelineValue: pipelineValue.toString(),
    conversionRate:
      conversionBase === 0 ? 0 : Math.round((wonCount / conversionBase) * 10_000) / 100,
    newCustomers: newCustomers.length,
    repeatCustomers: repeatCustomers.length,
    overdueOrders: new Set(
      receivables
        .filter((row) => row.due_date <= yesterday)
        .map((row) => row.order_id),
    ).size,
  };

  return {
    metrics,
    sales: createSalesSeries(orders, revenue, filters),
    pipeline,
    topProducts,
    filters,
    currencyCode: context.currencyCode,
    hasData:
      orders.length > 0 ||
      revenue.length > 0 ||
      payments.length > 0 ||
      receivables.length > 0 ||
      quotations.length > 0 ||
      pipelineOpportunities.length > 0 ||
      closedOpportunities.length > 0 ||
      newCustomers.length > 0 ||
      repeatCustomers.length > 0 ||
      orderItems.length > 0,
  };
}

export async function getShellNotifications(
  context: ActiveTenantContext,
): Promise<ShellNotification[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("notifications")
    .select("id, title, body, action_url, read_at, created_at")
    .eq("organization_id", context.organizationId)
    .eq("recipient_user_id", context.userId)
    .order("created_at", { ascending: false })
    .limit(8);

  if (error) {
    throw new Error(`Không thể tải thông báo: ${error.message}`);
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    title: row.title as string,
    body: (row.body as string | null) ?? null,
    href:
      typeof row.action_url === "string" &&
      row.action_url.startsWith("/app") &&
      !row.action_url.startsWith("//")
        ? row.action_url
        : null,
    readAt: (row.read_at as string | null) ?? null,
    createdAt: row.created_at as string,
  }));
}
