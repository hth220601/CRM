"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAuditEvent } from "@/src/lib/audit/record";
import { isFeatureEnabled } from "@/src/lib/entitlements";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { sanitizePlainText } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  CUSTOM_FIELD_DATA_TYPES,
  CUSTOM_FIELD_ENTITY_TYPES,
  type CustomFieldDataType,
  type CustomFieldEntityType,
} from "@/src/server/queries/custom-fields";

export type CustomFieldActionState = ActionResult<Record<string, never>>;

const definitionSchema = z.object({
  entityType: z.enum(CUSTOM_FIELD_ENTITY_TYPES),
  internalKey: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]*$/)
    .max(64),
  label: z.string().trim().min(2).max(120),
  dataType: z.enum(CUSTOM_FIELD_DATA_TYPES),
  isRequired: z.boolean().default(false),
  displayOrder: z.coerce.number().int().min(0).max(10_000),
  optionsText: z.string().max(5_000).optional(),
});

const entityValueSchema = z.object({
  entityType: z.enum(CUSTOM_FIELD_ENTITY_TYPES),
  entityId: z.string().uuid(),
});

const writePermissionByEntity: Record<CustomFieldEntityType, string> = {
  customer: "customers.write",
  contact: "contacts.write",
  opportunity: "opportunities.write",
  product: "products.write",
  quotation: "quotations.write",
  order: "orders.write",
};

const entityPath: Record<CustomFieldEntityType, string> = {
  customer: "khach-hang",
  contact: "lien-he",
  opportunity: "co-hoi",
  product: "hang-hoa",
  quotation: "bao-gia",
  order: "don-hang",
};

function value(formData: FormData, key: string) {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw : "";
}

async function authorize(permission: string) {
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
  if (!hasPermission(session.context.permissions, permission)) {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Bạn không có quyền quản lý trường tùy chỉnh.",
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
  let featureEnabled = false;
  try {
    featureEnabled = await isFeatureEnabled(
      supabase,
      session.context.organizationId,
      "custom_fields",
    );
  } catch {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "INTERNAL" as const,
        error: "Chưa thể kiểm tra quyền lợi gói dịch vụ.",
      },
    };
  }
  if (!featureEnabled) {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Gói hiện tại chưa bao gồm trường tùy chỉnh.",
      },
    };
  }
  return { ok: true as const, context: session.context, supabase };
}

function parseOptions(raw: string | undefined) {
  return [
    ...new Set(
      (raw ?? "")
        .split(/[\n,]/)
        .map((option) => sanitizePlainText(option, 100))
        .filter(Boolean),
    ),
  ].slice(0, 50);
}

export async function createCustomFieldDefinitionAction(
  _previous: CustomFieldActionState,
  formData: FormData,
): Promise<CustomFieldActionState> {
  const parsed = definitionSchema.safeParse({
    entityType: value(formData, "entityType"),
    internalKey: value(formData, "internalKey"),
    label: value(formData, "label"),
    dataType: value(formData, "dataType"),
    isRequired: formData.get("isRequired") === "on",
    displayOrder: value(formData, "displayOrder") || "0",
    optionsText: value(formData, "optionsText") || undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Cấu hình trường chưa hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const options = parseOptions(parsed.data.optionsText);
  if (
    ["single_select", "multi_select"].includes(parsed.data.dataType) &&
    options.length === 0
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Trường lựa chọn cần ít nhất một phương án.",
      fieldErrors: { optionsText: ["Nhập mỗi phương án trên một dòng."] },
    };
  }

  const authorized = await authorize("settings.manage");
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const { data, error } = await supabase
    .from("custom_field_definitions")
    .insert({
      organization_id: context.organizationId,
      entity_type: parsed.data.entityType,
      internal_key: parsed.data.internalKey,
      label: sanitizePlainText(parsed.data.label, 120),
      data_type: parsed.data.dataType,
      is_required: parsed.data.isRequired,
      options,
      display_order: parsed.data.displayOrder,
      is_active: true,
      validation: {},
      created_by: context.userId,
      updated_by: context.userId,
    })
    .select("id")
    .single();
  if (error || !data) {
    return {
      ok: false,
      code: error?.code === "23505" ? "CONFLICT" : "INTERNAL",
      error:
        error?.code === "23505"
          ? "Internal key đã tồn tại trên loại bản ghi này."
          : `Chưa thể tạo trường: ${error?.message ?? "lỗi không xác định"}`,
    };
  }
  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "settings_change",
    entityType: "custom_field_definition",
    entityId: data.id as string,
    changes: {
      entityType: parsed.data.entityType,
      internalKey: parsed.data.internalKey,
      dataType: parsed.data.dataType,
    },
  });
  revalidatePath("/app/quan-tri/truong-tuy-chinh");
  return { ok: true, data: {}, message: "Đã tạo trường tùy chỉnh." };
}

export async function toggleCustomFieldDefinitionAction(
  definitionId: string,
  nextActive: boolean,
) {
  if (!z.string().uuid().safeParse(definitionId).success) return;
  const authorized = await authorize("settings.manage");
  if (!authorized.ok) return;
  const { context, supabase } = authorized;
  const { error } = await supabase
    .from("custom_field_definitions")
    .update({
      is_active: nextActive,
      updated_by: context.userId,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", definitionId)
    .is("deleted_at", null);
  if (error) throw new Error("Không thể đổi trạng thái trường tùy chỉnh.");
  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "settings_change",
    entityType: "custom_field_definition",
    entityId: definitionId,
    changes: { isActive: nextActive },
  });
  revalidatePath("/app/quan-tri/truong-tuy-chinh");
}

