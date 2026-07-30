import { TZDate } from "@date-fns/tz";
import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ActivityListFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  priority?: string;
  typeId?: string;
  from?: string;
  to?: string;
  sort?: string;
  direction?: string;
}

export interface ActivityListRow {
  id: string;
  title: string;
  content: string | null;
  status: string;
  priority: string;
  startsAt: string | null;
  dueAt: string | null;
  completedAt: string | null;
  typeId: string;
  typeName: string;
  typeColor: string | null;
  ownerMembershipId: string;
  teamId: string | null;
  teamName: string | null;
  customerId: string | null;
  customerName: string | null;
  contactId: string | null;
  contactName: string | null;
  opportunityId: string | null;
  opportunityName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityListResult {
  rows: ActivityListRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface ActivityOption {
  id: string;
  name: string;
  key?: string;
  customerId?: string | null;
  color?: string | null;
}

export interface ActivityFormOptions {
  types: ActivityOption[];
  customers: ActivityOption[];
  contacts: ActivityOption[];
  opportunities: ActivityOption[];
  teams: ActivityOption[];
}

export type ActivityDetail = ActivityListRow;

export interface WorkbenchData {
  overdueCount: number;
  dueTodayCount: number;
  upcomingCount: number;
  completedTodayCount: number;
  priorityTasks: ActivityListRow[];
  upcomingSchedule: ActivityListRow[];
}

export interface CalendarResult {
  view: "day" | "week";
  date: string;
  from: string;
  to: string;
  days: string[];
  events: ActivityListRow[];
}

interface RelatedRow {
  [key: string]: unknown;
}

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function positiveInteger(value: number | undefined, fallback: number) {
  return Number.isSafeInteger(value) && (value ?? 0) > 0 ? value! : fallback;
}

function dateParts(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return { year, month, day };
}

function utcDate(value: string) {
  const { year, month, day } = dateParts(value);
  return new Date(Date.UTC(year, month - 1, day));
}

function isoDate(value: Date) {
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

function shiftDate(value: string, days: number) {
  const result = utcDate(value);
  result.setUTCDate(result.getUTCDate() + days);
  return isoDate(result);
}

function validDate(value: string | undefined) {
  return Boolean(value && ISO_DATE.test(value) && isoDate(utcDate(value)) === value);
}

function todayInTimeZone(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  }).formatToParts(new Date());
  const map = new Map(parts.map((part) => [part.type, part.value]));
  return `${map.get("year")}-${map.get("month")}-${map.get("day")}`;
}

function startTimestamp(date: string, timeZone: string) {
  const { year, month, day } = dateParts(date);
  return TZDate.tz(timeZone, year, month - 1, day).toISOString();
}

function startOfWeek(value: string) {
  const date = utcDate(value);
  const day = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() - (day === 0 ? 6 : day - 1));
  return isoDate(date);
}

