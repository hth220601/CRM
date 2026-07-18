"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAuditEvent } from "@/src/lib/audit/record";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import type { CrmCatalogKind } from "@/src/server/queries/crm-catalog";

export type CrmCatalogActionState = ActionResult<Record<string, never>>;

const catalogSchema = z.object({
  kind: z.enum(["customer_type", "customer_source"]),
  key: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(48)
    .regex(
      /^[a-z][a-z0-9_]*$/,
      "Mã chỉ gồm chữ thường không dấu, số và dấu gạch dưới.",
    ),
  name: z.string().trim().min(2).max(120),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional()
    .or(z.literal("")),
  sortOrder: z.coerce.number().int().min(0).max(10_000),
});

const toggleSchema = z.object({
  kind: z.enum(["customer_type", "customer_source"]),
  id: z.string().uuid(),
  enabled: z.boolean(),
});

function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function tableFor(kind: CrmCatalogKind) {
  return kind === "customer_type" ? "customer_types" : "customer_sources";
}

async function authorizeCatalogManagement() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "AUTH_REQUIRED" as const,
        error: "Phiên làm việc không hợp lệ.",
      },
    };
  }
  if (!hasPermission(session.context.permissions, "settings.manage")) {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Bạn không có quyền quản lý danh mục CRM.",
      },
    };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "CONFIGURATION" as const,
        error: "Supabase chưa được cấu hình.",
      },
    };
  }
  return { ok: true as const, context: session.context, supabase };
}

export async function createCrmCatalogItemAction(
  _previous: CrmCatalogActionState,
  formData: FormData,
): Promise<CrmCatalogActionState> {
  const parsed = catalogSchema.safeParse({
    kind: formText(formData, "kind"),
    key: formText(formData, "key"),
    name: formText(formData, "name"),
    color: formText(formData, "color"),
    sortOrder: formText(formData, "sortOrder"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Thông tin danh mục chưa hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await authorizeCatalogManagement();
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const table = tableFor(parsed.data.kind);
  const payload = {
    organization_id: context.organizationId,
    key: parsed.data.key,
    name: parsed.data.name,
    sort_order: parsed.data.sortOrder,
    is_active: true,
    created_by: context.userId,
    updated_by: context.userId,
    ...(parsed.data.kind === "customer_type"
      ? { color: parsed.data.color || null }
      : {}),
  };
  const { data, error } = await supabase
    .from(table)
    .insert(payload)
    .select("id")
    .single();
  if (error || !data) {
    return {
      ok: false,
      code: error?.code === "23505" ? "CONFLICT" : "INTERNAL",
      error:
        error?.code === "23505"
          ? "Mã danh mục đã tồn tại."
          : `Chưa thể tạo danh mục: ${error?.message ?? "không có dữ liệu trả về"}`,
    };
  }

  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "settings_change",
    entityType: parsed.data.kind,
    entityId: data.id as string,
    changes: { next: parsed.data },
  });
  revalidatePath("/app/quan-tri/danh-muc-crm");
  revalidatePath("/app/khach-hang");
  return { ok: true, data: {}, message: "Đã tạo mục danh mục." };
}

export async function toggleCrmCatalogItemAction(
  kind: CrmCatalogKind,
  id: string,
  enabled: boolean,
): Promise<void> {
  const parsed = toggleSchema.safeParse({ kind, id, enabled });
  if (!parsed.success) return;

  const authorized = await authorizeCatalogManagement();
  if (!authorized.ok) return;
  const { context, supabase } = authorized;
  const table = tableFor(parsed.data.kind);
  const { error } = await supabase
    .from(table)
    .update({
      is_active: parsed.data.enabled,
      updated_by: context.userId,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data.id);
  if (error) {
    throw new Error(`Không thể cập nhật danh mục: ${error.message}`);
  }

  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "settings_change",
    entityType: parsed.data.kind,
    entityId: parsed.data.id,
    changes: { isActive: parsed.data.enabled },
  });
  revalidatePath("/app/quan-tri/danh-muc-crm");
  revalidatePath("/app/khach-hang");
}