function blankValueRow(): Record<
  string,
  string | boolean | string[] | null
> {
  return {
    text_value: null,
    number_value: null,
    boolean_value: null,
    date_value: null,
    datetime_value: null,
    json_value: null,
  };
}

function parseFieldValue(
  formData: FormData,
  definition: {
    id: string;
    data_type: CustomFieldDataType;
    is_required: boolean;
    options: unknown;
  },
) {
  const inputName = `field_${definition.id}`;
  const rawValues = formData
    .getAll(inputName)
    .filter((item): item is string => typeof item === "string");
  const raw = rawValues.at(-1)?.trim() ?? "";
  const row = blankValueRow();

  if (definition.data_type === "checkbox") {
    row.boolean_value = raw === "true";
    return { ok: true as const, row };
  }
  if (definition.data_type === "multi_select") {
    const selected = rawValues.filter((item) => item !== "");
    const options = Array.isArray(definition.options)
      ? definition.options.filter(
          (item): item is string => typeof item === "string",
        )
      : [];
    if (selected.some((item) => !options.includes(item))) {
      return { ok: false as const, error: "Lựa chọn không hợp lệ." };
    }
    if (definition.is_required && selected.length === 0) {
      return { ok: false as const, error: "Trường bắt buộc chưa có giá trị." };
    }
    row.json_value = selected;
    return { ok: true as const, row };
  }
  if (!raw) {
    return definition.is_required
      ? { ok: false as const, error: "Trường bắt buộc chưa có giá trị." }
      : { ok: true as const, row };
  }

  if (
    definition.data_type === "number" ||
    definition.data_type === "currency" ||
    definition.data_type === "percentage"
  ) {
    if (!/^-?\d+(?:\.\d{1,8})?$/.test(raw)) {
      return { ok: false as const, error: "Số không hợp lệ." };
    }
    const number = Number(raw);
    if (
      definition.data_type === "percentage" &&
      (number < 0 || number > 100)
    ) {
      return { ok: false as const, error: "Tỷ lệ phải từ 0 đến 100." };
    }
    row.number_value = raw;
    return { ok: true as const, row };
  }
  if (definition.data_type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return { ok: false as const, error: "Ngày không hợp lệ." };
    }
    row.date_value = raw;
    return { ok: true as const, row };
  }
  if (definition.data_type === "datetime") {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      return { ok: false as const, error: "Ngày giờ không hợp lệ." };
    }
    row.datetime_value = date.toISOString();
    return { ok: true as const, row };
  }
  if (
    (definition.data_type === "single_select" &&
      !(Array.isArray(definition.options) && definition.options.includes(raw))) ||
    (definition.data_type === "email" &&
      !z.string().email().safeParse(raw).success) ||
    (definition.data_type === "url" && !z.url().safeParse(raw).success)
  ) {
    return { ok: false as const, error: "Giá trị không hợp lệ." };
  }
  row.text_value = sanitizePlainText(
    raw,
    definition.data_type === "long_text" ? 10_000 : 2_000,
  );
  return { ok: true as const, row };
}

export async function saveEntityCustomFieldsAction(
  _previous: CustomFieldActionState,
  formData: FormData,
): Promise<CustomFieldActionState> {
  const parsed = entityValueSchema.safeParse({
    entityType: value(formData, "entityType"),
    entityId: value(formData, "entityId"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Bản ghi tùy chỉnh không hợp lệ.",
    };
  }
  const authorized = await authorize(
    writePermissionByEntity[parsed.data.entityType],
  );
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const { data: canWrite, error: scopeError } = await supabase.rpc(
    "can_write_entity",
    {
      p_organization_id: context.organizationId,
      p_entity_type: parsed.data.entityType,
      p_entity_id: parsed.data.entityId,
    },
  );
  if (scopeError || canWrite !== true) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bản ghi nằm ngoài phạm vi được phép chỉnh sửa.",
    };
  }
  const { data: definitions, error } = await supabase
    .from("custom_field_definitions")
    .select("id, data_type, is_required, options")
    .eq("organization_id", context.organizationId)
    .eq("entity_type", parsed.data.entityType)
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("display_order");
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: "Chưa thể tải định nghĩa trường.",
    };
  }

  const rows: Record<string, unknown>[] = [];
  const fieldErrors: Record<string, string[]> = {};
  for (const definition of definitions ?? []) {
    const parsedValue = parseFieldValue(formData, {
      id: definition.id as string,
      data_type: definition.data_type as CustomFieldDataType,
      is_required: Boolean(definition.is_required),
      options: definition.options,
    });
    if (!parsedValue.ok) {
      fieldErrors[`field_${definition.id}`] = [parsedValue.error];
      continue;
    }
    rows.push({
      organization_id: context.organizationId,
      definition_id: definition.id,
      entity_id: parsed.data.entityId,
      ...parsedValue.row,
      created_by: context.userId,
      updated_by: context.userId,
    });
  }
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Một số trường tùy chỉnh chưa hợp lệ.",
      fieldErrors,
    };
  }
  if (rows.length > 0) {
    const { error: upsertError } = await supabase
      .from("custom_field_values")
      .upsert(rows, {
        onConflict: "organization_id,definition_id,entity_id",
      });
    if (upsertError) {
      return {
        ok: false,
        code: "INTERNAL",
        error: `Chưa thể lưu trường tùy chỉnh: ${upsertError.message}`,
      };
    }
  }
  revalidatePath(
    `/app/${entityPath[parsed.data.entityType]}/${parsed.data.entityId}`,
  );
  return {
    ok: true,
    data: {},
    message: "Đã cập nhật trường tùy chỉnh.",
  };
}