function mapActivity(row: Record<string, unknown>): ActivityListRow {
  const type = relationOne(
    row.activity_types as RelatedRow | RelatedRow[] | null,
  );
  const team = relationOne(row.teams as RelatedRow | RelatedRow[] | null);
  const customer = relationOne(
    row.customers as RelatedRow | RelatedRow[] | null,
  );
  const contact = relationOne(
    row.contacts as RelatedRow | RelatedRow[] | null,
  );
  const opportunity = relationOne(
    row.opportunities as RelatedRow | RelatedRow[] | null,
  );

  return {
    id: String(row.id),
    title: String(row.title),
    content: typeof row.content_plain === "string" ? row.content_plain : null,
    status: String(row.status),
    priority: String(row.priority),
    startsAt: typeof row.starts_at === "string" ? row.starts_at : null,
    dueAt: typeof row.due_at === "string" ? row.due_at : null,
    completedAt:
      typeof row.completed_at === "string" ? row.completed_at : null,
    typeId: String(row.activity_type_id),
    typeName: typeof type?.name === "string" ? type.name : "Hoạt động",
    typeColor: typeof type?.color === "string" ? type.color : null,
    ownerMembershipId: String(row.owner_membership_id),
    teamId: typeof row.team_id === "string" ? row.team_id : null,
    teamName: typeof team?.name === "string" ? team.name : null,
    customerId: typeof row.customer_id === "string" ? row.customer_id : null,
    customerName:
      typeof customer?.name === "string" ? customer.name : null,
    contactId: typeof row.contact_id === "string" ? row.contact_id : null,
    contactName:
      typeof contact?.full_name === "string" ? contact.full_name : null,
    opportunityId:
      typeof row.opportunity_id === "string" ? row.opportunity_id : null,
    opportunityName:
      typeof opportunity?.name === "string" ? opportunity.name : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const ACTIVITY_SELECT = [
  "id",
  "activity_type_id",
  "owner_membership_id",
  "team_id",
  "customer_id",
  "contact_id",
  "opportunity_id",
  "title",
  "content_plain",
  "status",
  "priority",
  "starts_at",
  "due_at",
  "completed_at",
  "created_at",
  "updated_at",
  "activity_types(name,color,key)",
  "teams(name)",
  "customers(name)",
  "contacts(full_name)",
  "opportunities(name,code)",
].join(",");

export async function getActivityList(
  context: ActiveTenantContext,
  filters: ActivityListFilters = {},
): Promise<ActivityListResult> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const page = positiveInteger(filters.page, 1);
  const pageSize = Math.min(
    positiveInteger(filters.pageSize, DEFAULT_PAGE_SIZE),
    MAX_PAGE_SIZE,
  );
  const fromRow = (page - 1) * pageSize;
  const allowedSort = new Set(["due_at", "starts_at", "updated_at", "created_at"]);
  const sort = allowedSort.has(filters.sort ?? "") ? filters.sort! : "due_at";
  const ascending = filters.direction === "asc";

  let query = supabase
    .from("activities")
    .select(ACTIVITY_SELECT, { count: "exact" })
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null);

  const search = filters.search?.trim();
  if (search) query = query.ilike("title", `%${search.slice(0, 120)}%`);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.typeId) query = query.eq("activity_type_id", filters.typeId);
  if (validDate(filters.from)) {
    query = query.gte(
      "due_at",
      startTimestamp(filters.from!, context.timezone),
    );
  }
  if (validDate(filters.to)) {
    query = query.lt(
      "due_at",
      startTimestamp(shiftDate(filters.to!, 1), context.timezone),
    );
  }

  const { data, error, count } = await query
    .order(sort, { ascending, nullsFirst: false })
    .range(fromRow, fromRow + pageSize - 1);

  if (error) {
    throw new Error(`Không thể tải hoạt động: ${error.message}`);
  }

  const total = count ?? 0;
  return {
    rows: ((data ?? []) as unknown as Record<string, unknown>[]).map(mapActivity),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getActivityDetail(
  context: ActiveTenantContext,
  activityId: string,
): Promise<ActivityDetail | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const { data, error } = await supabase
    .from("activities")
    .select(ACTIVITY_SELECT)
    .eq("organization_id", context.organizationId)
    .eq("id", activityId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) throw new Error(`Không thể tải hoạt động: ${error.message}`);
  return data
    ? mapActivity(data as unknown as Record<string, unknown>)
    : null;
}

