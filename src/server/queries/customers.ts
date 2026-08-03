import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { scoreCustomerDuplicate } from "@/src/lib/duplicates";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

export type CustomerSortKey =
  | "code"
  | "name"
  | "created_at"
  | "updated_at"
  | "last_interaction_at"
  | "total_revenue"
  | "total_receivable";

export interface CustomerListFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  customerTypeId?: string;
  sourceId?: string;
  ownerMembershipId?: string;
  teamId?: string;
  tagId?: string;
  province?: string;
  deleted?: boolean;
  sort?: string;
  direction?: string;
}

export interface CustomerListRow {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  customerTypeId: string | null;
  customerTypeName: string | null;
  sourceId: string | null;
  sourceName: string | null;
  taxId: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  industry: string | null;
  province: string | null;
  status: string;
  ownerMembershipId: string | null;
  ownerName: string | null;
  teamId: string | null;
  teamName: string | null;
  tags: CustomerTag[];
  lastInteractionAt: string | null;
  totalRevenue: string;
  totalReceivable: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CustomerTag {
  id: string;
  name: string;
  color: string | null;
}

export interface SelectOption {
  id: string;
  name: string;
  key?: string;
  color?: string | null;
  taxCodeSubject?: "business" | "individual";
}

export interface MemberOption extends SelectOption {
  userId: string;
}

export interface CustomerFormOptions {
  customerTypes: SelectOption[];
  sources: SelectOption[];
  tags: SelectOption[];
  teams: SelectOption[];
  members: MemberOption[];
  taxCodePolicy: {
    requireForBusiness: boolean;
    requireForIndividual: boolean;
  };
}

export interface CustomerListResult {
  rows: CustomerListRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  sort: CustomerSortKey;
  direction: "asc" | "desc";
}

export interface CustomerSavedView {
  id: string;
  name: string;
  configuration: Record<string, string>;
  isDefault: boolean;
  isShared: boolean;
  isOwner: boolean;
}

export interface CustomerAddress {
  id: string;
  addressType: string;
  label: string | null;
  recipientName: string | null;
  phone: string | null;
  line1: string;
  line2: string | null;
  ward: string | null;
  district: string | null;
  province: string | null;
  postalCode: string | null;
  countryCode: string;
  isPrimary: boolean;
}

export interface CustomerContact {
  id: string;
  fullName: string;
  jobTitle: string | null;
  departmentName: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  isDecisionMaker: boolean;
  status: string;
}

export interface CustomerOpportunity {
  id: string;
  code: string;
  name: string;
  expectedValue: string;
  currencyCode: string;
  probability: number;
  expectedCloseDate: string | null;
  closedAt: string | null;
  stageName: string | null;
  stageType: string | null;
  stageColor: string | null;
}

export interface CustomerActivity {
  id: string;
  title: string;
  typeName: string | null;
  status: string;
  priority: string;
  startsAt: string | null;
  dueAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface CustomerQuotation {
  id: string;
  number: string;
  status: string;
  versionNumber: number | null;
  issueDate: string | null;
  validUntil: string | null;
  grandTotal: string;
  currencyCode: string;
  createdAt: string;
}

export interface CustomerOrder {
  id: string;
  number: string;
  status: string;
  paymentStatus: string;
  deliveryStatus: string;
  orderDate: string;
  grandTotal: string;
  currencyCode: string;
}

export interface CustomerPayment {
  id: string;
  paymentNumber: string;
  receivedAt: string;
  amount: string;
  unallocatedAmount: string;
  currencyCode: string;
  paymentMethod: string | null;
  referenceNumber: string | null;
  status: string;
}

export interface CustomerReceivable {
  id: string;
  orderId: string;
  orderNumber: string | null;
  dueDate: string;
  originalAmount: string;
  outstandingAmount: string;
  currencyCode: string;
  status: string;
}

export interface CustomerAttachment {
  id: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  storageBucket: string;
  storagePath: string;
  uploadedAt: string | null;
  createdAt: string;
  categoryName: string | null;
}

export interface CustomerNote {
  id: string;
  title: string | null;
  contentPlain: string | null;
  isPinned: boolean;
  createdBy: string;
  authorName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerComment {
  id: string;
  parentCommentId: string | null;
  contentPlain: string;
  createdBy: string;
  authorName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDetail extends CustomerListRow {
  tradingName: string | null;
  estimatedRevenue: string;
  companySize: string | null;
  notesPlain: string | null;
  countryCode: string | null;
  district: string | null;
  ward: string | null;
  postalCode: string | null;
  latitude: string | null;
  longitude: string | null;
  firstPurchaseAt: string | null;
  lastPurchaseAt: string | null;
  addresses: CustomerAddress[];
  contacts: CustomerContact[];
  opportunities: CustomerOpportunity[];
  activities: CustomerActivity[];
  quotations: CustomerQuotation[];
  orders: CustomerOrder[];
  payments: CustomerPayment[];
  receivables: CustomerReceivable[];
  attachments: CustomerAttachment[];
  notes: CustomerNote[];
  comments: CustomerComment[];
}

export type CustomerDetailSection =
  | "overview"
  | "contacts"
  | "opportunities"
  | "activities"
  | "quotations"
  | "orders"
  | "finance"
  | "files"
  | "notes"
  | "custom"
  | "duplicates";

export interface CustomerDuplicateSuggestion {
  id: string;
  code: string;
  name: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  confidence: "exact" | "likely" | "none" | "possible";
  score: number;
  matchedFields: readonly string[];
  conflictingFields: readonly string[];
}

interface RawRelation {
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

function safeSort(value: string | undefined): CustomerSortKey {
  const allowed = new Set<CustomerSortKey>([
    "code",
    "name",
    "created_at",
    "updated_at",
    "last_interaction_at",
    "total_revenue",
    "total_receivable",
  ]);
  return allowed.has(value as CustomerSortKey)
    ? (value as CustomerSortKey)
    : "updated_at";
}

function mapTagLinks(value: unknown): CustomerTag[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((link) => {
    const tag = relationOne(
      (link as { tags?: RawRelation | RawRelation[] | null }).tags,
    );
    if (!tag || typeof tag.id !== "string" || typeof tag.name !== "string") {
      return [];
    }
    return [
      {
        id: tag.id,
        name: tag.name,
        color: typeof tag.color === "string" ? tag.color : null,
      },
    ];
  });
}

async function getMemberNameMap(
  organizationId: string,
  membershipIds: readonly string[],
) {
  const supabase = await createServerSupabaseClient();
  const uniqueIds = [...new Set(membershipIds.filter(Boolean))];
  if (!supabase || uniqueIds.length === 0) return new Map<string, string>();

  const { data: memberships } = await supabase
    .from("memberships")
    .select("id, user_id")
    .eq("organization_id", organizationId)
    .in("id", uniqueIds);
  const membershipRows = (memberships ?? []) as Array<{
    id: string;
    user_id: string;
  }>;
  const userIds = [...new Set(membershipRows.map((row) => row.user_id))];
  if (userIds.length === 0) return new Map<string, string>();

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, display_name")
    .in("id", userIds);
  const profileMap = new Map(
    ((profiles ?? []) as Array<{ id: string; display_name: string | null }>).map(
      (profile) => [
        profile.id,
        profile.display_name?.trim() || "Thành viên",
      ],
    ),
  );

  return new Map(
    membershipRows.map((membership) => [
      membership.id,
      profileMap.get(membership.user_id) ?? "Thành viên",
    ]),
  );
}

function mapCustomerRow(
  row: Record<string, unknown>,
  memberNames: ReadonlyMap<string, string>,
): CustomerListRow {
  const type = relationOne(
    row.customer_types as RawRelation | RawRelation[] | null,
  );
  const source = relationOne(
    row.customer_sources as RawRelation | RawRelation[] | null,
  );
  const team = relationOne(row.teams as RawRelation | RawRelation[] | null);
  const ownerMembershipId =
    typeof row.owner_membership_id === "string"
      ? row.owner_membership_id
      : null;

  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    shortName: typeof row.short_name === "string" ? row.short_name : null,
    customerTypeId:
      typeof row.customer_type_id === "string" ? row.customer_type_id : null,
    customerTypeName: typeof type?.name === "string" ? type.name : null,
    sourceId: typeof row.source_id === "string" ? row.source_id : null,
    sourceName: typeof source?.name === "string" ? source.name : null,
    taxId: typeof row.tax_id === "string" ? row.tax_id : null,
    phone: typeof row.phone === "string" ? row.phone : null,
    email: typeof row.email === "string" ? row.email : null,
    website: typeof row.website === "string" ? row.website : null,
    industry: typeof row.industry === "string" ? row.industry : null,
    province: typeof row.province === "string" ? row.province : null,
    status: String(row.status),
    ownerMembershipId,
    ownerName: ownerMembershipId
      ? memberNames.get(ownerMembershipId) ?? null
      : null,
    teamId: typeof row.team_id === "string" ? row.team_id : null,
    teamName: typeof team?.name === "string" ? team.name : null,
    tags: mapTagLinks(row.customer_tags),
    lastInteractionAt:
      typeof row.last_interaction_at === "string"
        ? row.last_interaction_at
        : null,
    totalRevenue: stringValue(row.total_revenue),
    totalReceivable: stringValue(row.total_receivable),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: typeof row.deleted_at === "string" ? row.deleted_at : null,
  };
}

export async function getCustomerList(
  context: ActiveTenantContext,
  filters: CustomerListFilters = {},
): Promise<CustomerListResult> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const page = positiveInteger(filters.page, 1);
  const pageSize = Math.min(
    positiveInteger(filters.pageSize, DEFAULT_PAGE_SIZE),
    MAX_PAGE_SIZE,
  );
  const sort = safeSort(filters.sort);
  const direction = filters.direction === "asc" ? "asc" : "desc";
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let taggedCustomerIds: string[] | null = null;
  if (filters.tagId) {
    const { data: links, error: tagError } = await supabase
      .from("customer_tags")
      .select("customer_id")
      .eq("organization_id", context.organizationId)
      .eq("tag_id", filters.tagId);
    if (tagError) {
      throw new Error(`Không thể lọc theo thẻ: ${tagError.message}`);
    }
    taggedCustomerIds = (links ?? []).map((link) => link.customer_id as string);
    if (taggedCustomerIds.length === 0) {
      return {
        rows: [],
        total: 0,
        page,
        pageSize,
        pageCount: 1,
        sort,
        direction,
      };
    }
  }

  let query = supabase
    .from("customers")
    .select(
      [
        "id",
        "code",
        "name",
        "short_name",
        "customer_type_id",
        "source_id",
        "tax_id",
        "phone",
        "email",
        "website",
        "industry",
        "province",
        "status",
        "owner_membership_id",
        "team_id",
        "last_interaction_at",
        "total_revenue",
        "total_receivable",
        "created_at",
        "updated_at",
        "deleted_at",
        "customer_types(name)",
        "customer_sources(name)",
        "teams(name)",
        "customer_tags(tags(id,name,color))",
      ].join(","),
      { count: "exact" },
    )
    .eq("organization_id", context.organizationId);

  query = filters.deleted
    ? query.not("deleted_at", "is", null)
    : query.is("deleted_at", null);

  const search = filters.search?.trim();
  if (search) {
    query = query.textSearch("search_vector", search, {
      config: "simple",
      type: "websearch",
    });
  }
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.customerTypeId) {
    query = query.eq("customer_type_id", filters.customerTypeId);
  }
  if (filters.sourceId) query = query.eq("source_id", filters.sourceId);
  if (filters.ownerMembershipId) {
    query = query.eq("owner_membership_id", filters.ownerMembershipId);
  }
  if (filters.teamId) query = query.eq("team_id", filters.teamId);
  if (filters.province?.trim()) {
    query = query.eq("province", filters.province.trim());
  }
  if (taggedCustomerIds) query = query.in("id", taggedCustomerIds);

