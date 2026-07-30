"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { sanitizePlainText, validateUploadedFile } from "@/src/lib/security/content";
import { consumeRateLimit, hashSensitiveKey } from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  dryRunProductImport,
  getProductImport,
  parseProductImportFile,
  validateProductMappings,
  type ProductImportMapping,
  type ProductImportTargetField,
} from "@/src/server/services/product-import";

export type ProductImportActionState = ActionResult<{ importId: string }>;
const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

async function authorize(permission = "product.import") {
  const session = await resolveTenantSession();
  if (session.status !== "ready") return { ok: false as const, error: "Phiên đăng nhập không hợp lệ." };
  if (!hasPermission(session.context.permissions, permission)) {
    return { ok: false as const, error: "Bạn không có quyền thực hiện thao tác import này." };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false as const, error: "Supabase chưa được cấu hình." };
  return { ok: true as const, context: session.context, supabase };
}

async function rateLimit(organizationId: string, userId: string) {
  await consumeRateLimit({
    bucket: "import",
    key: await hashSensitiveKey(`${organizationId}:${userId}:product-import`),
    limit: 10,
    windowSeconds: 60,
  });
}

async function insertChunks(
  supabase: NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>,
  table: "import_rows" | "import_mappings" | "import_source_sheets",
  values: Record<string, unknown>[],
  size = 250,
) {
  for (let index = 0; index < values.length; index += size) {
    const { error } = await supabase.from(table).insert(values.slice(index, index + size));
    if (error) throw new Error(error.message);
  }
}

export async function uploadProductImportAction(
  _previous: ProductImportActionState,
  formData: FormData,
): Promise<ProductImportActionState> {
  const authorized = await authorize();
  if (!authorized.ok) return { ok: false, code: "FORBIDDEN", error: authorized.error };
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, code: "VALIDATION", error: "Vui lòng chọn tệp." };
  const upload = await validateUploadedFile(file);
  if (!upload.ok) return { ok: false, code: "VALIDATION", error: upload.error };
  if (!["xlsx", "csv"].includes(upload.extension)) {
    return { ok: false, code: "VALIDATION", error: "Chỉ hỗ trợ .xlsx và .csv." };
  }
  try {
    await rateLimit(authorized.context.organizationId, authorized.context.userId);
    const sheets = await parseProductImportFile(file);
    const bytes = await file.arrayBuffer();
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    ).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const importId = crypto.randomUUID();
    const selected = sheets[0];
    const { error } = await authorized.supabase.from("imports").insert({
      id: importId,
      organization_id: authorized.context.organizationId,
      entity_type: "product",
      file_name: upload.safeFileName,
      file_hash: hash,
      sheet_name: selected.name,
      status: "uploaded",
      total_rows: selected.rows.length,
      progress: 0,
      current_stage: "mapping",
      dry_run_summary: {
        source_columns: selected.headers,
        available_sheets: sheets.map((sheet) => ({ name: sheet.name, rowCount: sheet.rows.length })),
      },
      started_by: authorized.context.userId,
    });
    if (error) throw new Error(error.message);
    await insertChunks(authorized.supabase, "import_source_sheets", sheets.map((sheet) => ({
      organization_id: authorized.context.organizationId,
      import_id: importId,
      sheet_name: sheet.name,
      headers: sheet.headers,
      rows: sheet.rows,
      row_count: sheet.rows.length,
    })), 10);
    await insertChunks(authorized.supabase, "import_rows", selected.rows.map((row) => ({
      organization_id: authorized.context.organizationId,
      import_id: importId,
      row_number: row.rowNumber,
      raw_data: row.rawData,
      status: "pending",
      errors: [],
      warnings: [],
    })));
    const suggested = selected.suggestedMappings.filter(
      (item): item is { sourceColumn: string; targetField: ProductImportTargetField } =>
        Boolean(item.targetField),
    );
    await insertChunks(authorized.supabase, "import_mappings", suggested.map((item) => ({
      organization_id: authorized.context.organizationId,
      import_id: importId,
      source_column: item.sourceColumn,
      target_field: item.targetField,
      transformation: {},
    })));
    revalidatePath("/app/hang-hoa/import");
    redirect(`/app/hang-hoa/import/${importId}`);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    return {
      ok: false,
      code: "VALIDATION",
      error: sanitizePlainText(caught instanceof Error ? caught.message : "Không thể đọc tệp.", 500),
    };
  }
}

