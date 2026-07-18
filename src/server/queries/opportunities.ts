import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export interface OpportunityListFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  pipelineId?: string;
  stageId?: string;
  status?: string;
  sort?: string;
  direction?: string;
}

export interface OpportunityListRow {
  id: string;
  code: string;
  name: string;
  customerId: string;
  customerName: string | null;
  primaryContactId: string | null;
  primaryContactName: string | null;
  pipelineId: string;
  pipelineName: string | null;
  stageId: string;
  stageName: string;
  stageType: string;
  stageColor: string | null;
  stageSortOrder: number;
  ownerMembershipId: string;
  teamId: string | null;
  teamName: string | null;
  expectedValue: string;
  currencyCode: string;
  probability: number;
  weightedValue: string;
  expectedCloseDate: string | null;
  nextAction: string | null;
  source: string | null;
  outcomeReason: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OpportunityListResult {
  rows: OpportunityListRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface PipelineOption {
  id: string;
  name: string;
  isDefault?: boolean;
}

export interface StageOption {
  id: string;
  pipelineId: string;
  name: string;
  probability: number;
  stageType: string;
  color: string | null;
  sortOrder: number;
}

export interface OpportunityOption {
  id: string;
  name: string;
  customerId?: string | null;
}

export interface OpportunityFormOptions {
  pipelines: PipelineOption[];
  stages: StageOption[];
  customers: OpportunityOption[];
  contacts: OpportunityOption[];
  teams: OpportunityOption[];
  products: OpportunityOption[];
}

export interface OpportunityProduct {
  id: string;
  productId: string;
  productName: string | null;
  sku: string | null;
  quantity: string;
  estimatedUnitPrice: string | null;
}

export interface OpportunityDetail extends OpportunityListRow {
  notes: string | null;
  competitors: unknown[];
  products: OpportunityProduct[];
}

export interface OpportunityBoard {
  pipeline: PipelineOption | null;
  pipelines: PipelineOption[];
  stages: StageOption[];
  opportunities: OpportunityListRow[];
}

interface RelatedRow {
  [key: string]: unknown;
}

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function stringValue(value: unknown, fallback = "0") {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

function positiveInteger(value: number | undefined, fallback: number) {
  return Number.isSafeInteger(value) && (value ?? 0) > 0 ? value! : fallback;
}

function mapOpportunity(row: Record<string, unknown>): OpportunityListRow {
  const customer = relationOne(
    row.customers as RelatedRow | RelatedRow[] | null,
  );
  const contact = relationOne(
    row.contacts as RelatedRow | RelatedRow[] | null,
  );
  const pipeline = relationOne(
    row.pipelines as RelatedRow | RelatedRow[] | null,
  );
  const stage = relationOne(
    row.pipeline_stages as RelatedRow | RelatedRow[] | null,
  );
  const team = relationOne(row.teams as RelatedRow | RelatedRow[] | null);

  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    customerId: String(row.customer_id),
    customerName: typeof customer?.name === "string" ? customer.name : null,
    primaryContactId:
      typeof row.primary_contact_id === "string"
        ? row.primary_contact_id
        : null,
    primaryContactName:
      typeof contact?.full_name === "string" ? contact.full_name : null,
    pipelineId: String(row.pipeline_id),
    pipelineName: typeof pipeline?.name === "string" ? pipeline.name : null,
    stageId: String(row.stage_id),
    stageName: typeof stage?.name === "string" ? stage.name : "Chưa xác định",
    stageType:
      typeof stage?.stage_type === "string" ? stage.stage_type : "open",
    stageColor: typeof stage?.color === "string" ? stage.color : null,
    stageSortOrder:
      typeof stage?.sort_order === "number" ? stage.sort_order : 0,
    ownerMembershipId: String(row.owner_membership_id),
    teamId: typeof row.team_id === "string" ? row.team_id : null,
    teamName: typeof team?.name === "string" ? team.name : null,
    expectedValue: stringValue(row.expected_value),
    currencyCode: String(row.currency_code),
    probability: Number(row.probability ?? 0),
    weightedValue: stringValue(row.weighted_value),
    expectedCloseDate:
      typeof row.expected_close_date === "string"
        ? row.expected_close_date
        : null,
    nextAction: typeof row.next_action === "string" ? row.next_action : null,
    source: typeof row.source === "string" ? row.source : null,
    outcomeReason:
      typeof row.outcome_reason === "string" ? row.outcome_reason : null,
    closedAt: typeof row.closed_at === "string" ? row.closed_at : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const OPPORTUNITY_SELECT = [
  "id",
  "code",
  "name",
  "customer_id",
  "primary_contact_id",
  "pipeline_id",
  "stage_id",
  "owner_membership_id",
  "team_id",
  "expected_value",
  "currency_code",
  "probability",
  "weighted_value",
  "expected_close_date",
  "source",
  "outcome_reason",
  "next_action",
  "closed_at",
  "created_at",
  "updated_at",
  "customers(name)",
  "contacts(full_name)",
  "pipelines(name)",
  "pipeline_stages!inner(name,stage_type,color,sort_order)",
  "teams(name)",
].join(",");

export async function getOpportunityList(
  context: ActiveTenantContext,
  filters: OpportunityListFilters = {},
): Promise<OpportunityListResult> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const page = positiveInteger(filters.page, 1);
  const pageSize = Math.min(
    positiveInteger(filters.pageSize, DEFAULT_PAGE_SIZE),
    MAX_PAGE_SIZE,
  );
  const from = (page - 1) * pageSize;
  const allowedSort = new Set([
    "updated_at",
    "created_at",
    "expected_close_date",
    "expected_value",
    "name",
    "code",
  ]);
  const sort = allowedSort.has(filters.sort ?? "")
    ? filters.sort!
    : "updated_at";
  const ascending = filters.direction === "asc";

  let query = supabase
    .from("opportunities")
    .select(OPPORTUNITY_SELECT, { count: "exact" })
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null);

  const search = filters.search?.trim();
  if (search) {
    query = query.textSearch("search_vector", search.slice(0, 120), {
      config: "simple",
      type: "websearch",
    });
  }
  if (filters.pipelineId) query = query.eq("pipeline_id", filters.pipelineId);
  if (filters.stageId) query = query.eq("stage_id", filters.stageId);
  if (["open", "won", "lost"].includes(filters.status ?? "")) {
    query = query.eq("pipeline_stages.stage_type", filters.status!);
  }

  const { data, error, count } = await query
    .order(sort, { ascending, nullsFirst: false })
    .range(from, from + pageSize - 1);

  if (error) throw new Error(`Không thể tải cơ hội: ${error.message}`);
  const total = count ?? 0;
  return {
    rows: ((data ?? []) as unknown as Record<string, unknown>[]).map(
      mapOpportunity,
    ),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getOpportunityBoard(
  context: ActiveTenantContext,
  pipelineId?: string,
): Promise<OpportunityBoard> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const pipelinesResult = await supabase
    .from("pipelines")
    .select("id,name,is_default")
    .eq("organization_id", context.organizationId)
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("name");
  if (pipelinesResult.error) {
    throw new Error(`Không thể tải pipeline: ${pipelinesResult.error.message}`);
  }

  const pipelines = (pipelinesResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    isDefault: Boolean(row.is_default),
  }));
  const selected =
    pipelines.find((pipeline) => pipeline.id === pipelineId) ??
    pipelines.find((pipeline) => pipeline.isDefault) ??
    pipelines[0] ??
    null;

  if (!selected) {
    return { pipeline: null, pipelines, stages: [], opportunities: [] };
  }

  const [stagesResult, opportunitiesResult] = await Promise.all([
    supabase
      .from("pipeline_stages")
      .select("id,pipeline_id,name,probability,stage_type,color,sort_order")
      .eq("organization_id", context.organizationId)
      .eq("pipeline_id", selected.id)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("sort_order"),
    supabase
      .from("opportunities")
      .select(OPPORTUNITY_SELECT)
      .eq("organization_id", context.organizationId)
      .eq("pipeline_id", selected.id)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(1_000),
  ]);
  const firstError = stagesResult.error ?? opportunitiesResult.error;
  if (firstError) {
    throw new Error(`Không thể tải bảng pipeline: ${firstError.message}`);
  }

  return {
    pipeline: selected,
    pipelines,
    stages: (stagesResult.data ?? []).map((row) => ({
      id: String(row.id),
      pipelineId: String(row.pipeline_id),
      name: String(row.name),
      probability: Number(row.probability ?? 0),
      stageType: String(row.stage_type),
      color: typeof row.color === "string" ? row.color : null,
      sortOrder: Number(row.sort_order),
    })),
    opportunities: ((opportunitiesResult.data ?? []) as unknown as Record<
      string,
      unknown
    >[]).map(mapOpportunity),
  };
}

export async function getOpportunityFormOptions(
  context: ActiveTenantContext,
): Promise<OpportunityFormOptions> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const [pipelines, stages, customers, contacts, products, teams] =
    await Promise.all([
      supabase
        .from("pipelines")
        .select("id,name,is_default")
        .eq("organization_id", context.organizationId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("name"),
      supabase
        .from("pipeline_stages")
        .select("id,pipeline_id,name,probability,stage_type,color,sort_order")
        .eq("organization_id", context.organizationId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("sort_order"),
      supabase
        .from("customers")
        .select("id,name")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .order("name")
        .limit(200),
      supabase
        .from("contacts")
        .select("id,full_name,customer_id")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .order("full_name")
        .limit(200),
      supabase
        .from("products")
        .select("id,name,sku")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .eq("business_status", "active")
        .order("name")
        .limit(200),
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
    pipelines.error,
    stages.error,
    customers.error,
    contacts.error,
    products.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải dữ liệu cơ hội: ${firstError.message}`);
  }
  const teamNames = new Map(
    ((teams.data ?? []) as Array<{ id: string; name: string }>).map((row) => [
      row.id,
      row.name,
    ]),
  );

  return {
    pipelines: (pipelines.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      isDefault: Boolean(row.is_default),
    })),
    stages: (stages.data ?? []).map((row) => ({
      id: String(row.id),
      pipelineId: String(row.pipeline_id),
      name: String(row.name),
      probability: Number(row.probability ?? 0),
      stageType: String(row.stage_type),
      color: typeof row.color === "string" ? row.color : null,
      sortOrder: Number(row.sort_order),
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
    products: (products.data ?? []).map((row) => ({
      id: String(row.id),
      name: `${String(row.sku)} · ${String(row.name)}`,
    })),
    teams: context.teamIds.map((id, index) => ({
      id,
      name: teamNames.get(id) ?? `Đội của tôi ${index + 1}`,
    })),
  };
}

export async function getOpportunityDetail(
  context: ActiveTenantContext,
  opportunityId: string,
): Promise<OpportunityDetail | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const { data, error } = await supabase
    .from("opportunities")
    .select(
      `${OPPORTUNITY_SELECT},notes_plain,competitors,opportunity_products(id,product_id,quantity,estimated_unit_price,products(name,sku))`,
    )
    .eq("organization_id", context.organizationId)
    .eq("id", opportunityId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(`Không thể tải cơ hội: ${error.message}`);
  if (!data) return null;

  const raw = data as unknown as Record<string, unknown>;
  const base = mapOpportunity(raw);
  const productLinks = Array.isArray(raw.opportunity_products)
    ? raw.opportunity_products
    : [];

  return {
    ...base,
    notes: typeof raw.notes_plain === "string" ? raw.notes_plain : null,
    competitors: Array.isArray(raw.competitors) ? raw.competitors : [],
    products: productLinks.flatMap((value) => {
      const link = value as Record<string, unknown>;
      const product = relationOne(
        link.products as RelatedRow | RelatedRow[] | null,
      );
      if (typeof link.id !== "string" || typeof link.product_id !== "string") {
        return [];
      }
      return [
        {
          id: link.id,
          productId: link.product_id,
          productName:
            typeof product?.name === "string" ? product.name : null,
          sku: typeof product?.sku === "string" ? product.sku : null,
          quantity: stringValue(link.quantity, "1"),
          estimatedUnitPrice:
            link.estimated_unit_price === null
              ? null
              : stringValue(link.estimated_unit_price),
        },
      ];
    }),
  };
}