export async function getActivityFormOptions(
  context: ActiveTenantContext,
): Promise<ActivityFormOptions> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const [types, customers, contacts, opportunities, teams] = await Promise.all([
    supabase
      .from("activity_types")
      .select("id,key,name,color")
      .eq("organization_id", context.organizationId)
      .eq("is_active", true)
      .order("sort_order"),
    supabase
      .from("customers")
      .select("id,name")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name")
      .limit(150),
    supabase
      .from("contacts")
      .select("id,full_name,customer_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("full_name")
      .limit(150),
    supabase
      .from("opportunities")
      .select("id,name,customer_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .is("closed_at", null)
      .order("updated_at", { ascending: false })
      .limit(150),
    context.teamIds.length
      ? supabase
          .from("teams")
          .select("id,name")
          .eq("organization_id", context.organizationId)
          .in("id", context.teamIds)
          .order("name")
      : Promise.resolve({ data: [], error: null }),
  ]);

  const firstError = [
    types.error,
    customers.error,
    contacts.error,
    opportunities.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải dữ liệu biểu mẫu: ${firstError.message}`);
  }

  const teamRows = (teams.data ?? []) as Array<{ id: string; name: string }>;
  const teamNames = new Map(teamRows.map((team) => [team.id, team.name]));

  return {
    types: (types.data ?? []).map((row) => ({
      id: String(row.id),
      key: typeof row.key === "string" ? row.key : undefined,
      name: String(row.name),
      color: typeof row.color === "string" ? row.color : null,
    })),
    customers: (customers.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
    })),
    contacts: (contacts.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.full_name),
      customerId:
        typeof row.customer_id === "string" ? row.customer_id : null,
    })),
    opportunities: (opportunities.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      customerId:
        typeof row.customer_id === "string" ? row.customer_id : null,
    })),
    teams: context.teamIds.map((id, index) => ({
      id,
      name: teamNames.get(id) ?? `Đội của tôi ${index + 1}`,
    })),
  };
}

export async function getWorkbenchData(
  context: ActiveTenantContext,
): Promise<WorkbenchData> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const today = todayInTimeZone(context.timezone);
  const todayStart = startTimestamp(today, context.timezone);
  const tomorrowStart = startTimestamp(shiftDate(today, 1), context.timezone);
  const weekEnd = startTimestamp(shiftDate(today, 8), context.timezone);

  const baseCount = () =>
    supabase
      .from("activities")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null);

  const [
    overdue,
    dueToday,
    upcoming,
    completedToday,
    priorityRows,
    scheduleRows,
  ] = await Promise.all([
    baseCount()
      .in("status", ["open", "in_progress"])
      .lt("due_at", todayStart),
    baseCount()
      .in("status", ["open", "in_progress"])
      .gte("due_at", todayStart)
      .lt("due_at", tomorrowStart),
    baseCount()
      .in("status", ["open", "in_progress"])
      .gte("starts_at", todayStart)
      .lt("starts_at", weekEnd),
    baseCount()
      .eq("status", "completed")
      .gte("completed_at", todayStart)
      .lt("completed_at", tomorrowStart),
    supabase
      .from("activities")
      .select(ACTIVITY_SELECT)
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .in("status", ["open", "in_progress"])
      .lt("due_at", weekEnd)
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(12),
    supabase
      .from("activities")
      .select(ACTIVITY_SELECT)
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .in("status", ["open", "in_progress"])
      .gte("starts_at", todayStart)
      .lt("starts_at", weekEnd)
      .order("starts_at", { ascending: true })
      .limit(10),
  ]);

  const firstError = [
    overdue.error,
    dueToday.error,
    upcoming.error,
    completedToday.error,
    priorityRows.error,
    scheduleRows.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải bàn làm việc: ${firstError.message}`);
  }

  return {
    overdueCount: overdue.count ?? 0,
    dueTodayCount: dueToday.count ?? 0,
    upcomingCount: upcoming.count ?? 0,
    completedTodayCount: completedToday.count ?? 0,
    priorityTasks: ((priorityRows.data ?? []) as unknown as Record<
      string,
      unknown
    >[]).map(mapActivity),
    upcomingSchedule: ((scheduleRows.data ?? []) as unknown as Record<
      string,
      unknown
    >[]).map(mapActivity),
  };
}

export async function getCalendarActivities(
  context: ActiveTenantContext,
  input: { view?: string; date?: string },
): Promise<CalendarResult> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const date = validDate(input.date)
    ? input.date!
    : todayInTimeZone(context.timezone);
  const view = input.view === "day" ? "day" : "week";
  const from = view === "week" ? startOfWeek(date) : date;
  const to = shiftDate(from, view === "week" ? 6 : 0);
  const fromTimestamp = startTimestamp(from, context.timezone);
  const toTimestamp = startTimestamp(shiftDate(to, 1), context.timezone);

  const { data, error } = await supabase
    .from("activities")
    .select(ACTIVITY_SELECT)
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null)
    .neq("status", "cancelled")
    .gte("starts_at", fromTimestamp)
    .lt("starts_at", toTimestamp)
    .order("starts_at", { ascending: true })
    .limit(500);

  if (error) throw new Error(`Không thể tải lịch: ${error.message}`);

  const days: string[] = [];
  for (let cursor = from; cursor <= to; cursor = shiftDate(cursor, 1)) {
    days.push(cursor);
  }

  return {
    view,
    date,
    from,
    to,
    days,
    events: ((data ?? []) as unknown as Record<string, unknown>[]).map(
      mapActivity,
    ),
  };
}
