import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export type CrmCatalogKind = "customer_type" | "customer_source";

export interface CrmCatalogItem {
  id: string;
  kind: CrmCatalogKind;
  key: string;
  name: string;
  color: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface CrmCatalogData {
  customerTypes: CrmCatalogItem[];
  customerSources: CrmCatalogItem[];
}

function mapRows(
  rows: Array<Record<string, unknown>>,
  kind: CrmCatalogKind,
): CrmCatalogItem[] {
  return rows.map((row) => ({
    id: row.id as string,
    kind,
    key: row.key as string,
    name: row.name as string,
    color:
      typeof row.color === "string" && row.color.length > 0
        ? row.color
        : null,
    sortOrder: Number(row.sort_order ?? 0),
    isActive: Boolean(row.is_active),
  }));
}

export async function getCrmCatalogData(
  context: ActiveTenantContext,
): Promise<CrmCatalogData> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase chưa được cấu hình.");
  }

  const [typesResult, sourcesResult] = await Promise.all([
    supabase
      .from("customer_types")
      .select("id, key, name, color, sort_order, is_active")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("sort_order")
      .order("name"),
    supabase
      .from("customer_sources")
      .select("id, key, name, sort_order, is_active")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("sort_order")
      .order("name"),
  ]);

  const error = typesResult.error ?? sourcesResult.error;
  if (error) {
    throw new Error(`Không thể tải danh mục CRM: ${error.message}`);
  }

  return {
    customerTypes: mapRows(
      (typesResult.data ?? []) as Array<Record<string, unknown>>,
      "customer_type",
    ),
    customerSources: mapRows(
      (sourcesResult.data ?? []) as Array<Record<string, unknown>>,
      "customer_source",
    ),
  };
}
