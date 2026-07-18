"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAuditEvent } from "@/src/lib/audit/record";
import { isFeatureEnabled } from "@/src/lib/entitlements";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTargetPeriod } from "@/src/lib/reports/period";
import { sanitizePlainText } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { REPORT_DIMENSIONS } from "@/src/server/queries/reports";

export type ReportActionState = ActionResult<{ id: string }>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const targetSchema = z.object({
  id: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().uuid().optional(),
  ),
  targetType: z.enum(["employee", "team", "product", "brand", "category"]),
  targetId: z.string().uuid("Đối tượng chỉ tiêu không hợp lệ."),
  periodType: z.enum(["month", "quarter", "year"]),
  periodKey: z.string().trim().min(4).max(8),
  targetAmount: z.coerce
    .number()
    .finite()
    .min(0, "Chỉ tiêu không được âm.")
    .max(1_000_000_000_000_000),
  currencyCode: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
});

const savedViewSchema = z.object({
  id: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().uuid().optional(),
  ),
  name: z.string().trim().min(2, "Tên bộ lọc cần ít nhất 2 ký tự.").max(120),
  isDefault: z.boolean(),
  isShared: z.boolean(),
});

const CONFIGURATION_KEYS = new Set([
  "range",
  "from",
  "to",
  "dimension",
  "ownerId",
  "teamId",
  "customerId",
  "productId",
  "brandId",
  "categoryId",
  "province",
  "inactiveDays",
]);

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function requireReportMutation(permission: string) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return {
      authorized: false as const,
      error: {
        ok: false as const,
        code: "AUTH_REQUIRED" as const,
        error: "Phiên đăng nhập hoặc workspace không còn hợp lệ.",
      },
    };
  }
  if (!hasPermission(session.context.permissions, permission)) {
    return {
      authorized: false as const,
      error: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Bạn không có quyền thực hiện thao tác này.",
      },
    };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      authorized: false as const,
      error: {
        ok: false as const,
        code: "CONFIGURATION" as const,
        error: "Supabase chưa được cấu hình.",
      },
    };
  }
  let enabled = false;
  try {
    enabled = await isFeatureEnabled(
      supabase,
      session.context.organizationId,
      "advanced_reports",
    );
  } catch {
    return {
      authorized: false as const,
      error: {
        ok: false as const,
        code: "INTERNAL" as const,
        error: "Chưa thể kiểm tra quyền lợi gói dịch vụ.",
      },
    };
  }
  if (!enabled) {
    return {
      authorized: false as const,
      error: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Gói hiện tại chưa bao gồm báo cáo nâng cao.",
      },
    };
  }
  return {
    authorized: true as const,
    context: session.context,
    supabase,
  };
}

function mutationFailure(message: string, code?: string): ReportActionState {
  return {
    ok: false,
    code:
      code === "23505"
        ? "CONFLICT"
        : code === "42501"
          ? "FORBIDDEN"
          : "INTERNAL",
    error:
      code === "23505"
        ? "Đã có chỉ tiêu hoặc bộ lọc trùng trong cùng kỳ."
        : code === "42501"
          ? "Bạn không có quyền thực hiện thao tác này."
          : message,
  };
}

async function validateTargetEntity(
  authorization: Extract<Awaited<ReturnType<typeof requireReportMutation>>, { authorized: true }>,
  targetType: z.infer<typeof targetSchema>["targetType"],
  targetId: string,
) {
  const table = {
    employee: "memberships",
    team: "teams",
    product: "products",
    brand: "brands",
    category: "product_categories",
  }[targetType];
  let query = authorization.supabase
    .from(table)
    .select("id")
    .eq("organization_id", authorization.context.organizationId)
    .eq("id", targetId);
  if (targetType === "employee") query = query.eq("status", "active");
  if (targetType !== "employee") query = query.is("deleted_at", null);
  const { data, error } = await query.maybeSingle();
  return !error && Boolean(data);
}