  const { data, error, count } = await query
    .order(sort, { ascending: direction === "asc", nullsFirst: false })
    .range(from, to);

  if (error) {
    throw new Error(`Không thể tải danh sách khách hàng: ${error.message}`);
  }

  const rawRows = (data ?? []) as unknown as Record<string, unknown>[];
  const memberNames = await getMemberNameMap(
    context.organizationId,
    rawRows.flatMap((row) =>
      typeof row.owner_membership_id === "string"
        ? [row.owner_membership_id]
        : [],
    ),
  );
  const total = count ?? 0;

  return {
    rows: rawRows.map((row) => mapCustomerRow(row, memberNames)),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
    sort,
    direction,
  };
}

export async function getCustomerFormOptions(
  context: ActiveTenantContext,
): Promise<CustomerFormOptions> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const [
    typesResult,
    sourcesResult,
    tagsResult,
    teamsResult,
    membersResult,
    settingsResult,
  ] = await Promise.all([
      supabase
        .from("customer_types")
        .select("id, key, name, color, tax_code_subject")
        .eq("organization_id", context.organizationId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("sort_order"),
      supabase
        .from("customer_sources")
        .select("id, key, name")
        .eq("organization_id", context.organizationId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("sort_order"),
      supabase
        .from("tags")
        .select("id, name, color")
        .eq("organization_id", context.organizationId)
        .is("deleted_at", null)
        .order("name"),
      supabase
        .from("teams")
        .select("id, name")
        .eq("organization_id", context.organizationId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("name"),
      supabase
        .from("memberships")
        .select("id, user_id")
        .eq("organization_id", context.organizationId)
        .eq("status", "active")
        .order("created_at"),
      supabase
        .from("organization_settings")
        .select(
          "require_tax_code_for_business_customer, require_tax_code_for_individual_customer",
        )
        .eq("organization_id", context.organizationId)
        .single(),
    ]);

  const firstError = [
    typesResult.error,
    sourcesResult.error,
    tagsResult.error,
    teamsResult.error,
    membersResult.error,
    settingsResult.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải dữ liệu biểu mẫu: ${firstError.message}`);
  }

  const memberRows = (membersResult.data ?? []) as Array<{
    id: string;
    user_id: string;
  }>;
  const userIds = memberRows.map((row) => row.user_id);
  const profileResult =
    userIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, display_name")
          .in("id", userIds)
      : { data: [], error: null };
  if (profileResult.error) {
    throw new Error(`Không thể tải người phụ trách: ${profileResult.error.message}`);
  }
  const names = new Map(
    ((profileResult.data ?? []) as Array<{
      id: string;
      display_name: string | null;
    }>).map((profile) => [
      profile.id,
      profile.display_name?.trim() || "Thành viên",
    ]),
  );

  return {
    customerTypes: (typesResult.data ?? []).map((row) => ({
      id: row.id as string,
      key: row.key as string,
      name: row.name as string,
      color: (row.color as string | null) ?? null,
      taxCodeSubject:
        row.tax_code_subject === "individual" ? "individual" : "business",
    })),
    sources: (sourcesResult.data ?? []).map((row) => ({
      id: row.id as string,
      key: row.key as string,
      name: row.name as string,
    })),
    tags: (tagsResult.data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      color: (row.color as string | null) ?? null,
    })),
    teams: (teamsResult.data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
    })),
    members: memberRows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      name: names.get(row.user_id) ?? "Thành viên",
    })),
    taxCodePolicy: {
      requireForBusiness:
        settingsResult.data?.require_tax_code_for_business_customer !== false,
      requireForIndividual:
        settingsResult.data?.require_tax_code_for_individual_customer === true,
    },
  };
}

export async function getCustomerSavedViews(
  context: ActiveTenantContext,
): Promise<CustomerSavedView[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const { data, error } = await supabase
    .from("saved_views")
    .select(
      "id, owner_user_id, name, configuration, is_default, is_shared, updated_at",
    )
    .eq("organization_id", context.organizationId)
    .eq("entity_type", "customer")
    .is("deleted_at", null)
    .order("is_default", { ascending: false })
    .order("updated_at", { ascending: false });
  if (error) {
    throw new Error(`Không thể tải bộ lọc đã lưu: ${error.message}`);
  }

  return (data ?? []).map((row) => {
    const rawConfiguration =
      row.configuration &&
      typeof row.configuration === "object" &&
      !Array.isArray(row.configuration)
        ? (row.configuration as Record<string, unknown>)
        : {};
    const configuration = Object.fromEntries(
      Object.entries(rawConfiguration).flatMap(([key, value]) =>
        typeof value === "string" ? [[key, value]] : [],
      ),
    );
    return {
      id: row.id as string,
      name: row.name as string,
      configuration,
      isDefault: Boolean(row.is_default),
      isShared: Boolean(row.is_shared),
      isOwner: row.owner_user_id === context.userId,
    };
  });
}

async function authorNameMap(userIds: readonly string[]) {
  const supabase = await createServerSupabaseClient();
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  if (!supabase || uniqueIds.length === 0) return new Map<string, string>();
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name")
    .in("id", uniqueIds);
  return new Map(
    ((data ?? []) as Array<{ id: string; display_name: string | null }>).map(
      (row) => [row.id, row.display_name?.trim() || "Thành viên"],
    ),
  );
}

export async function getCustomerDetail(
  context: ActiveTenantContext,
  customerId: string,
  section: CustomerDetailSection = "overview",
): Promise<CustomerDetail | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const { data: customerData, error: customerError } = await supabase
    .from("customers")
    .select(
      [
        "*",
        "customer_types(name)",
        "customer_sources(name)",
        "teams(name)",
        "customer_tags(tags(id,name,color))",
      ].join(","),
    )
    .eq("organization_id", context.organizationId)
    .eq("id", customerId)
    .maybeSingle();

  if (customerError) {
    throw new Error(`Không thể tải khách hàng: ${customerError.message}`);
  }
  if (!customerData) return null;

  const customer = customerData as unknown as Record<string, unknown>;
  const emptyListResult = { data: [] as Record<string, unknown>[], error: null };
  const emptySingleResult = { data: null, error: null };
  const [
    addressesResult,
    contactsResult,
    opportunitiesResult,
    activitiesResult,
    quotationsResult,
    ordersResult,
    paymentsResult,
    receivablesResult,
    attachmentsResult,
    notesResult,
    threadResult,
  ] = await Promise.all([
    section === "overview" ? supabase
      .from("customer_addresses")
      .select("*")
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("is_primary", { ascending: false })
      .order("created_at") : Promise.resolve(emptyListResult),
    section === "contacts" ? supabase
      .from("contacts")
      .select(
        "id, full_name, job_title, department_name, phone, email, is_primary, is_decision_maker, status",
      )
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("is_primary", { ascending: false })
      .order("full_name") : Promise.resolve(emptyListResult),
    section === "opportunities" ? supabase
      .from("opportunities")
      .select(
        "id, code, name, expected_value, currency_code, probability, expected_close_date, closed_at, pipeline_stages(name,stage_type,color)",
      )
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(100) : Promise.resolve(emptyListResult),
    section === "activities" ? supabase
      .from("activities")
      .select(
        "id, title, status, priority, starts_at, due_at, completed_at, created_at, activity_types(name)",
      )
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100) : Promise.resolve(emptyListResult),
    section === "quotations" ? supabase
      .from("quotations")
      .select(
        "id, number, status, created_at, quotation_versions!quotations_current_version_fk(version_number,issue_date,valid_until,grand_total,currency_code)",
      )
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100) : Promise.resolve(emptyListResult),
    section === "orders" ? supabase
      .from("orders")
      .select(
        "id, number, status, payment_status, delivery_status, order_date, grand_total, currency_code",
      )
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("order_date", { ascending: false })
      .limit(100) : Promise.resolve(emptyListResult),
    section === "finance" ? supabase
      .from("payments")
      .select(
        "id, payment_number, received_at, amount, unallocated_amount, currency_code, payment_method, reference_number, status",
      )
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .order("received_at", { ascending: false })
      .limit(100) : Promise.resolve(emptyListResult),
    section === "finance" ? supabase
      .from("receivables")
      .select(
        "id, order_id, due_date, original_amount, outstanding_amount, currency_code, status, orders(number)",
      )
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .order("due_date", { ascending: false })
      .limit(100) : Promise.resolve(emptyListResult),
    section === "files" ? supabase
      .from("attachments")
      .select(
        "id, original_file_name, mime_type, size_bytes, status, storage_bucket, storage_path, uploaded_at, created_at, file_categories(name), attachment_links!inner(entity_type,entity_id)",
      )
      .eq("organization_id", context.organizationId)
      .eq("attachment_links.entity_type", "customer")
      .eq("attachment_links.entity_id", customerId)
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(100) : Promise.resolve(emptyListResult),
    section === "notes" ? supabase
      .from("notes")
      .select(
        "id, title, content_plain, is_pinned, created_by, created_at, updated_at",
      )
      .eq("organization_id", context.organizationId)
      .eq("entity_type", "customer")
      .eq("entity_id", customerId)
      .is("deleted_at", null)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100) : Promise.resolve(emptyListResult),
    section === "notes" ? supabase
      .from("discussion_threads")
      .select("id")
      .eq("organization_id", context.organizationId)
      .eq("entity_type", "customer")
      .eq("entity_id", customerId)
      .is("archived_at", null)
      .maybeSingle() : Promise.resolve(emptySingleResult),
  ]);

  const relatedResults = [
    addressesResult,
    contactsResult,
    opportunitiesResult,
    activitiesResult,
    quotationsResult,
    ordersResult,
    paymentsResult,
    receivablesResult,
    attachmentsResult,
    notesResult,
  ];
  const relatedError = relatedResults.map((result) => result.error).find(Boolean);
  if (relatedError) {
    throw new Error(`Không thể tải hồ sơ 360°: ${relatedError.message}`);
  }
  if (threadResult.error) {
    throw new Error(`Không thể tải thảo luận: ${threadResult.error.message}`);
  }

  let rawComments: Record<string, unknown>[] = [];
  const threadId = (threadResult.data as { id?: string } | null)?.id;
  if (threadId) {
    const { data, error } = await supabase
      .from("comments")
      .select(
        "id, parent_comment_id, content_plain, created_by, created_at, updated_at",
      )
      .eq("organization_id", context.organizationId)
      .eq("thread_id", threadId)
      .is("deleted_at", null)
      .order("created_at");
    if (error) throw new Error(`Không thể tải bình luận: ${error.message}`);
    rawComments = (data ?? []) as unknown as Record<string, unknown>[];
  }

  const rawNotes = (notesResult.data ?? []) as unknown as Record<
    string,
    unknown
  >[];
  const authors = await authorNameMap([
    ...rawNotes.map((row) => String(row.created_by)),
    ...rawComments.map((row) => String(row.created_by)),
  ]);
  const memberNames = await getMemberNameMap(context.organizationId, [
    typeof customer.owner_membership_id === "string"
      ? customer.owner_membership_id
      : "",
  ]);
  const base = mapCustomerRow(customer, memberNames);

  return {
    ...base,
    tradingName:
      typeof customer.trading_name === "string" ? customer.trading_name : null,
    estimatedRevenue: stringValue(customer.estimated_revenue),
    companySize:
      typeof customer.company_size === "string" ? customer.company_size : null,
    notesPlain:
      typeof customer.notes_plain === "string" ? customer.notes_plain : null,
    countryCode:
      typeof customer.country_code === "string" ? customer.country_code : null,
    district: typeof customer.district === "string" ? customer.district : null,
    ward: typeof customer.ward === "string" ? customer.ward : null,
    postalCode:
      typeof customer.postal_code === "string" ? customer.postal_code : null,
    latitude:
      customer.latitude === null || customer.latitude === undefined
        ? null
        : stringValue(customer.latitude),
    longitude:
      customer.longitude === null || customer.longitude === undefined
        ? null
        : stringValue(customer.longitude),
    firstPurchaseAt:
      typeof customer.first_purchase_at === "string"
        ? customer.first_purchase_at
        : null,
    lastPurchaseAt:
      typeof customer.last_purchase_at === "string"
        ? customer.last_purchase_at
        : null,
    addresses: ((addressesResult.data ?? []) as Record<string, unknown>[]).map(
      (row) => ({
        id: String(row.id),
        addressType: String(row.address_type),
        label: typeof row.label === "string" ? row.label : null,
        recipientName:
          typeof row.recipient_name === "string" ? row.recipient_name : null,
        phone: typeof row.phone === "string" ? row.phone : null,
        line1: String(row.line1),
        line2: typeof row.line2 === "string" ? row.line2 : null,
        ward: typeof row.ward === "string" ? row.ward : null,
        district: typeof row.district === "string" ? row.district : null,
        province: typeof row.province === "string" ? row.province : null,
        postalCode:
          typeof row.postal_code === "string" ? row.postal_code : null,
        countryCode: String(row.country_code),
        isPrimary: Boolean(row.is_primary),
      }),
    ),
    contacts: ((contactsResult.data ?? []) as Record<string, unknown>[]).map(
      (row) => ({
        id: String(row.id),
        fullName: String(row.full_name),
        jobTitle: typeof row.job_title === "string" ? row.job_title : null,
        departmentName:
          typeof row.department_name === "string"
            ? row.department_name
            : null,
        phone: typeof row.phone === "string" ? row.phone : null,
        email: typeof row.email === "string" ? row.email : null,
        isPrimary: Boolean(row.is_primary),
        isDecisionMaker: Boolean(row.is_decision_maker),
        status: String(row.status),
      }),
    ),
    opportunities: (
      (opportunitiesResult.data ?? []) as unknown as Record<string, unknown>[]
    ).map((row) => {
      const stage = relationOne(
        row.pipeline_stages as RawRelation | RawRelation[] | null,
      );
      return {
        id: String(row.id),
        code: String(row.code),
        name: String(row.name),
        expectedValue: stringValue(row.expected_value),
        currencyCode: String(row.currency_code),
        probability: Number(row.probability ?? 0),
        expectedCloseDate:
          typeof row.expected_close_date === "string"
            ? row.expected_close_date
            : null,
        closedAt: typeof row.closed_at === "string" ? row.closed_at : null,
        stageName: typeof stage?.name === "string" ? stage.name : null,
        stageType:
          typeof stage?.stage_type === "string" ? stage.stage_type : null,
        stageColor: typeof stage?.color === "string" ? stage.color : null,
      };
    }),
    activities: (
      (activitiesResult.data ?? []) as unknown as Record<string, unknown>[]
    ).map((row) => {
      const type = relationOne(
        row.activity_types as RawRelation | RawRelation[] | null,
      );
      return {
        id: String(row.id),
        title: String(row.title),
        typeName: typeof type?.name === "string" ? type.name : null,
        status: String(row.status),
        priority: String(row.priority),
        startsAt: typeof row.starts_at === "string" ? row.starts_at : null,
        dueAt: typeof row.due_at === "string" ? row.due_at : null,
        completedAt:
          typeof row.completed_at === "string" ? row.completed_at : null,
        createdAt: String(row.created_at),
      };
    }),
    quotations: (
      (quotationsResult.data ?? []) as unknown as Record<string, unknown>[]
    ).map((row) => {
      const version = relationOne(
        row.quotation_versions as RawRelation | RawRelation[] | null,
      );
      return {
        id: String(row.id),
        number: String(row.number),
        status: String(row.status),
        versionNumber:
          typeof version?.version_number === "number"
            ? version.version_number
            : null,
        issueDate:
          typeof version?.issue_date === "string" ? version.issue_date : null,
        validUntil:
          typeof version?.valid_until === "string"
            ? version.valid_until
            : null,
        grandTotal: stringValue(version?.grand_total),
        currencyCode:
          typeof version?.currency_code === "string"
            ? version.currency_code
            : context.currencyCode,
        createdAt: String(row.created_at),
      };
    }),
    orders: ((ordersResult.data ?? []) as Record<string, unknown>[]).map(
      (row) => ({
        id: String(row.id),
        number: String(row.number),
        status: String(row.status),
        paymentStatus: String(row.payment_status),
        deliveryStatus: String(row.delivery_status),
        orderDate: String(row.order_date),
        grandTotal: stringValue(row.grand_total),
        currencyCode: String(row.currency_code),
      }),
    ),
    payments: ((paymentsResult.data ?? []) as Record<string, unknown>[]).map(
      (row) => ({
        id: String(row.id),
        paymentNumber: String(row.payment_number),
        receivedAt: String(row.received_at),
        amount: stringValue(row.amount),
        unallocatedAmount: stringValue(row.unallocated_amount),
        currencyCode: String(row.currency_code),
        paymentMethod:
          typeof row.payment_method === "string" ? row.payment_method : null,
        referenceNumber:
          typeof row.reference_number === "string"
            ? row.reference_number
            : null,
        status: String(row.status),
      }),
    ),
    receivables: (
      (receivablesResult.data ?? []) as unknown as Record<string, unknown>[]
    ).map((row) => {
      const order = relationOne(
        row.orders as RawRelation | RawRelation[] | null,
      );
      return {
        id: String(row.id),
        orderId: String(row.order_id),
        orderNumber:
          typeof order?.number === "string" ? order.number : null,
        dueDate: String(row.due_date),
        originalAmount: stringValue(row.original_amount),
        outstandingAmount: stringValue(row.outstanding_amount),
        currencyCode: String(row.currency_code),
        status: String(row.status),
      };
    }),
    attachments: (
      (attachmentsResult.data ?? []) as unknown as Record<string, unknown>[]
    ).map((row) => {
      const category = relationOne(
        row.file_categories as RawRelation | RawRelation[] | null,
      );
      return {
        id: String(row.id),
        originalFileName: String(row.original_file_name),
        mimeType: String(row.mime_type),
        sizeBytes: Number(row.size_bytes ?? 0),
        status: String(row.status),
        storageBucket: String(row.storage_bucket),
        storagePath: String(row.storage_path),
        uploadedAt:
          typeof row.uploaded_at === "string" ? row.uploaded_at : null,
        createdAt: String(row.created_at),
        categoryName:
          typeof category?.name === "string" ? category.name : null,
      };
    }),
    notes: rawNotes.map((row) => ({
      id: String(row.id),
      title: typeof row.title === "string" ? row.title : null,
      contentPlain:
        typeof row.content_plain === "string" ? row.content_plain : null,
      isPinned: Boolean(row.is_pinned),
      createdBy: String(row.created_by),
      authorName: authors.get(String(row.created_by)) ?? null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    })),
    comments: rawComments.map((row) => ({
      id: String(row.id),
      parentCommentId:
        typeof row.parent_comment_id === "string"
          ? row.parent_comment_id
          : null,
      contentPlain: String(row.content_plain),
      createdBy: String(row.created_by),
      authorName: authors.get(String(row.created_by)) ?? null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    })),
  };
}

export async function getCustomerDuplicateSuggestions(
  context: ActiveTenantContext,
  customerId: string,
): Promise<CustomerDuplicateSuggestion[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const { data: sourceData, error: sourceError } = await supabase
    .from("customers")
    .select(
      "id, code, name, short_name, trading_name, tax_id, normalized_tax_id, email, normalized_email, phone, normalized_phone, website, billing_address",
    )
    .eq("organization_id", context.organizationId)
    .eq("id", customerId)
    .is("deleted_at", null)
    .maybeSingle();
  if (sourceError) {
    throw new Error(`Không thể kiểm tra trùng lặp: ${sourceError.message}`);
  }
  if (!sourceData) return [];

  const source = sourceData as Record<string, unknown>;
  const candidateMap = new Map<string, Record<string, unknown>>();
  const exactFilters = [
    ["normalized_tax_id", source.normalized_tax_id],
    ["normalized_email", source.normalized_email],
    ["normalized_phone", source.normalized_phone],
  ] as const;

  for (const [column, rawValue] of exactFilters) {
    if (typeof rawValue !== "string" || !rawValue) continue;
    const { data, error } = await supabase
      .from("customers")
      .select("id, code, name, short_name, trading_name, tax_id, email, phone, website, billing_address")
      .eq("organization_id", context.organizationId)
      .eq(column, rawValue)
      .neq("id", customerId)
      .is("deleted_at", null)
      .limit(100);
    if (error) {
      throw new Error(`Không thể kiểm tra trùng lặp: ${error.message}`);
    }
    for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
      candidateMap.set(String(row.id), row);
    }
  }

  const sourceName = String(source.name);
  const firstWord = sourceName.trim().split(/\s+/u)[0];
  if (firstWord.length >= 2) {
    const escaped = firstWord.replace(/[%_\\]/g, "\\$&");
    const { data, error } = await supabase
      .from("customers")
      .select("id, code, name, short_name, trading_name, tax_id, email, phone, website, billing_address")
      .eq("organization_id", context.organizationId)
      .neq("id", customerId)
      .is("deleted_at", null)
      .ilike("name", `%${escaped}%`)
      .limit(200);
    if (error) {
      throw new Error(`Không thể kiểm tra tên gần giống: ${error.message}`);
    }
    for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
      candidateMap.set(String(row.id), row);
    }
  }

  return [...candidateMap.values()]
    .map((candidate): CustomerDuplicateSuggestion => {
      const score = scoreCustomerDuplicate(
        {
          name: sourceName,
          shortName:
            typeof source.short_name === "string" ? source.short_name : undefined,
          tradingName:
            typeof source.trading_name === "string"
              ? source.trading_name
              : undefined,
          address:
            source.billing_address &&
            typeof source.billing_address === "object" &&
            !Array.isArray(source.billing_address) &&
            "line1" in source.billing_address
              ? String(source.billing_address.line1 ?? "")
              : undefined,
          taxCode:
            typeof source.tax_id === "string" ? source.tax_id : undefined,
          email: typeof source.email === "string" ? source.email : undefined,
          phone: typeof source.phone === "string" ? source.phone : undefined,
          website:
            typeof source.website === "string" ? source.website : undefined,
        },
        {
          name: String(candidate.name),
          shortName:
            typeof candidate.short_name === "string"
              ? candidate.short_name
              : undefined,
          tradingName:
            typeof candidate.trading_name === "string"
              ? candidate.trading_name
              : undefined,
          address:
            candidate.billing_address &&
            typeof candidate.billing_address === "object" &&
            !Array.isArray(candidate.billing_address) &&
            "line1" in candidate.billing_address
              ? String(candidate.billing_address.line1 ?? "")
              : undefined,
          taxCode:
            typeof candidate.tax_id === "string"
              ? candidate.tax_id
              : undefined,
          email:
            typeof candidate.email === "string"
              ? candidate.email
              : undefined,
          phone:
            typeof candidate.phone === "string"
              ? candidate.phone
              : undefined,
          website:
            typeof candidate.website === "string"
              ? candidate.website
              : undefined,
        },
      );
      return {
        id: String(candidate.id),
        code: String(candidate.code),
        name: String(candidate.name),
        taxId:
          typeof candidate.tax_id === "string" ? candidate.tax_id : null,
        email: typeof candidate.email === "string" ? candidate.email : null,
        phone: typeof candidate.phone === "string" ? candidate.phone : null,
        website:
          typeof candidate.website === "string" ? candidate.website : null,
        confidence: score.confidence,
        score: score.score,
        matchedFields: score.matchedFields,
        conflictingFields: score.conflictingFields,
      };
    })
    .filter((candidate) => candidate.score >= 30)
    .sort((left, right) => right.score - left.score)
    .slice(0, 20);
}

export async function getCustomersForExport(
  context: ActiveTenantContext,
  filters: Omit<CustomerListFilters, "page" | "pageSize"> = {},
) {
  const rows: CustomerListRow[] = [];
  for (let page = 1; ; page += 1) {
    const result = await getCustomerList(context, {
      ...filters,
      page,
      pageSize: MAX_PAGE_SIZE,
    });
    rows.push(...result.rows);
    if (page >= result.pageCount) return rows;
  }
}