export async function selectProductImportSheetAction(importId: string, formData: FormData) {
  const authorized = await authorize();
  if (!authorized.ok || !z.string().uuid().safeParse(importId).success) redirect("/app/hang-hoa/import?error=forbidden");
  const sheetName = sanitizePlainText(text(formData, "sheetName"), 120);
  const { data: source } = await authorized.supabase.from("import_source_sheets")
    .select("headers,rows,row_count").eq("organization_id", authorized.context.organizationId)
    .eq("import_id", importId).eq("sheet_name", sheetName).maybeSingle();
  if (!source || !Array.isArray(source.rows) || !Array.isArray(source.headers)) {
    redirect(`/app/hang-hoa/import/${importId}?error=sheet`);
  }
  await Promise.all([
    authorized.supabase.from("import_mappings").delete().eq("organization_id", authorized.context.organizationId).eq("import_id", importId),
    authorized.supabase.from("import_rows").delete().eq("organization_id", authorized.context.organizationId).eq("import_id", importId),
  ]);
  const rows = source.rows as unknown as Array<{ rowNumber: number; rawData: Record<string, unknown> }>;
  await insertChunks(authorized.supabase, "import_rows", rows.map((row) => ({
    organization_id: authorized.context.organizationId, import_id: importId,
    row_number: row.rowNumber, raw_data: row.rawData, status: "pending", errors: [], warnings: [],
  })));
  await authorized.supabase.from("imports").update({
    sheet_name: sheetName, total_rows: Number(source.row_count), status: "uploaded",
    valid_rows: 0, invalid_rows: 0, duplicate_rows: 0, warning_rows: 0,
    dry_run_summary: { source_columns: source.headers },
  }).eq("organization_id", authorized.context.organizationId).eq("id", importId);
  revalidatePath(`/app/hang-hoa/import/${importId}`);
  redirect(`/app/hang-hoa/import/${importId}?sheet=1`);
}

function mappings(formData: FormData): ProductImportMapping[] {
  const count = Math.min(Math.max(Number(text(formData, "mappingCount")), 0), 200);
  return Array.from({ length: count }, (_, index) => ({
    sourceColumn: text(formData, `source_${index}`),
    targetField: text(formData, `target_${index}`) as ProductImportTargetField,
  })).filter((item) => item.sourceColumn && item.targetField);
}

export async function saveProductImportMappingAction(importId: string, formData: FormData) {
  const authorized = await authorize();
  if (!authorized.ok || !z.string().uuid().safeParse(importId).success) redirect("/app/hang-hoa/import?error=forbidden");
  const record = await getProductImport(authorized.context, importId);
  if (!record) redirect("/app/hang-hoa/import?error=not-found");
  const selected = mappings(formData);
  try {
    validateProductMappings(record.sourceColumns, selected);
    await authorized.supabase.from("import_mappings").delete()
      .eq("organization_id", authorized.context.organizationId).eq("import_id", importId);
    await insertChunks(authorized.supabase, "import_mappings", selected.map((item) => ({
      organization_id: authorized.context.organizationId, import_id: importId,
      source_column: item.sourceColumn, target_field: item.targetField, transformation: {},
    })));
    await authorized.supabase.from("imports").update({ status: "mapped", current_stage: "validation" })
      .eq("organization_id", authorized.context.organizationId).eq("id", importId);
  } catch (caught) {
    redirect(`/app/hang-hoa/import/${importId}?error=mapping&detail=${encodeURIComponent(caught instanceof Error ? caught.message : "Ánh xạ không hợp lệ")}`);
  }
  revalidatePath(`/app/hang-hoa/import/${importId}`);
  redirect(`/app/hang-hoa/import/${importId}?mapped=1`);
}