export async function saveSalesTargetAction(
  _previousState: ReportActionState,
  formData: FormData,
): Promise<ReportActionState> {
  const parsed = targetSchema.safeParse({
    id: text(formData, "id"),
    targetType: text(formData, "targetType"),
    targetId: text(formData, "targetId"),
    periodType: text(formData, "periodType"),
    periodKey: text(formData, "periodKey"),
    targetAmount: text(formData, "targetAmount"),
    currencyCode: text(formData, "currencyCode") || "VND",
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin chỉ tiêu.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  let period: { start: string; end: string };
  try {
    period = resolveTargetPeriod(parsed.data.periodType, parsed.data.periodKey);
  } catch (error) {
    return {
      ok: false,
      code: "VALIDATION",
      error: error instanceof Error ? error.message : "Kỳ chỉ tiêu không hợp lệ.",
    };
  }
  const authorization = await requireReportMutation("targets.write");
  if (!authorization.authorized) return authorization.error;
  if (
    !(await validateTargetEntity(
      authorization,
      parsed.data.targetType,
      parsed.data.targetId,
    ))
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Đối tượng chỉ tiêu không thuộc workspace hiện tại hoặc đã ngừng hoạt động.",
    };
  }
  const dimensionColumns: Record<
    | "membership_id"
    | "team_id"
    | "department_id"
    | "product_id"
    | "brand_id"
    | "product_category_id",
    string | null
  > = {
    membership_id: null as string | null,
    team_id: null as string | null,
    department_id: null,
    product_id: null as string | null,
    brand_id: null as string | null,
    product_category_id: null as string | null,
  };
  const column = {
    employee: "membership_id",
    team: "team_id",
    product: "product_id",
    brand: "brand_id",
    category: "product_category_id",
  }[parsed.data.targetType] as keyof typeof dimensionColumns;
  dimensionColumns[column] = parsed.data.targetId;
  const payload = {
    ...dimensionColumns,
    period_type: parsed.data.periodType,
    period_start: period.start,
    period_end: period.end,
    target_amount: parsed.data.targetAmount,
    currency_code: parsed.data.currencyCode,
    updated_by: authorization.context.userId,
    updated_at: new Date().toISOString(),
  };

  let targetId = parsed.data.id;
  if (targetId) {
    const { data, error } = await authorization.supabase
      .from("sales_targets")
      .update(payload)
      .eq("organization_id", authorization.context.organizationId)
      .eq("id", targetId)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      return mutationFailure(
        error?.message ?? "Không tìm thấy chỉ tiêu cần cập nhật.",
        error?.code,
      );
    }
  } else {
    const { data, error } = await authorization.supabase
      .from("sales_targets")
      .insert({
        ...payload,
        organization_id: authorization.context.organizationId,
        created_by: authorization.context.userId,
      })
      .select("id")
      .single();
    if (error || !data) {
      return mutationFailure(
        error?.message ?? "Không thể tạo chỉ tiêu.",
        error?.code,
      );
    }
    targetId = data.id as string;
  }

  await recordAuditEvent({
    organizationId: authorization.context.organizationId,
    action: parsed.data.id ? "sales_target_updated" : "sales_target_created",
    entityType: "sales_target",
    entityId: targetId,
    changes: {
      target_type: parsed.data.targetType,
      target_id: parsed.data.targetId,
      period_type: parsed.data.periodType,
      period_start: period.start,
      period_end: period.end,
      target_amount: parsed.data.targetAmount,
    },
  });
  revalidatePath("/app/bao-cao");
  revalidatePath("/app/muc-tieu");
  return {
    ok: true,
    data: { id: targetId! },
    message: parsed.data.id ? "Đã cập nhật chỉ tiêu." : "Đã tạo chỉ tiêu.",
  };
}

export async function archiveSalesTargetAction(
  _previousState: ReportActionState,
  formData: FormData,
): Promise<ReportActionState> {
  const id = text(formData, "id");
  if (!UUID_PATTERN.test(id)) {
    return { ok: false, code: "VALIDATION", error: "Mã chỉ tiêu không hợp lệ." };
  }
  const authorization = await requireReportMutation("targets.write");
  if (!authorization.authorized) return authorization.error;
  const { data, error } = await authorization.supabase
    .from("sales_targets")
    .update({
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      updated_by: authorization.context.userId,
    })
    .eq("organization_id", authorization.context.organizationId)
    .eq("id", id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    return mutationFailure(
      error?.message ?? "Không tìm thấy chỉ tiêu cần lưu trữ.",
      error?.code,
    );
  }
  await recordAuditEvent({
    organizationId: authorization.context.organizationId,
    action: "sales_target_archived",
    entityType: "sales_target",
    entityId: id,
  });
  revalidatePath("/app/bao-cao");
  revalidatePath("/app/muc-tieu");
  return { ok: true, data: { id }, message: "Đã lưu trữ chỉ tiêu." };
}

