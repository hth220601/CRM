import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import type { ImportIssue } from "@/src/lib/import";
import type { CustomerImportTargetField } from "./types";

export interface CustomerImportMappingRecord {
  id: string;
  sourceColumn: string;
  targetField: CustomerImportTargetField;
}

export interface CustomerImportPreviewRow {
  id: string;
  rowNumber: number;
  rawData: Record<string, unknown>;
  normalizedData: Record<string, unknown> | null;
  status: string;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  matchedEntityId: string | null;
  importedEntityId: string | null;
}

export interface CustomerImportRecord {
  id: string;
  fileName: string;
  sheetName: string | null;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  committedRows: number;
  dryRunSummary: Record<string, unknown>;
  rollbackReason: string | null;
  startedAt: string;
  completedAt: string | null;
  sourceColumns: string[];
  mappings: CustomerImportMappingRecord[];
  rows: CustomerImportPreviewRow[];
}

function issueArray(value: unknown): ImportIssue[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (issue): issue is ImportIssue =>
      Boolean(
        issue &&
          typeof issue === "object" &&
          "message" in issue &&
          typeof issue.message === "string",
      ),
  );
}

export async function getCustomerImport(
  context: ActiveTenantContext,
  importId: string,
): Promise<CustomerImportRecord | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const [importResult, mappingsResult, rowsResult] = await Promise.all([
    supabase
      .from("imports")
      .select("*")
      .eq("organization_id", context.organizationId)
      .eq("entity_type", "customer")
      .eq("id", importId)
      .maybeSingle(),
    supabase
      .from("import_mappings")
      .select("id, source_column, target_field")
      .eq("organization_id", context.organizationId)
      .eq("import_id", importId)
      .order("created_at"),
    supabase
      .from("import_rows")
      .select(
        "id, row_number, raw_data, normalized_data, status, errors, warnings, matched_entity_id, imported_entity_id",
      )
      .eq("organization_id", context.organizationId)
      .eq("import_id", importId)
      .order("row_number")
      .limit(10_000),
  ]);
  const error =
    importResult.error || mappingsResult.error || rowsResult.error;
  if (error) throw new Error(`Không thể tải import: ${error.message}`);
  if (!importResult.data) return null;

  const importRow = importResult.data as Record<string, unknown>;
  const rows = (rowsResult.data ?? []) as unknown as Array<
    Record<string, unknown>
  >;
  const firstRawData =
    rows[0]?.raw_data &&
    typeof rows[0].raw_data === "object" &&
    !Array.isArray(rows[0].raw_data)
      ? (rows[0].raw_data as Record<string, unknown>)
      : {};

  return {
    id: String(importRow.id),
    fileName: String(importRow.file_name),
    sheetName:
      typeof importRow.sheet_name === "string" ? importRow.sheet_name : null,
    status: String(importRow.status),
    totalRows: Number(importRow.total_rows ?? 0),
    validRows: Number(importRow.valid_rows ?? 0),
    invalidRows: Number(importRow.invalid_rows ?? 0),
    duplicateRows: Number(importRow.duplicate_rows ?? 0),
    committedRows: Number(importRow.committed_rows ?? 0),
    dryRunSummary:
      importRow.dry_run_summary &&
      typeof importRow.dry_run_summary === "object" &&
      !Array.isArray(importRow.dry_run_summary)
        ? (importRow.dry_run_summary as Record<string, unknown>)
        : {},
    rollbackReason:
      typeof importRow.rollback_reason === "string"
        ? importRow.rollback_reason
        : null,
    startedAt: String(importRow.started_at),
    completedAt:
      typeof importRow.completed_at === "string"
        ? importRow.completed_at
        : null,
    sourceColumns: Object.keys(firstRawData),
    mappings: (mappingsResult.data ?? []).map((row) => ({
      id: row.id as string,
      sourceColumn: row.source_column as string,
      targetField: row.target_field as CustomerImportTargetField,
    })),
    rows: rows.map((row) => ({
      id: String(row.id),
      rowNumber: Number(row.row_number),
      rawData:
        row.raw_data &&
        typeof row.raw_data === "object" &&
        !Array.isArray(row.raw_data)
          ? (row.raw_data as Record<string, unknown>)
          : {},
      normalizedData:
        row.normalized_data &&
        typeof row.normalized_data === "object" &&
        !Array.isArray(row.normalized_data)
          ? (row.normalized_data as Record<string, unknown>)
          : null,
      status: String(row.status),
      errors: issueArray(row.errors),
      warnings: issueArray(row.warnings),
      matchedEntityId:
        typeof row.matched_entity_id === "string"
          ? row.matched_entity_id
          : null,
      importedEntityId:
        typeof row.imported_entity_id === "string"
          ? row.imported_entity_id
          : null,
    })),
  };
}

export async function getRecentCustomerImports(
  context: ActiveTenantContext,
  limit = 10,
) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const { data, error } = await supabase
    .from("imports")
    .select(
      "id, file_name, status, total_rows, valid_rows, invalid_rows, duplicate_rows, committed_rows, started_at",
    )
    .eq("organization_id", context.organizationId)
    .eq("entity_type", "customer")
    .order("started_at", { ascending: false })
    .limit(Math.max(1, Math.min(limit, 50)));
  if (error) throw new Error(`Không thể tải lịch sử import: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id as string,
    fileName: row.file_name as string,
    status: row.status as string,
    totalRows: Number(row.total_rows ?? 0),
    validRows: Number(row.valid_rows ?? 0),
    invalidRows: Number(row.invalid_rows ?? 0),
    duplicateRows: Number(row.duplicate_rows ?? 0),
    committedRows: Number(row.committed_rows ?? 0),
    startedAt: row.started_at as string,
  }));
}