export async function dryRunProductImportAction(importId: string, formData: FormData) {
  const authorized = await authorize();
  if (!authorized.ok || !z.string().uuid().safeParse(importId).success) redirect("/app/hang-hoa/import?error=forbidden");
  const strategy = text(formData, "strategy");
  const locale = text(formData, "locale") === "en-US" ? "en-US" : "vi-VN";
  if (!["create_only", "skip_existing", "update_existing", "update_empty"].includes(strategy)) {
    redirect(`/app/hang-hoa/import/${importId}?error=strategy`);
  }
  if (strategy.startsWith("update") && !hasPermission(authorized.context.permissions, "product.import.update")) {
    redirect(`/app/hang-hoa/import/${importId}?error=forbidden-update`);
  }
  await rateLimit(authorized.context.organizationId, authorized.context.userId);
  const record = await getProductImport(authorized.context, importId);
  if (!record) redirect("/app/hang-hoa/import?error=not-found");
  try {
    const result = await dryRunProductImport({
      context: authorized.context,
      rows: record.rows,
      mappings: record.mappings,
      locale,
      strategy,
      canCreateBrand: hasPermission(authorized.context.permissions, "product.import.create_brand"),
      canCreateCategory: hasPermission(authorized.context.permissions, "product.import.create_category"),
    });
    for (let index = 0; index < result.rows.length; index += 250) {
      const { error } = await authorized.supabase.from("import_rows").upsert(
        result.rows.slice(index, index + 250).map((row) => ({
          id: row.id, organization_id: authorized.context.organizationId, import_id: importId,
          row_number: row.rowNumber, raw_data: row.rawData, normalized_data: row.normalizedData,
          status: row.status, errors: row.errors, warnings: row.warnings,
          matched_entity_id: row.matchedEntityId,
        })),
        { onConflict: "id" },
      );
      if (error) throw new Error(error.message);
    }
    const { error } = await authorized.supabase.from("imports").update({
      status: "dry_run_complete", import_strategy: strategy, total_rows: result.totalRows,
      valid_rows: result.validRows, invalid_rows: result.invalidRows,
      duplicate_rows: result.duplicateRows, warning_rows: result.warningRows,
      progress: 0, processed_rows: 0, current_stage: "ready",
      dry_run_summary: result.summary,
    }).eq("organization_id", authorized.context.organizationId).eq("id", importId);
    if (error) throw new Error(error.message);
  } catch (caught) {
    redirect(`/app/hang-hoa/import/${importId}?error=dry-run&detail=${encodeURIComponent(caught instanceof Error ? caught.message : "Dry-run thất bại")}`);
  }
  revalidatePath(`/app/hang-hoa/import/${importId}`);
  redirect(`/app/hang-hoa/import/${importId}?dryRun=1`);
}

export async function commitProductImportAction(importId: string, formData: FormData) {
  const authorized = await authorize();
  if (!authorized.ok || text(formData, "confirm") !== "yes") {
    redirect(`/app/hang-hoa/import/${importId}?error=confirm`);
  }
  const { data, error } = await authorized.supabase.rpc("commit_product_import", {
    p_organization_id: authorized.context.organizationId,
    p_import_id: importId,
  });
  if (error) redirect(`/app/hang-hoa/import/${importId}?error=commit&detail=${encodeURIComponent(error.message)}`);
  const result = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  revalidatePath("/app/hang-hoa");
  revalidatePath(`/app/hang-hoa/import/${importId}`);
  redirect(`/app/hang-hoa/import/${importId}?created=${result?.created_rows ?? 0}&updated=${result?.updated_rows ?? 0}`);
}

export async function rollbackProductImportAction(importId: string, formData: FormData) {
  const authorized = await authorize("product.import.rollback");
  if (!authorized.ok) redirect(`/app/hang-hoa/import/${importId}?error=forbidden`);
  const reason = sanitizePlainText(text(formData, "reason"), 500);
  if (reason.length < 3 || text(formData, "confirmRollback") !== "yes") {
    redirect(`/app/hang-hoa/import/${importId}?error=rollback-confirm`);
  }
  const { data, error } = await authorized.supabase.rpc("rollback_product_import", {
    p_organization_id: authorized.context.organizationId,
    p_import_id: importId,
    p_reason: reason,
  });
  if (error) redirect(`/app/hang-hoa/import/${importId}?error=rollback&detail=${encodeURIComponent(error.message)}`);
  const result = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  revalidatePath("/app/hang-hoa");
  revalidatePath(`/app/hang-hoa/import/${importId}`);
  redirect(`/app/hang-hoa/import/${importId}?rolledBack=${result?.rolled_back_rows ?? 0}&blocked=${result?.blocked_rows ?? 0}`);
}