function reportViewConfiguration(formData: FormData) {
  const configuration: Record<string, string> = {};
  for (const key of CONFIGURATION_KEYS) {
    const value = sanitizePlainText(text(formData, key), 160).trim();
    if (!value) continue;
    if (key.endsWith("Id") && !UUID_PATTERN.test(value)) continue;
    if (key === "dimension" && !REPORT_DIMENSIONS.includes(value as never)) continue;
    configuration[key] = value;
  }
  return configuration;
}

export async function saveReportViewAction(
  _previousState: ReportActionState,
  formData: FormData,
): Promise<ReportActionState> {
  const parsed = savedViewSchema.safeParse({
    id: text(formData, "id"),
    name: text(formData, "name"),
    isDefault: formData.get("isDefault") === "on",
    isShared: formData.get("isShared") === "on",
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin bộ lọc.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorization = await requireReportMutation("reports.read");
  if (!authorization.authorized) return authorization.error;
  if (
    parsed.data.isShared &&
    !hasPermission(authorization.context.permissions, "reports.share")
  ) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền chia sẻ báo cáo.",
    };
  }
  if (parsed.data.isDefault) {
    const { error } = await authorization.supabase
      .from("saved_views")
      .update({ is_default: false, updated_at: new Date().toISOString() })
      .eq("organization_id", authorization.context.organizationId)
      .eq("owner_user_id", authorization.context.userId)
      .eq("entity_type", "report_center")
      .eq("is_default", true)
      .is("deleted_at", null);
    if (error) return mutationFailure(error.message, error.code);
  }
  const payload = {
    name: sanitizePlainText(parsed.data.name, 120),
    configuration: reportViewConfiguration(formData),
    is_default: parsed.data.isDefault,
    is_shared: parsed.data.isShared,
    updated_at: new Date().toISOString(),
  };
  let viewId = parsed.data.id;
  if (viewId) {
    const { data, error } = await authorization.supabase
      .from("saved_views")
      .update(payload)
      .eq("organization_id", authorization.context.organizationId)
      .eq("owner_user_id", authorization.context.userId)
      .eq("entity_type", "report_center")
      .eq("id", viewId)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      return mutationFailure(
        error?.message ?? "Không tìm thấy bộ lọc cần cập nhật.",
        error?.code,
      );
    }
  } else {
    const { data, error } = await authorization.supabase
      .from("saved_views")
      .insert({
        ...payload,
        organization_id: authorization.context.organizationId,
        owner_user_id: authorization.context.userId,
        entity_type: "report_center",
      })
      .select("id")
      .single();
    if (error || !data) {
      return mutationFailure(
        error?.message ?? "Không thể lưu bộ lọc.",
        error?.code,
      );
    }
    viewId = data.id as string;
  }
  await recordAuditEvent({
    organizationId: authorization.context.organizationId,
    action: parsed.data.id ? "report_view_updated" : "report_view_created",
    entityType: "saved_view",
    entityId: viewId,
    metadata: { shared: parsed.data.isShared, default: parsed.data.isDefault },
  });
  revalidatePath("/app/bao-cao");
  return {
    ok: true,
    data: { id: viewId! },
    message: parsed.data.isShared ? "Đã lưu và chia sẻ bộ lọc." : "Đã lưu bộ lọc.",
  };
}

export async function archiveReportViewAction(
  _previousState: ReportActionState,
  formData: FormData,
): Promise<ReportActionState> {
  const id = text(formData, "id");
  if (!UUID_PATTERN.test(id)) {
    return { ok: false, code: "VALIDATION", error: "Mã bộ lọc không hợp lệ." };
  }
  const authorization = await requireReportMutation("reports.read");
  if (!authorization.authorized) return authorization.error;
  const { data, error } = await authorization.supabase
    .from("saved_views")
    .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("organization_id", authorization.context.organizationId)
    .eq("owner_user_id", authorization.context.userId)
    .eq("entity_type", "report_center")
    .eq("id", id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    return mutationFailure(
      error?.message ?? "Không tìm thấy bộ lọc cần xóa.",
      error?.code,
    );
  }
  await recordAuditEvent({
    organizationId: authorization.context.organizationId,
    action: "report_view_archived",
    entityType: "saved_view",
    entityId: id,
  });
  revalidatePath("/app/bao-cao");
  return { ok: true, data: { id }, message: "Đã xóa bộ lọc đã lưu." };
}
