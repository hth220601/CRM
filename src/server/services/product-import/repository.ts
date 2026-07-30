import type { ImportIssue } from "@/src/lib/import";
import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import type {
  ProductImportRecord,
  ProductImportTargetField,
} from "./types";

function issues(value: unknown): ImportIssue[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is ImportIssue =>
          Boolean(item && typeof item === "object" && "message" in item),
      )
    : [];
}

export async function getProductImport(
  context: ActiveTenantContext,
  importId: string,
): Promise<ProductImportRecord | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const [batchResult, mappingsResult, rowsResult, sheetsResult] = await Promise.all([
    supabase.from("imports").select("*").eq("organization_id", context.organizationId)
      .eq("entity_type", "product").eq("id", importId).maybeSingle(),
    supabase.from("import_mappings").select("id,source_column,target_field")
      .eq("organization_id", context.organizationId).eq("import_id", importId).order("created_at"),
    supabase.from("import_rows")
      .select("id,row_number,raw_data,normalized_data,status,errors,warnings,matched_entity_id,imported_entity_id")
      .eq("organization_id", context.organizationId).eq("import_id", importId)
      .order("row_number").limit(10_000),
    supabase.from("import_source_sheets").select("sheet_name,row_count")
      .eq("organization_id", context.organizationId).eq("import_id", importId).order("created_at"),
  ]);
  const error = batchResult.error ?? mappingsResult.error ?? rowsResult.error ?? sheetsResult.error;
  if (error) throw new Error(`Không thể tải lô nhập sản phẩm: ${error.message}`);
  if (!batchResult.data) return null;
  const batch = batchResult.data as Record<string, unknown>;
  const rows = (rowsResult.data ?? []) as unknown as Record<string, unknown>[];
  const object = (value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    id: String(batch.id),
    fileName: String(batch.file_name),
    fileHash: typeof batch.file_hash === "string" ? batch.file_hash : null,
    sheetName: typeof batch.sheet_name === "string" ? batch.sheet_name : null,
    availableSheets: (sheetsResult.data ?? []).map((sheet) => ({
      name: String(sheet.sheet_name),
      rowCount: Number(sheet.row_count ?? 0),
    })),
    status: String(batch.status),
    strategy: String(batch.import_strategy ?? "create_only"),
    progress: Number(batch.progress ?? 0),
    processedRows: Number(batch.processed_rows ?? 0),
    totalRows: Number(batch.total_rows ?? 0),
    validRows: Number(batch.valid_rows ?? 0),
    invalidRows: Number(batch.invalid_rows ?? 0),
    duplicateRows: Number(batch.duplicate_rows ?? 0),
    warningRows: Number(batch.warning_rows ?? 0),
    createdCount: Number(batch.created_count ?? 0),
    updatedCount: Number(batch.updated_count ?? 0),
    skippedCount: Number(batch.skipped_count ?? 0),
    failedCount: Number(batch.failed_count ?? 0),
    committedRows: Number(batch.committed_rows ?? 0),
    dryRunSummary: object(batch.dry_run_summary),
    rollbackReason: typeof batch.rollback_reason === "string" ? batch.rollback_reason : null,
    startedAt: String(batch.started_at),
    completedAt: typeof batch.completed_at === "string" ? batch.completed_at : null,
    sourceColumns: Object.keys(object(rows[0]?.raw_data)),
    mappings: (mappingsResult.data ?? []).map((mapping) => ({
      id: String(mapping.id),
      sourceColumn: String(mapping.source_column),
      targetField: mapping.target_field as ProductImportTargetField,
    })),
    rows: rows.map((row) => ({
      id: String(row.id),
      rowNumber: Number(row.row_number),
      rawData: object(row.raw_data),
      normalizedData: row.normalized_data ? object(row.normalized_data) : null,
      status: String(row.status),
      errors: issues(row.errors),
      warnings: issues(row.warnings),
      matchedEntityId: typeof row.matched_entity_id === "string" ? row.matched_entity_id : null,
      importedEntityId: typeof row.imported_entity_id === "string" ? row.imported_entity_id : null,
    })),
  };
}

export async function getRecentProductImports(
  context: ActiveTenantContext,
  limit = 20,
) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const { data, error } = await supabase.from("imports")
    .select("id,file_name,status,import_strategy,total_rows,created_count,updated_count,skipped_count,failed_count,started_at")
    .eq("organization_id", context.organizationId).eq("entity_type", "product")
    .order("started_at", { ascending: false }).limit(Math.min(Math.max(limit, 1), 50));
  if (error) throw new Error(`Không thể tải lịch sử import: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: String(row.id),
    fileName: String(row.file_name),
    status: String(row.status),
    strategy: String(row.import_strategy),
    totalRows: Number(row.total_rows),
    createdCount: Number(row.created_count),
    updatedCount: Number(row.updated_count),
    skippedCount: Number(row.skipped_count),
    failedCount: Number(row.failed_count),
    startedAt: String(row.started_at),
  }));
}
