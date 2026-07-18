import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { hasPermission } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export const FILE_PAGE_SIZE = 24;

export const FILE_ENTITY_LABELS = {
  customer: "Khách hàng",
  contact: "Liên hệ",
  opportunity: "Cơ hội",
  activity: "Hoạt động",
  product: "Hàng hóa",
  quotation: "Báo giá",
  order: "Đơn hàng",
  delivery: "Giao hàng",
  payment: "Thanh toán",
} as const;

export type FileEntityType = keyof typeof FILE_ENTITY_LABELS;

export interface FileCategoryOption {
  id: string;
  name: string;
}

export interface FileUploadTarget {
  value: string;
  entityType: FileEntityType;
  entityId: string;
  label: string;
  groupLabel: string;
}

export interface FileListItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  categoryName: string | null;
  createdAt: string;
  uploadedAt: string | null;
  canDelete: boolean;
  links: Array<{
    entityType: string;
    entityId: string;
  }>;
}

export interface FilesPageData {
  files: FileListItem[];
  categories: FileCategoryOption[];
  uploadTargets: FileUploadTarget[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  query: string;
  categoryId: string | null;
}

interface ScopedRow {
  id: string;
  owner_membership_id?: string | null;
  team_id?: string | null;
}

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function canWriteScopedRow(
  context: ActiveTenantContext,
  permission: string,
  row: ScopedRow,
) {
  if (!hasPermission(context.permissions, permission)) return false;
  if (context.dataScope === "organization") return true;
  if (row.owner_membership_id === context.membershipId) return true;
  return (
    context.dataScope === "team" &&
    Boolean(row.team_id) &&
    context.teamIds.includes(row.team_id!)
  );
}

function normalizePage(value: string | undefined) {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export async function getFilesPageData(
  context: ActiveTenantContext,
  input: {
    page?: string;
    q?: string;
    categoryId?: string;
  },
): Promise<FilesPageData> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const page = normalizePage(input.page);
  const query = input.q?.trim().slice(0, 120) ?? "";
  const categoryId =
    input.categoryId && /^[0-9a-f-]{36}$/i.test(input.categoryId)
      ? input.categoryId
      : null;
  const from = (page - 1) * FILE_PAGE_SIZE;
  const to = from + FILE_PAGE_SIZE - 1;

  let attachmentsQuery = supabase
    .from("attachments")
    .select(
      "id, original_file_name, mime_type, size_bytes, status, uploaded_by, created_at, uploaded_at, file_categories(name), attachment_links(entity_type,entity_id)",
      { count: "exact" },
    )
    .eq("organization_id", context.organizationId)
    .neq("status", "deleted")
    .order("created_at", { ascending: false })
    .range(from, to);
  if (query) {
    attachmentsQuery = attachmentsQuery.ilike(
      "original_file_name",
      `%${query.replace(/[%_]/g, "\\$&")}%`,
    );
  }
  if (categoryId) {
    attachmentsQuery = attachmentsQuery.eq("category_id", categoryId);
  }

  const [
    attachmentsResult,
    categoriesResult,
    customersResult,
    contactsResult,
    opportunitiesResult,
    activitiesResult,
    productsResult,
    quotationsResult,
    ordersResult,
  ] = await Promise.all([
    attachmentsQuery,
    supabase
      .from("file_categories")
      .select("id, name")
      .eq("organization_id", context.organizationId)
      .eq("is_active", true)
      .order("name")
      .limit(100),
    supabase
      .from("customers")
      .select("id, code, name, owner_membership_id, team_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(15),
    supabase
      .from("contacts")
      .select("id, full_name, owner_membership_id, team_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(15),
    supabase
      .from("opportunities")
      .select("id, code, name, owner_membership_id, team_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(15),
    supabase
      .from("activities")
      .select("id, title, owner_membership_id, team_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(15),
    supabase
      .from("products")
      .select("id, sku, name")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(15),
    supabase
      .from("quotations")
      .select("id, number, owner_membership_id, team_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(15),
    supabase
      .from("orders")
      .select("id, number, owner_membership_id, team_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(15),
  ]);

  const primaryError = [
    attachmentsResult.error,
    categoriesResult.error,
  ].find(Boolean);
  if (primaryError) {
    throw new Error(`Không thể tải kho tệp: ${primaryError.message}`);
  }

  const uploadTargets: FileUploadTarget[] = [];
  function addTarget(
    entityType: FileEntityType,
    entityId: string,
    label: string,
  ) {
    uploadTargets.push({
      value: `${entityType}:${entityId}`,
      entityType,
      entityId,
      label,
      groupLabel: FILE_ENTITY_LABELS[entityType],
    });
  }

  for (const row of customersResult.data ?? []) {
    if (canWriteScopedRow(context, "customers.write", row)) {
      addTarget("customer", row.id as string, `${row.code} · ${row.name}`);
    }
  }
  for (const row of contactsResult.data ?? []) {
    if (canWriteScopedRow(context, "contacts.write", row)) {
      addTarget("contact", row.id as string, row.full_name as string);
    }
  }
  for (const row of opportunitiesResult.data ?? []) {
    if (canWriteScopedRow(context, "opportunities.write", row)) {
      addTarget(
        "opportunity",
        row.id as string,
        `${row.code} · ${row.name}`,
      );
    }
  }
  for (const row of activitiesResult.data ?? []) {
    if (canWriteScopedRow(context, "activities.write", row)) {
      addTarget("activity", row.id as string, row.title as string);
    }
  }
  if (hasPermission(context.permissions, "products.write")) {
    for (const row of productsResult.data ?? []) {
      addTarget("product", row.id as string, `${row.sku} · ${row.name}`);
    }
  }
  for (const row of quotationsResult.data ?? []) {
    if (canWriteScopedRow(context, "quotations.write", row)) {
      addTarget("quotation", row.id as string, row.number as string);
    }
  }
  for (const row of ordersResult.data ?? []) {
    if (canWriteScopedRow(context, "orders.write", row)) {
      addTarget("order", row.id as string, row.number as string);
    }
  }

  const files: FileListItem[] = (attachmentsResult.data ?? []).map((row) => {
    const category = relationOne(
      row.file_categories as { name?: string } | { name?: string }[] | null,
    );
    const links = Array.isArray(row.attachment_links)
      ? (row.attachment_links as Array<{
          entity_type?: string;
          entity_id?: string;
        }>)
      : [];
    return {
      id: row.id as string,
      name: row.original_file_name as string,
      mimeType: row.mime_type as string,
      sizeBytes: Number(row.size_bytes ?? 0),
      status: row.status as string,
      categoryName: category?.name ?? null,
      createdAt: row.created_at as string,
      uploadedAt: (row.uploaded_at as string | null) ?? null,
      canDelete:
        hasPermission(context.permissions, "files.write") &&
        row.uploaded_by === context.userId,
      links: links.flatMap((link) =>
        link.entity_type && link.entity_id
          ? [
              {
                entityType: link.entity_type,
                entityId: link.entity_id,
              },
            ]
          : [],
      ),
    };
  });

  const total = attachmentsResult.count ?? files.length;
  return {
    files,
    categories: (categoriesResult.data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
    })),
    uploadTargets,
    page,
    pageSize: FILE_PAGE_SIZE,
    total,
    totalPages: Math.max(1, Math.ceil(total / FILE_PAGE_SIZE)),
    query,
    categoryId,
  };
}
