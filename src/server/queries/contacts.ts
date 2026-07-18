import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import {
  duplicateTextSimilarity,
  normalizeEmail,
  normalizePhone,
} from "@/src/lib/duplicates";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

export type ContactSortKey =
  | "full_name"
  | "created_at"
  | "updated_at"
  | "birth_date";

export interface ContactListFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  customerId?: string;
  status?: string;
  ownerMembershipId?: string;
  teamId?: string;
  role?: "decision_maker" | "influencer" | "primary";
  deleted?: boolean;
  sort?: string;
  direction?: string;
}

export interface ContactTag {
  id: string;
  name: string;
  color: string | null;
}

export interface ContactListRow {
  id: string;
  customerId: string;
  customerCode: string | null;
  customerName: string;
  fullName: string;
  jobTitle: string | null;
  departmentName: string | null;
  phone: string | null;
  secondaryPhone: string | null;
  email: string | null;
  zalo: string | null;
  birthDate: string | null;
  isDecisionMaker: boolean;
  isInfluencer: boolean;
  isPrimary: boolean;
  consentStatus: string | null;
  status: string;
  notesPlain: string | null;
  ownerMembershipId: string | null;
  teamId: string | null;
  tags: ContactTag[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ContactListResult {
  rows: ContactListRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  sort: ContactSortKey;
  direction: "asc" | "desc";
}

export interface ContactCustomerOption {
  id: string;
  code: string;
  name: string;
  ownerMembershipId: string | null;
  teamId: string | null;
}

export interface ContactDuplicateSuggestion {
  id: string;
  customerId: string;
  customerName: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  matchedFields: string[];
  nameSimilarity: number;
  score: number;
}

type RawRecord = Record<string, unknown>;

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function positiveInteger(value: number | undefined, fallback: number) {
  return Number.isSafeInteger(value) && (value ?? 0) > 0 ? value! : fallback;
}

function safeSort(value: string | undefined): ContactSortKey {
  const allowed = new Set<ContactSortKey>([
    "full_name",
    "created_at",
    "updated_at",
    "birth_date",
  ]);
  return allowed.has(value as ContactSortKey)
    ? (value as ContactSortKey)
    : "updated_at";
}

function mapTagLinks(value: unknown): ContactTag[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((link) => {
    const tag = relationOne(
      (link as { tags?: RawRecord | RawRecord[] | null }).tags,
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

function mapContact(row: RawRecord): ContactListRow {
  const customer = relationOne(
    row.customers as RawRecord | RawRecord[] | null,
  );
  const channels =
    row.communication_channels &&
    typeof row.communication_channels === "object" &&
    !Array.isArray(row.communication_channels)
      ? (row.communication_channels as Record<string, unknown>)
      : {};

  return {
    id: String(row.id),
    customerId: String(row.customer_id),
    customerCode:
      typeof customer?.code === "string" ? customer.code : null,
    customerName:
      typeof customer?.name === "string" ? customer.name : "Khách hàng",
    fullName: String(row.full_name),
    jobTitle: typeof row.job_title === "string" ? row.job_title : null,
    departmentName:
      typeof row.department_name === "string" ? row.department_name : null,
    phone: typeof row.phone === "string" ? row.phone : null,
    secondaryPhone:
      typeof channels.secondary_phone === "string"
        ? channels.secondary_phone
        : null,
    email: typeof row.email === "string" ? row.email : null,
    zalo: typeof channels.zalo === "string" ? channels.zalo : null,
    birthDate: typeof row.birth_date === "string" ? row.birth_date : null,
    isDecisionMaker: Boolean(row.is_decision_maker),
    isInfluencer: Boolean(row.is_influencer),
    isPrimary: Boolean(row.is_primary),
    consentStatus:
      typeof row.consent_status === "string" ? row.consent_status : null,
    status: String(row.status),
    notesPlain:
      typeof row.notes_plain === "string" ? row.notes_plain : null,
    ownerMembershipId:
      typeof row.owner_membership_id === "string"
        ? row.owner_membership_id
        : null,
    teamId: typeof row.team_id === "string" ? row.team_id : null,
    tags: mapTagLinks(row.contact_tags),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: typeof row.deleted_at === "string" ? row.deleted_at : null,
  };
}

export async function getContactList(
  context: ActiveTenantContext,
  filters: ContactListFilters = {},
): Promise<ContactListResult> {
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

  let query = supabase
    .from("contacts")
    .select(
      [
        "id",
        "customer_id",
        "owner_membership_id",
        "team_id",
        "full_name",
        "job_title",
        "department_name",
        "phone",
        "email",
        "communication_channels",
        "birth_date",
        "is_decision_maker",
        "is_influencer",
        "is_primary",
        "status",
        "notes_plain",
        "consent_status",
        "created_at",
        "updated_at",
        "deleted_at",
        "customers!inner(code,name)",
        "contact_tags(tags(id,name,color))",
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
  if (filters.customerId) query = query.eq("customer_id", filters.customerId);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.ownerMembershipId) {
    query = query.eq("owner_membership_id", filters.ownerMembershipId);
  }
  if (filters.teamId) query = query.eq("team_id", filters.teamId);
  if (filters.role === "decision_maker") {
    query = query.eq("is_decision_maker", true);
  } else if (filters.role === "influencer") {
    query = query.eq("is_influencer", true);
  } else if (filters.role === "primary") {
    query = query.eq("is_primary", true);
  }

  const { data, error, count } = await query
    .order(sort, { ascending: direction === "asc", nullsFirst: false })
    .range(from, from + pageSize - 1);
  if (error) {
    throw new Error(`Không thể tải danh sách liên hệ: ${error.message}`);
  }
  const total = count ?? 0;
  return {
    rows: ((data ?? []) as unknown as RawRecord[]).map(mapContact),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
    sort,
    direction,
  };
}

export async function getContactDetail(
  context: ActiveTenantContext,
  contactId: string,
): Promise<ContactListRow | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const { data, error } = await supabase
    .from("contacts")
    .select(
      [
        "*",
        "customers!inner(code,name)",
        "contact_tags(tags(id,name,color))",
      ].join(","),
    )
    .eq("organization_id", context.organizationId)
    .eq("id", contactId)
    .maybeSingle();
  if (error) throw new Error(`Không thể tải liên hệ: ${error.message}`);
  return data ? mapContact(data as unknown as RawRecord) : null;
}

export async function getContactCustomerOptions(
  context: ActiveTenantContext,
  search?: string,
): Promise<ContactCustomerOption[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  let query = supabase
    .from("customers")
    .select("id, code, name, owner_membership_id, team_id")
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null)
    .order("name")
    .limit(200);
  if (search?.trim()) {
    query = query.textSearch("search_vector", search.trim(), {
      config: "simple",
      type: "websearch",
    });
  }
  const { data, error } = await query;
  if (error) {
    throw new Error(`Không thể tải danh sách khách hàng: ${error.message}`);
  }
  return ((data ?? []) as RawRecord[]).map((row) => ({
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    ownerMembershipId:
      typeof row.owner_membership_id === "string"
        ? row.owner_membership_id
        : null,
    teamId: typeof row.team_id === "string" ? row.team_id : null,
  }));
}

export async function getContactTagOptions(
  context: ActiveTenantContext,
): Promise<ContactTag[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const { data, error } = await supabase
    .from("tags")
    .select("id, name, color")
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null)
    .order("name")
    .limit(200);
  if (error) {
    throw new Error(`Không thể tải danh sách thẻ: ${error.message}`);
  }

  return ((data ?? []) as RawRecord[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    color: typeof row.color === "string" ? row.color : null,
  }));
}

export async function getContactDuplicateSuggestions(
  context: ActiveTenantContext,
  input: {
    contactId?: string;
    fullName: string;
    email?: string | null;
    phone?: string | null;
  },
): Promise<ContactDuplicateSuggestion[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const email = input.email ? normalizeEmail(input.email) : "";
  const phone = input.phone ? normalizePhone(input.phone) : "";
  const candidates = new Map<string, RawRecord>();

  for (const [column, value] of [
    ["normalized_email", email],
    ["normalized_phone", phone],
  ] as const) {
    if (!value) continue;
    let query = supabase
      .from("contacts")
      .select("id, customer_id, full_name, email, phone, customers(name)")
      .eq("organization_id", context.organizationId)
      .eq(column, value)
      .is("deleted_at", null)
      .limit(100);
    if (input.contactId) query = query.neq("id", input.contactId);
    const { data, error } = await query;
    if (error) {
      throw new Error(`Không thể kiểm tra liên hệ trùng: ${error.message}`);
    }
    for (const row of (data ?? []) as unknown as RawRecord[]) {
      candidates.set(String(row.id), row);
    }
  }

  const firstWord = input.fullName.trim().split(/\s+/u)[0];
  if (firstWord.length >= 2) {
    const escaped = firstWord.replace(/[%_\\]/g, "\\$&");
    let query = supabase
      .from("contacts")
      .select("id, customer_id, full_name, email, phone, customers(name)")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .ilike("full_name", `%${escaped}%`)
      .limit(200);
    if (input.contactId) query = query.neq("id", input.contactId);
    const { data, error } = await query;
    if (error) {
      throw new Error(`Không thể kiểm tra tên liên hệ: ${error.message}`);
    }
    for (const row of (data ?? []) as unknown as RawRecord[]) {
      candidates.set(String(row.id), row);
    }
  }

  return [...candidates.values()]
    .map((row): ContactDuplicateSuggestion => {
      const matchedFields: string[] = [];
      const candidateEmail =
        typeof row.email === "string" ? normalizeEmail(row.email) : "";
      const candidatePhone =
        typeof row.phone === "string" ? normalizePhone(row.phone) : "";
      if (email && email === candidateEmail) matchedFields.push("email");
      if (phone && phone === candidatePhone) matchedFields.push("phone");
      const nameSimilarity = duplicateTextSimilarity(
        input.fullName,
        String(row.full_name),
      );
      let score = nameSimilarity >= 85 ? 30 : nameSimilarity >= 70 ? 15 : 0;
      if (matchedFields.includes("email")) score += 50;
      if (matchedFields.includes("phone")) score += 40;
      const customer = relationOne(
        row.customers as RawRecord | RawRecord[] | null,
      );
      return {
        id: String(row.id),
        customerId: String(row.customer_id),
        customerName:
          typeof customer?.name === "string" ? customer.name : "Khách hàng",
        fullName: String(row.full_name),
        email: typeof row.email === "string" ? row.email : null,
        phone: typeof row.phone === "string" ? row.phone : null,
        matchedFields,
        nameSimilarity,
        score: Math.min(score, 100),
      };
    })
    .filter((row) => row.score >= 30)
    .sort((left, right) => right.score - left.score)
    .slice(0, 20);
}
