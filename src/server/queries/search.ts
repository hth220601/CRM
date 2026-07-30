import { z } from "zod";
import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { hasPermission } from "@/src/lib/permissions";
import { consumeRateLimit } from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const globalSearchSchema = z
  .string()
  .trim()
  .min(2, "Nhập ít nhất 2 ký tự.")
  .max(120, "Từ khóa tìm kiếm quá dài.");

const ENTITY_ROUTES = {
  customer: "/app/khach-hang",
  contact: "/app/lien-he",
  product: "/app/hang-hoa",
  opportunity: "/app/co-hoi",
  quotation: "/app/bao-gia",
  order: "/app/don-hang",
} as const;

export type SearchEntityType = keyof typeof ENTITY_ROUTES;

export interface GlobalSearchResult {
  entityType: SearchEntityType;
  entityId: string;
  title: string;
  subtitle: string | null;
  relevance: number;
  href: string;
}

interface GlobalSearchRow {
  entity_type: string;
  entity_id: string;
  title: string;
  subtitle: string | null;
  relevance: number | string;
}

export function parseGlobalSearchQuery(value: unknown) {
  return globalSearchSchema.safeParse(
    typeof value === "string" ? value : "",
  );
}

export async function globalSearch(
  context: ActiveTenantContext,
  rawQuery: string,
): Promise<GlobalSearchResult[]> {
  const parsed = globalSearchSchema.parse(rawQuery);
  if (!hasPermission(context.permissions, "global_search.use")) {
    throw new Error("Bạn không có quyền dùng tìm kiếm toàn hệ thống.");
  }
  await consumeRateLimit({
    bucket: "search",
    key: context.userId,
    limit: 60,
    windowSeconds: 60,
  });

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase chưa được cấu hình cho tìm kiếm.");
  }

  const { data, error } = await supabase.rpc("global_search_v2", {
    p_organization_id: context.organizationId,
    p_query: parsed,
    p_limit: 40,
  });

  if (error) {
    throw new Error(`Không thể tìm kiếm dữ liệu: ${error.message}`);
  }

  return ((data ?? []) as GlobalSearchRow[]).flatMap((row) => {
    if (!(row.entity_type in ENTITY_ROUTES)) return [];
    const entityType = row.entity_type as SearchEntityType;
    const relevance = Number(row.relevance);
    return [{
      entityType,
      entityId: row.entity_id,
      title: row.title,
      subtitle: row.subtitle,
      relevance: Number.isFinite(relevance) ? relevance : 0,
      href: `${ENTITY_ROUTES[entityType]}/${row.entity_id}`,
    }];
  });
}
