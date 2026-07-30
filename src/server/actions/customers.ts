"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import {
  sanitizePlainText,
  validateUploadedFile,
} from "@/src/lib/security/content";
import {
  consumeRateLimit,
  hashSensitiveKey,
} from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { parseTaxCode } from "@/src/lib/tax-code";
import {
  resolveTenantSession,
  type ActiveTenantContext,
} from "@/src/lib/tenant/context";
import { getCustomerDuplicateSuggestions } from "@/src/server/queries/customers";
import {
  resolveCustomerTaxPolicy,
  validateTaxCodeForPolicy,
} from "@/src/server/services/customers/tax-policy";
import { DuplicateCustomerService } from "@/src/server/services/customers";
import {
  dryRunCustomerImport,
  getCustomerImport,
  parseCustomerImportFile,
  validateMappings,
  type CustomerImportTargetField,
  type ImportMapping,
} from "@/src/server/services/customer-import";

export type CustomerActionState = ActionResult<{ customerId: string }>;
export type CustomerImportActionState = ActionResult<{ importId: string }>;
export type CustomerCollaborationState = ActionResult<Record<string, never>>;
export type CustomerViewActionState = ActionResult<Record<string, never>>;

const optionalText = (maximum: number) =>
  z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().trim().max(maximum).optional(),
  );

const customerNoteSchema = z.object({
  customerId: z.string().uuid(),
  title: z.string().trim().max(160).optional(),
  content: z.string().trim().min(1).max(10_000),
  isPinned: z.boolean().default(false),
});

const customerCommentSchema = z.object({
  customerId: z.string().uuid(),
  content: z.string().trim().min(1).max(5_000),
  mentionedUserIds: z.array(z.string().uuid()).max(10).default([]),
});

const customerViewConfigurationSchema = z
  .object({
    q: z.string().trim().max(200).optional(),
    status: z.enum(["prospect", "active", "inactive"]).optional(),
    type: z.string().uuid().optional(),
    source: z.string().uuid().optional(),
    owner: z.string().uuid().optional(),
    team: z.string().uuid().optional(),
    tag: z.string().uuid().optional(),
    province: z.string().trim().max(120).optional(),
    deleted: z.enum(["true"]).optional(),
    sort: z
      .enum(["code", "name", "created_at", "total_revenue", "total_receivable"])
      .optional(),
    direction: z.enum(["asc", "desc"]).optional(),
  })
  .strict();

const customerViewSchema = z.object({
  name: z.string().trim().min(2).max(120),
  configuration: customerViewConfigurationSchema,
  isShared: z.boolean(),
});

const customerBulkSchema = z
  .object({
    customerIds: z.array(z.string().uuid()).min(1).max(100),
    operation: z.enum([
      "assign_owner",
      "assign_team",
      "add_tag",
      "archive",
      "restore",
    ]),
    targetId: z.string().uuid().optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((value, context) => {
    if (
      ["assign_owner", "assign_team", "add_tag"].includes(value.operation) &&
      !value.targetId
    ) {
      context.addIssue({
        code: "custom",
        path: ["targetId"],
        message: "Cần chọn giá trị áp dụng.",
      });
    }
    if (value.operation === "archive" && (value.reason?.length ?? 0) < 3) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Cần nhập lý do lưu trữ.",
      });
    }
  });

const optionalUuid = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Mã bản ghi không hợp lệ.").optional(),
);

const optionalEmail = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z
    .string()
    .trim()
    .toLowerCase()
    .email("Email không hợp lệ.")
    .max(254)
    .optional(),
);

const optionalWebsite = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z
    .string()
    .trim()
    .max(500)
    .refine((value) => {
      if (!value) return true;
      try {
        const url = new URL(
          /^[a-z][a-z\d+.-]*:\/\//i.test(value)
            ? value
            : `https://${value}`,
        );
        return ["http:", "https:"].includes(url.protocol);
      } catch {
        return false;
      }
    }, "Website không hợp lệ.")
    .optional(),
);

const customerInputSchema = z.object({
  name: z.string().trim().min(2, "Tên khách hàng là bắt buộc.").max(240),
  code: optionalText(80),
  customerTypeId: optionalUuid,
  sourceId: optionalUuid,
  ownerMembershipId: optionalUuid,
  teamId: optionalUuid,
  shortName: optionalText(120),
  tradingName: optionalText(240),
  taxId: optionalText(32),
  phone: optionalText(32),
  email: optionalEmail,
  website: optionalWebsite,
  industry: optionalText(120),
  status: z.enum(["prospect", "active", "inactive"]).default("prospect"),
  estimatedRevenue: z
    .string()
    .trim()
    .regex(/^\d{1,16}(?:\.\d{1,4})?$/, "Doanh thu dự kiến không hợp lệ.")
    .default("0"),
  companySize: optionalText(80),
  notes: optionalText(10_000),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Mã quốc gia phải có 2 ký tự.")
    .default("VN"),
  province: optionalText(100),
  district: optionalText(100),
  ward: optionalText(100),
  postalCode: optionalText(20),
  latitude: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.coerce.number().min(-90).max(90).optional(),
  ),
  longitude: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.coerce.number().min(-180).max(180).optional(),
  ),
  billingAddress: optionalText(500),
});

const taxLookupMetadataSchema = z.object({
  provider: z.string().trim().min(1).max(80),
  status: z.enum(["found", "not_found", "unavailable"]),
  referenceId: z.string().trim().max(240).nullable(),
  fieldsUpdated: z.array(z.string().trim().min(1).max(80)).max(40),
});

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseTaxLookupMetadata(formData: FormData) {
  const provider = text(formData, "taxLookupProvider");
  const status = text(formData, "taxLookupStatus");
  if (!provider || !status) return null;

  let fieldsUpdated: unknown = [];
  try {
    fieldsUpdated = JSON.parse(
      text(formData, "taxLookupFieldsUpdated") || "[]",
    );
  } catch {
    return null;
  }
  const parsed = taxLookupMetadataSchema.safeParse({
    provider,
    status,
    referenceId: text(formData, "taxLookupReferenceId") || null,
    fieldsUpdated,
  });
  return parsed.success ? parsed.data : null;
}

function parseCustomerForm(formData: FormData) {
  return customerInputSchema.safeParse({
    name: text(formData, "name"),
    code: text(formData, "code"),
    customerTypeId: text(formData, "customerTypeId"),
    sourceId: text(formData, "sourceId"),
    ownerMembershipId: text(formData, "ownerMembershipId"),
    teamId: text(formData, "teamId"),
    shortName: text(formData, "shortName"),
    tradingName: text(formData, "tradingName"),
    taxId: text(formData, "taxId"),
    phone: text(formData, "phone"),
    email: text(formData, "email"),
    website: text(formData, "website"),
    industry: text(formData, "industry"),
    status: text(formData, "status") || "prospect",
    estimatedRevenue: text(formData, "estimatedRevenue") || "0",
    companySize: text(formData, "companySize"),
    notes: text(formData, "notes"),
    countryCode: text(formData, "countryCode") || "VN",
    province: text(formData, "province"),
    district: text(formData, "district"),
    ward: text(formData, "ward"),
    postalCode: text(formData, "postalCode"),
    latitude: text(formData, "latitude"),
    longitude: text(formData, "longitude"),
    billingAddress: text(formData, "billingAddress"),
  });
}

async function requireCustomerMutation(permission = "customers.write") {
  const tenantSession = await resolveTenantSession();
  if (tenantSession.status !== "ready") {
    return {
      authorized: false as const,
      error: {
        ok: false as const,
        code: "AUTH_REQUIRED" as const,
        error: "Phiên đăng nhập hoặc workspace không còn hợp lệ.",
      },
    };
  }
  if (!hasPermission(tenantSession.context.permissions, permission)) {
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
  return { authorized: true as const, context: tenantSession.context, supabase };
}

function customerPayload(
  data: z.infer<typeof customerInputSchema>,
  fallbackOwnerMembershipId: string,
) {
  return {
    code: data.code ?? null,
    customer_type_id: data.customerTypeId ?? null,
    source_id: data.sourceId ?? null,
    owner_membership_id:
      data.ownerMembershipId ?? fallbackOwnerMembershipId,
    team_id: data.teamId ?? null,
    name: sanitizePlainText(data.name, 240),
    short_name: data.shortName
      ? sanitizePlainText(data.shortName, 120)
      : null,
    trading_name: data.tradingName
      ? sanitizePlainText(data.tradingName, 240)
      : null,
    tax_id: data.taxId ? parseTaxCode(data.taxId).displayValue : null,
    phone: data.phone ? sanitizePlainText(data.phone, 32) : null,
    email: data.email ?? null,
    website: data.website ?? null,
    industry: data.industry ? sanitizePlainText(data.industry, 120) : null,
    status: data.status,
    estimated_revenue: data.estimatedRevenue,
    company_size: data.companySize
      ? sanitizePlainText(data.companySize, 80)
      : null,
    notes: data.notes ? sanitizePlainText(data.notes, 10_000) : null,
    country_code: data.countryCode,
    province: data.province ? sanitizePlainText(data.province, 100) : null,
    district: data.district ? sanitizePlainText(data.district, 100) : null,
    ward: data.ward ? sanitizePlainText(data.ward, 100) : null,
    postal_code: data.postalCode
      ? sanitizePlainText(data.postalCode, 20)
      : null,
    latitude: data.latitude ?? null,
    longitude: data.longitude ?? null,
    ...(data.billingAddress
      ? {
          billing_address: {
            line1: sanitizePlainText(data.billingAddress, 500),
            ward: data.ward ?? null,
            district: data.district ?? null,
            province: data.province ?? null,
            postal_code: data.postalCode ?? null,
            country_code: data.countryCode,
          },
        }
      : {}),
  };
}

async function validateCustomerTaxCode(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  organizationId: string,
  data: z.infer<typeof customerInputSchema>,
): Promise<CustomerActionState | null> {
  if (!supabase) {
    return {
      ok: false,
      code: "CONFIGURATION",
      error: "Supabase chưa được cấu hình.",
    };
  }
  try {
    const policy = await resolveCustomerTaxPolicy(
      supabase,
      organizationId,
      data.customerTypeId,
    );
    const taxCodeError = validateTaxCodeForPolicy(data.taxId, policy);
    return taxCodeError
      ? {
          ok: false,
          code: "VALIDATION",
          error: "Vui lòng kiểm tra lại thông tin khách hàng.",
          fieldErrors: { taxId: [taxCodeError] },
        }
      : null;
  } catch (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error:
        error instanceof Error
          ? error.message
          : "Không thể kiểm tra chính sách mã số thuế.",
    };
  }
}

function mutationError(
  message: string,
  code?: string,
): CustomerActionState {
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
        ? "Khách hàng có mã số thuế này vừa được tạo bởi một người dùng khác."
        : message,
  };
}

function extractId(value: unknown): string | null {
  const row = Array.isArray(value) ? value[0] : value;
  return row &&
    typeof row === "object" &&
    "id" in row &&
    typeof row.id === "string"
    ? row.id
    : null;
}

async function recordCustomerTaxLookup(
  supabase: NonNullable<
    Awaited<ReturnType<typeof createServerSupabaseClient>>
  >,
  organizationId: string,
  customerId: string,
  formData: FormData,
) {
  const metadata = parseTaxLookupMetadata(formData);
  if (!metadata) return;
  await supabase.rpc("record_customer_tax_lookup", {
    p_organization_id: organizationId,
    p_customer_id: customerId,
    p_provider: metadata.provider,
    p_status: metadata.status,
    p_reference_id: metadata.referenceId,
    p_fields_updated: metadata.fieldsUpdated,
  });
}

async function persistCustomerDuplicateSuggestions(
  context: ActiveTenantContext,
  customerId: string,
  supabase: NonNullable<
    Awaited<ReturnType<typeof createServerSupabaseClient>>
  >,
) {
  const suggestions = await getCustomerDuplicateSuggestions(context, customerId);
  if (suggestions.length === 0) return;
  await supabase.from("duplicate_candidates").upsert(
    suggestions.map((suggestion) => ({
      organization_id: context.organizationId,
      entity_type: "customer",
      source_entity_id: customerId,
      candidate_entity_id: suggestion.id,
      confidence: suggestion.score,
      matched_fields: suggestion.matchedFields,
      status: "pending",
    })),
    {
      onConflict:
        "organization_id,entity_type,source_entity_id,candidate_entity_id",
    },
  );
}

function customerTagIds(formData: FormData) {
  return [
    ...new Set(
      formData
        .getAll("tagIds")
        .filter((value): value is string => typeof value === "string")
        .filter((tagId) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            tagId,
          ),
        ),
    ),
  ];
}

export async function createCustomerAction(
  _previousState: CustomerActionState,
  formData: FormData,
): Promise<CustomerActionState> {
  const parsed = parseCustomerForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra lại thông tin khách hàng.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireCustomerMutation();
  if (!authorized.authorized) return authorized.error;
  const { context, supabase } = authorized;
  const taxCodeError = await validateCustomerTaxCode(
    supabase,
    context.organizationId,
    parsed.data,
  );
  if (taxCodeError) return taxCodeError;
  const duplicateService = new DuplicateCustomerService(
    supabase,
    context.organizationId,
  );
  const exactDuplicate = await duplicateService.findExactDuplicate(
    parsed.data.taxId,
  );
  const overrideRequested = formData.get("duplicateOverride") === "on";
  const overrideReason = sanitizePlainText(
    text(formData, "duplicateOverrideReason"),
    500,
  );
  const duplicateReferenceId = text(formData, "duplicateReferenceId");

  if (exactDuplicate && !overrideRequested) {
    return {
      ok: false,
      code: "CONFLICT",
      error: `Mã số thuế này đã thuộc hồ sơ ${exactDuplicate.code} · ${exactDuplicate.name}.`,
      fieldErrors: {
        taxId: ["Mở hồ sơ hiện có hoặc dùng quyền override kèm lý do."],
      },
    };
  }
  if (overrideRequested) {
    if (
      !exactDuplicate ||
      duplicateReferenceId !== exactDuplicate.id ||
      overrideReason.length < 3 ||
      !duplicateService.canOverrideDuplicate(context.permissions)
    ) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error:
          "Yêu cầu tạo hồ sơ trùng không hợp lệ hoặc bạn không có quyền override.",
      };
    }
  }

  const payload = customerPayload(parsed.data, context.membershipId);
  const tags = customerTagIds(formData);
  const { data, error } = overrideRequested
    ? await supabase.rpc("create_customer_with_duplicate_override", {
        p_organization_id: context.organizationId,
        p_customer: payload,
        p_tag_ids: tags,
        p_duplicate_reference_id: duplicateReferenceId,
        p_reason: overrideReason,
      })
    : await supabase.rpc("create_customer_with_relations", {
        p_organization_id: context.organizationId,
        p_customer: payload,
        p_tag_ids: tags,
      });
  if (error) {
    return mutationError(
      "Chưa thể tạo khách hàng. Vui lòng thử lại.",
      error.code,
    );
  }

  const customerId = extractId(data);
  if (!customerId) {
    return mutationError("Database không trả về khách hàng vừa tạo.");
  }

  await recordCustomerTaxLookup(
    supabase,
    context.organizationId,
    customerId,
    formData,
  );
  await persistCustomerDuplicateSuggestions(context, customerId, supabase);
  revalidatePath("/app/khach-hang");
  redirect(`/app/khach-hang/${customerId}?created=1`);
}

export async function updateCustomerAction(
  customerId: string,
  _previousState: CustomerActionState,
  formData: FormData,
): Promise<CustomerActionState> {
  if (!z.string().uuid().safeParse(customerId).success) {
    return { ok: false, code: "VALIDATION", error: "Khách hàng không hợp lệ." };
  }
  const parsed = parseCustomerForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra lại thông tin khách hàng.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireCustomerMutation();
  if (!authorized.authorized) return authorized.error;
  const { context, supabase } = authorized;
  const taxCodeError = await validateCustomerTaxCode(
    supabase,
    context.organizationId,
    parsed.data,
  );
  if (taxCodeError) return taxCodeError;
  const { error } = await supabase.rpc("update_customer_with_relations", {
    p_organization_id: context.organizationId,
    p_customer_id: customerId,
    p_customer: customerPayload(parsed.data, context.membershipId),
    p_tag_ids: customerTagIds(formData),
    p_reason: sanitizePlainText(text(formData, "changeReason"), 500) || null,
  });
  if (error) {
    return mutationError(
      "Chưa thể cập nhật khách hàng. Vui lòng thử lại.",
      error.code,
    );
  }

  await recordCustomerTaxLookup(
    supabase,
    context.organizationId,
    customerId,
    formData,
  );
  revalidatePath("/app/khach-hang");
  revalidatePath(`/app/khach-hang/${customerId}`);
  redirect(`/app/khach-hang/${customerId}?updated=1`);
}

export async function softDeleteCustomerAction(
  customerId: string,
  formData: FormData,
) {
  if (!z.string().uuid().safeParse(customerId).success) {
    redirect("/app/khach-hang?error=invalid-customer");
  }
  const authorized = await requireCustomerMutation("customers.delete");
  if (!authorized.authorized) {
    redirect(`/app/khach-hang/${customerId}?error=forbidden`);
  }
  const { context, supabase } = authorized;
  const { error } = await supabase
    .from("customers")
    .update({
      deleted_at: new Date().toISOString(),
      updated_by: context.userId,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", customerId)
    .is("deleted_at", null);
  if (error) redirect(`/app/khach-hang/${customerId}?error=delete`);

  revalidatePath("/app/khach-hang");
  const reason = text(formData, "reason");
  redirect(
    `/app/khach-hang?deleted=1${reason ? `&reason=${encodeURIComponent(reason)}` : ""}`,
  );
}

export async function restoreCustomerAction(customerId: string) {
  if (!z.string().uuid().safeParse(customerId).success) {
    redirect("/app/khach-hang?deleted=true&error=invalid-customer");
  }
  const authorized = await requireCustomerMutation("customers.delete");
  if (!authorized.authorized) {
    redirect("/app/khach-hang?deleted=true&error=forbidden");
  }
  const { context, supabase } = authorized;
  const { error } = await supabase
    .from("customers")
    .update({ deleted_at: null, updated_by: context.userId })
    .eq("organization_id", context.organizationId)
    .eq("id", customerId)
    .not("deleted_at", "is", null);
  if (error) redirect("/app/khach-hang?deleted=true&error=restore");
  revalidatePath("/app/khach-hang");
  redirect(`/app/khach-hang/${customerId}?restored=1`);
}

export async function saveCustomerViewAction(
  _previous: CustomerViewActionState,
  formData: FormData,
): Promise<CustomerViewActionState> {
  let configuration: unknown = {};
  try {
    configuration = JSON.parse(text(formData, "configuration") || "{}");
  } catch {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Cấu hình bộ lọc không hợp lệ.",
    };
  }
  const parsed = customerViewSchema.safeParse({
    name: text(formData, "name"),
    configuration,
    isShared: formData.get("isShared") === "on",
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Tên hoặc cấu hình bộ lọc chưa hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireCustomerMutation("customers.read");
  if (!authorized.authorized) return authorized.error;
  const { context, supabase } = authorized;
  if (
    parsed.data.isShared &&
    !hasPermission(context.permissions, "reports.share")
  ) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền chia sẻ bộ lọc trong workspace.",
    };
  }
  const { error } = await supabase.from("saved_views").insert({
    organization_id: context.organizationId,
    owner_user_id: context.userId,
    entity_type: "customer",
    name: sanitizePlainText(parsed.data.name, 120),
    configuration: parsed.data.configuration,
    is_shared: parsed.data.isShared,
  });
  if (error) {
    return {
      ok: false,
      code: error.code === "23505" ? "CONFLICT" : "INTERNAL",
      error: `Chưa thể lưu bộ lọc: ${error.message}`,
    };
  }
  revalidatePath("/app/khach-hang");
  return { ok: true, data: {}, message: "Đã lưu bộ lọc hiện tại." };
}

export async function deleteCustomerViewAction(viewId: string): Promise<void> {
  if (!z.string().uuid().safeParse(viewId).success) return;
  const authorized = await requireCustomerMutation("customers.read");
  if (!authorized.authorized) return;
  const { context, supabase } = authorized;
  const { error } = await supabase
    .from("saved_views")
    .update({ deleted_at: new Date().toISOString() })
    .eq("organization_id", context.organizationId)
    .eq("owner_user_id", context.userId)
    .eq("entity_type", "customer")
    .eq("id", viewId)
    .is("deleted_at", null);
  if (error) {
    throw new Error(`Không thể xóa bộ lọc đã lưu: ${error.message}`);
  }
  revalidatePath("/app/khach-hang");
}

export async function bulkUpdateCustomersAction(
  formData: FormData,
): Promise<void> {
  let customerIds: unknown = [];
  try {
    customerIds = JSON.parse(text(formData, "customerIds") || "[]");
  } catch {
    redirect("/app/khach-hang?error=invalid-bulk-selection");
  }
  const parsed = customerBulkSchema.safeParse({
    customerIds,
    operation: text(formData, "operation"),
    targetId: text(formData, "targetId") || undefined,
    reason: sanitizePlainText(text(formData, "reason"), 500) || undefined,
  });
  if (!parsed.success) {
    redirect("/app/khach-hang?error=invalid-bulk-operation");
  }

  const permission = ["archive", "restore"].includes(parsed.data.operation)
    ? "customers.delete"
    : "customers.write";
  const authorized = await requireCustomerMutation(permission);
  if (!authorized.authorized) {
    redirect("/app/khach-hang?error=forbidden");
  }
  const { context, supabase } = authorized;
  const ids = [...new Set(parsed.data.customerIds)];
  let changedCount = 0;

  if (parsed.data.operation === "add_tag") {
    const { data: tag } = await supabase
      .from("tags")
      .select("id")
      .eq("organization_id", context.organizationId)
      .eq("id", parsed.data.targetId!)
      .is("deleted_at", null)
      .maybeSingle();
    if (!tag) redirect("/app/khach-hang?error=invalid-bulk-target");
    const { data, error } = await supabase
      .from("customer_tags")
      .upsert(
        ids.map((customerId) => ({
          organization_id: context.organizationId,
          customer_id: customerId,
          tag_id: parsed.data.targetId!,
          created_by: context.userId,
        })),
        {
          onConflict: "organization_id,customer_id,tag_id",
          ignoreDuplicates: true,
        },
      )
      .select("id");
    if (error) redirect("/app/khach-hang?error=bulk-update");
    changedCount = data?.length ?? 0;
  } else {
    let values: Record<string, unknown>;
    if (parsed.data.operation === "assign_owner") {
      const { data: membership } = await supabase
        .from("memberships")
        .select("id")
        .eq("organization_id", context.organizationId)
        .eq("id", parsed.data.targetId!)
        .eq("status", "active")
        .maybeSingle();
      if (!membership) redirect("/app/khach-hang?error=invalid-bulk-target");
      values = { owner_membership_id: parsed.data.targetId };
    } else if (parsed.data.operation === "assign_team") {
      const { data: team } = await supabase
        .from("teams")
        .select("id")
        .eq("organization_id", context.organizationId)
        .eq("id", parsed.data.targetId!)
        .eq("is_active", true)
        .is("deleted_at", null)
        .maybeSingle();
      if (!team) redirect("/app/khach-hang?error=invalid-bulk-target");
      values = { team_id: parsed.data.targetId };
    } else if (parsed.data.operation === "archive") {
      values = { deleted_at: new Date().toISOString() };
    } else {
      values = { deleted_at: null };
    }
    const { data, error } = await supabase
      .from("customers")
      .update({ ...values, updated_by: context.userId })
      .eq("organization_id", context.organizationId)
      .in("id", ids)
      .select("id");
    if (error) redirect("/app/khach-hang?error=bulk-update");
    changedCount = data?.length ?? 0;
  }

  revalidatePath("/app/khach-hang");
  redirect(
    `/app/khach-hang?bulk=${parsed.data.operation}&count=${changedCount}`,
  );
}

export async function saveCustomerDuplicateSuggestionsAction(
  customerId: string,
) {
  if (!z.string().uuid().safeParse(customerId).success) {
    redirect("/app/khach-hang?error=invalid-customer");
  }
  const authorized = await requireCustomerMutation();
  if (!authorized.authorized) {
    redirect(`/app/khach-hang/${customerId}?tab=duplicates&error=forbidden`);
  }
  const { context, supabase } = authorized;
  if (!hasPermission(context.permissions, "customer.duplicate.view")) {
    redirect(`/app/khach-hang/${customerId}?error=forbidden`);
  }
  const suggestions = await getCustomerDuplicateSuggestions(context, customerId);
  if (suggestions.length > 0) {
    const { error } = await supabase.from("duplicate_candidates").upsert(
      suggestions.map((suggestion) => ({
        organization_id: context.organizationId,
        entity_type: "customer",
        source_entity_id: customerId,
        candidate_entity_id: suggestion.id,
        confidence: suggestion.score,
        matched_fields: suggestion.matchedFields,
        status: "pending",
      })),
      {
        onConflict:
          "organization_id,entity_type,source_entity_id,candidate_entity_id",
      },
    );
    if (error) {
      redirect(
        `/app/khach-hang/${customerId}?tab=duplicates&error=save-duplicates`,
      );
    }
  }
  revalidatePath(`/app/khach-hang/${customerId}`);
  redirect(`/app/khach-hang/${customerId}?tab=duplicates&scanned=1`);
}

export async function dismissCustomerDuplicateAction(
  customerId: string,
  candidateId: string,
) {
  if (
    !z.string().uuid().safeParse(customerId).success ||
    !z.string().uuid().safeParse(candidateId).success
  ) {
    redirect("/app/khach-hang?error=invalid-customer");
  }
  const authorized = await requireCustomerMutation();
  if (!authorized.authorized) {
    redirect(`/app/khach-hang/${customerId}?tab=duplicates&error=forbidden`);
  }
  const { context, supabase } = authorized;
  if (!hasPermission(context.permissions, "customer.duplicate.view")) {
    redirect(`/app/khach-hang/${customerId}?error=forbidden`);
  }
  await supabase
    .from("duplicate_candidates")
    .update({
      status: "dismissed",
      reviewed_by: context.userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("organization_id", context.organizationId)
    .eq("entity_type", "customer")
    .eq("source_entity_id", customerId)
    .eq("candidate_entity_id", candidateId);
  revalidatePath(`/app/khach-hang/${customerId}`);
  redirect(`/app/khach-hang/${customerId}?tab=duplicates&dismissed=1`);
}

export async function mergeCustomersAction(
  survivorCustomerId: string,
  mergedCustomerId: string,
  formData: FormData,
) {
  if (
    !z.string().uuid().safeParse(survivorCustomerId).success ||
    !z.string().uuid().safeParse(mergedCustomerId).success ||
    survivorCustomerId === mergedCustomerId
  ) {
    redirect("/app/khach-hang?error=invalid-merge");
  }
  const reason = sanitizePlainText(text(formData, "reason"), 500);
  if (reason.length < 3) {
    redirect(
      `/app/khach-hang/${survivorCustomerId}?tab=duplicates&error=merge-reason`,
    );
  }
  const authorized = await requireCustomerMutation();
  if (!authorized.authorized) {
    redirect(
      `/app/khach-hang/${survivorCustomerId}?tab=duplicates&error=forbidden`,
    );
  }
  const { context, supabase } = authorized;
  if (!hasPermission(context.permissions, "customer.duplicate.view")) {
    redirect(`/app/khach-hang/${survivorCustomerId}?error=forbidden`);
  }
  const fieldValues: Record<string, string> = {};
  for (const field of [
    "name",
    "short_name",
    "trading_name",
    "tax_id",
    "phone",
    "email",
    "website",
  ]) {
    const value = text(formData, field);
    if (value) fieldValues[field] = sanitizePlainText(value, 500);
  }

  const { error } = await supabase.rpc("merge_customers", {
    p_organization_id: context.organizationId,
    p_survivor_customer_id: survivorCustomerId,
    p_merged_customer_id: mergedCustomerId,
    p_field_values: fieldValues,
    p_reason: reason,
  });
  if (error) {
    redirect(
      `/app/khach-hang/${survivorCustomerId}?tab=duplicates&error=merge`,
    );
  }

  await supabase
    .from("duplicate_candidates")
    .update({
      status: "merged",
      reviewed_by: context.userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("organization_id", context.organizationId)
    .eq("entity_type", "customer")
    .or(
      `and(source_entity_id.eq.${survivorCustomerId},candidate_entity_id.eq.${mergedCustomerId}),and(source_entity_id.eq.${mergedCustomerId},candidate_entity_id.eq.${survivorCustomerId})`,
    );

  revalidatePath("/app/khach-hang");
  revalidatePath(`/app/khach-hang/${survivorCustomerId}`);
  redirect(`/app/khach-hang/${survivorCustomerId}?merged=1`);
}

export async function createCustomerNoteAction(
  _previous: CustomerCollaborationState,
  formData: FormData,
): Promise<CustomerCollaborationState> {
  const parsed = customerNoteSchema.safeParse({
    customerId: text(formData, "customerId"),
    title: text(formData, "title") || undefined,
    content: text(formData, "content"),
    isPinned: formData.get("isPinned") === "on",
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Nội dung ghi chú không hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await requireCustomerMutation();
  if (!authorized.authorized) return authorized.error;
  const { context, supabase } = authorized;
  const { data: canWrite, error: scopeError } = await supabase.rpc(
    "can_write_customer",
    {
      p_organization_id: context.organizationId,
      p_customer_id: parsed.data.customerId,
    },
  );
  if (scopeError || canWrite !== true) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền ghi chú trên khách hàng này.",
    };
  }
  const { error } = await supabase.from("notes").insert({
    organization_id: context.organizationId,
    entity_type: "customer",
    entity_id: parsed.data.customerId,
    title: parsed.data.title
      ? sanitizePlainText(parsed.data.title, 160)
      : null,
    content_plain: sanitizePlainText(parsed.data.content, 10_000),
    is_pinned: parsed.data.isPinned,
    created_by: context.userId,
    updated_by: context.userId,
  });
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể thêm ghi chú: ${error.message}`,
    };
  }
  revalidatePath(`/app/khach-hang/${parsed.data.customerId}`);
  return {
    ok: true,
    data: {},
    message: "Đã thêm ghi chú vào hồ sơ khách hàng.",
  };
}

export async function createCustomerCommentAction(
  _previous: CustomerCollaborationState,
  formData: FormData,
): Promise<CustomerCollaborationState> {
  const parsed = customerCommentSchema.safeParse({
    customerId: text(formData, "customerId"),
    content: text(formData, "content"),
    mentionedUserIds: formData
      .getAll("mentionedUserIds")
      .filter((value): value is string => typeof value === "string"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Nội dung trao đổi không hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await requireCustomerMutation();
  if (!authorized.authorized) return authorized.error;
  const { context, supabase } = authorized;
  const { data: canWrite, error: scopeError } = await supabase.rpc(
    "can_write_customer",
    {
      p_organization_id: context.organizationId,
      p_customer_id: parsed.data.customerId,
    },
  );
  if (scopeError || canWrite !== true) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền trao đổi trên khách hàng này.",
    };
  }

  const { error } = await supabase.rpc(
    "create_customer_comment_with_mentions",
    {
      p_organization_id: context.organizationId,
      p_customer_id: parsed.data.customerId,
      p_content: sanitizePlainText(parsed.data.content, 5_000),
      p_mentioned_user_ids: [...new Set(parsed.data.mentionedUserIds)],
    },
  );
  if (error) {
    return {
      ok: false,
      code: error.code === "P0001" ? "VALIDATION" : "INTERNAL",
      error:
        error.code === "P0001"
          ? "Danh sách người được nhắc không hợp lệ."
          : `Chưa thể gửi trao đổi: ${error.message}`,
    };
  }
  revalidatePath(`/app/khach-hang/${parsed.data.customerId}`);
  return {
    ok: true,
    data: {},
    message: "Đã đăng trao đổi nội bộ.",
  };
}

async function requireCustomerImport() {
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
  if (!hasPermission(session.context.permissions, "customers.import")) {
    return {
      authorized: false as const,
      error: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Bạn không có quyền nhập khách hàng.",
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
  return { authorized: true as const, context: session.context, supabase };
}

async function applyImportRateLimit(organizationId: string, userId: string) {
  await consumeRateLimit({
    bucket: "import",
    key: await hashSensitiveKey(`${organizationId}:${userId}:customer-import`),
    limit: 10,
    windowSeconds: 60,
  });
}

function importFailure(error: unknown): CustomerImportActionState {
  const message =
    error instanceof Error && error.message
      ? error.message
      : "Chưa thể xử lý tệp import.";
  return {
    ok: false,
    code: "VALIDATION",
    error: sanitizePlainText(message, 500),
  };
}

async function insertInChunks(
  supabase: NonNullable<
    Awaited<ReturnType<typeof createServerSupabaseClient>>
  >,
  table: "import_rows" | "import_mappings",
  values: Record<string, unknown>[],
  size = 500,
) {
  for (let index = 0; index < values.length; index += size) {
    const { error } = await supabase
      .from(table)
      .insert(values.slice(index, index + size));
    if (error) throw new Error(error.message);
  }
}

export async function uploadCustomerImportAction(
  _previousState: CustomerImportActionState,
  formData: FormData,
): Promise<CustomerImportActionState> {
  const authorized = await requireCustomerImport();
  if (!authorized.authorized) return authorized.error;
  const { context, supabase } = authorized;

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng chọn tệp Excel hoặc CSV.",
    };
  }
  const validation = await validateUploadedFile(file);
  if (!validation.ok) {
    return { ok: false, code: "VALIDATION", error: validation.error };
  }
  if (!["xlsx", "csv"].includes(validation.extension)) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Import khách hàng chỉ hỗ trợ tệp .xlsx hoặc .csv.",
    };
  }

  let createdImportId: string;
  try {
    await applyImportRateLimit(context.organizationId, context.userId);
    const parsed = await parseCustomerImportFile(file);
    const importId = crypto.randomUUID();
    createdImportId = importId;
    let attachmentId: string | null = null;

    if (hasPermission(context.permissions, "files.write")) {
      const candidateAttachmentId = crypto.randomUUID();
      const storagePath = `${context.organizationId}/imports/customers/${candidateAttachmentId}/${validation.safeFileName}`;
      const { error: attachmentError } = await supabase
        .from("attachments")
        .insert({
          id: candidateAttachmentId,
          organization_id: context.organizationId,
          storage_bucket: "crm-private",
          storage_path: storagePath,
          original_file_name: validation.safeFileName,
          mime_type: validation.mimeType,
          size_bytes: file.size,
          status: "pending",
          uploaded_by: context.userId,
      });
      if (!attachmentError) {
        const fileBytes = await file.arrayBuffer();
        const { error: uploadError } = await supabase.storage
          .from("crm-private")
          .upload(storagePath, fileBytes, {
            contentType: validation.mimeType,
            upsert: false,
          });
        if (!uploadError) {
          const checksumBytes = new Uint8Array(
            await crypto.subtle.digest("SHA-256", fileBytes),
          );
          const checksum = Array.from(checksumBytes)
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");
          const { error: finalizeError } = await supabase.rpc(
            "finalize_attachment_upload",
            {
              p_organization_id: context.organizationId,
              p_attachment_id: candidateAttachmentId,
              p_checksum_sha256: checksum,
            },
          );
          if (!finalizeError) attachmentId = candidateAttachmentId;
        }
      }
    }

    const { error: importError } = await supabase.from("imports").insert({
      id: importId,
      organization_id: context.organizationId,
      entity_type: "customer",
      file_attachment_id: attachmentId,
      file_name: validation.safeFileName,
      sheet_name: parsed.sheetName,
      status: "uploaded",
      total_rows: parsed.rows.length,
      dry_run_summary: {
        source_columns: parsed.headers,
        header_issues: parsed.headerIssues,
      },
      started_by: context.userId,
    });
    if (importError) throw new Error(importError.message);

    const suggestedMappings = parsed.suggestedMappings.filter(
      (
        mapping,
      ): mapping is {
        sourceColumn: string;
        targetField: CustomerImportTargetField;
      } => Boolean(mapping.targetField),
    );
    if (suggestedMappings.length > 0) {
      await insertInChunks(
        supabase,
        "import_mappings",
        suggestedMappings.map((mapping) => ({
          organization_id: context.organizationId,
          import_id: importId,
          source_column: mapping.sourceColumn,
          target_field: mapping.targetField,
          transformation: {},
        })),
      );
    }
    await insertInChunks(
      supabase,
      "import_rows",
      parsed.rows.map((row) => ({
        organization_id: context.organizationId,
        import_id: importId,
        row_number: row.rowNumber,
        raw_data: row.rawData,
        status: "pending",
        errors: [],
        warnings: [],
      })),
    );
  } catch (error) {
    return importFailure(error);
  }
  revalidatePath("/app/khach-hang/import");
  redirect(`/app/khach-hang/import/${createdImportId}`);
}

function mappingsFromFormData(formData: FormData): ImportMapping[] {
  const count = Math.min(Math.max(Number(text(formData, "mappingCount")), 0), 200);
  const mappings: ImportMapping[] = [];
  for (let index = 0; index < count; index += 1) {
    const sourceColumn = text(formData, `source_${index}`);
    const targetField = text(
      formData,
      `target_${index}`,
    ) as CustomerImportTargetField;
    if (sourceColumn && targetField) {
      mappings.push({ sourceColumn, targetField });
    }
  }
  return mappings;
}

export async function saveCustomerImportMappingAction(
  importId: string,
  formData: FormData,
) {
  if (!z.string().uuid().safeParse(importId).success) {
    redirect("/app/khach-hang/import?error=invalid-import");
  }
  const authorized = await requireCustomerImport();
  if (!authorized.authorized) {
    redirect(`/app/khach-hang/import/${importId}?error=forbidden`);
  }
  const { context, supabase } = authorized;
  const record = await getCustomerImport(context, importId);
  if (!record) redirect("/app/khach-hang/import?error=not-found");

  try {
    const mappings = mappingsFromFormData(formData);
    validateMappings(record.sourceColumns, mappings);
    const existingBySource = new Map(
      record.mappings.map((mapping) => [mapping.sourceColumn, mapping]),
    );
    for (const mapping of mappings) {
      const existing = existingBySource.get(mapping.sourceColumn);
      const query = existing
        ? supabase
            .from("import_mappings")
            .update({ target_field: mapping.targetField })
            .eq("organization_id", context.organizationId)
            .eq("id", existing.id)
        : supabase.from("import_mappings").insert({
            organization_id: context.organizationId,
            import_id: importId,
            source_column: mapping.sourceColumn,
            target_field: mapping.targetField,
            transformation: {},
          });
      const { error } = await query;
      if (error) throw new Error(error.message);
    }
    await supabase
      .from("imports")
      .update({ status: "mapped" })
      .eq("organization_id", context.organizationId)
      .eq("id", importId);
  } catch (error) {
    redirect(
      `/app/khach-hang/import/${importId}?error=mapping&detail=${encodeURIComponent(
        error instanceof Error ? error.message : "Ánh xạ không hợp lệ",
      )}`,
    );
  }
  revalidatePath(`/app/khach-hang/import/${importId}`);
  redirect(`/app/khach-hang/import/${importId}?mapped=1`);
}

export async function dryRunCustomerImportAction(importId: string) {
  if (!z.string().uuid().safeParse(importId).success) {
    redirect("/app/khach-hang/import?error=invalid-import");
  }
  const authorized = await requireCustomerImport();
  if (!authorized.authorized) {
    redirect(`/app/khach-hang/import/${importId}?error=forbidden`);
  }
  const { context, supabase } = authorized;
  await applyImportRateLimit(context.organizationId, context.userId);
  const record = await getCustomerImport(context, importId);
  if (!record) redirect("/app/khach-hang/import?error=not-found");

  try {
    const mappings = record.mappings.map((mapping) => ({
      sourceColumn: mapping.sourceColumn,
      targetField: mapping.targetField,
    }));
    const result = await dryRunCustomerImport({
      organizationId: context.organizationId,
      ownerMembershipId: context.membershipId,
      rows: record.rows.map((row) => ({
        id: row.id,
        rowNumber: row.rowNumber,
        rawData: row.rawData,
      })),
      mappings,
    });
    for (let index = 0; index < result.rows.length; index += 250) {
      const { error } = await supabase.from("import_rows").upsert(
        result.rows.slice(index, index + 250).map((row) => ({
          id: row.id,
          organization_id: context.organizationId,
          import_id: importId,
          row_number: row.rowNumber,
          raw_data: row.rawData,
          normalized_data: row.normalizedData,
          status: row.status,
          errors: row.errors,
          warnings: row.warnings,
          matched_entity_id: row.matchedEntityId,
        })),
        { onConflict: "id" },
      );
      if (error) throw new Error(error.message);
    }
    const { error } = await supabase
      .from("imports")
      .update({
        status: "dry_run_complete",
        total_rows: result.totalRows,
        valid_rows: result.validRows,
        invalid_rows: result.invalidRows,
        duplicate_rows: result.duplicateRows,
        dry_run_summary: result.summary,
      })
      .eq("organization_id", context.organizationId)
      .eq("id", importId);
    if (error) throw new Error(error.message);
  } catch (error) {
    redirect(
      `/app/khach-hang/import/${importId}?error=dry-run&detail=${encodeURIComponent(
        error instanceof Error ? error.message : "Dry-run thất bại",
      )}`,
    );
  }
  revalidatePath(`/app/khach-hang/import/${importId}`);
  redirect(`/app/khach-hang/import/${importId}?dryRun=1`);
}

export async function allowCustomerImportDuplicateAction(
  importId: string,
  rowId: string,
) {
  if (
    !z.string().uuid().safeParse(importId).success ||
    !z.string().uuid().safeParse(rowId).success
  ) {
    redirect("/app/khach-hang/import?error=invalid-import");
  }
  const authorized = await requireCustomerImport();
  if (!authorized.authorized) {
    redirect(`/app/khach-hang/import/${importId}?error=forbidden`);
  }
  const { context, supabase } = authorized;
  const { error } = await supabase
    .from("import_rows")
    .update({
      status: "valid",
      matched_entity_id: null,
      warnings: [
        {
          code: "duplicate_override",
          severity: "warning",
          message: "Người dùng xác nhận vẫn tạo bản ghi mới.",
        },
      ],
    })
    .eq("organization_id", context.organizationId)
    .eq("import_id", importId)
    .eq("id", rowId)
    .eq("status", "duplicate");
  if (error) {
    redirect(`/app/khach-hang/import/${importId}?error=duplicate-override`);
  }
  const { count } = await supabase
    .from("import_rows")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", context.organizationId)
    .eq("import_id", importId)
    .eq("status", "duplicate");
  const { count: validCount } = await supabase
    .from("import_rows")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", context.organizationId)
    .eq("import_id", importId)
    .eq("status", "valid");
  await supabase
    .from("imports")
    .update({
      duplicate_rows: count ?? 0,
      valid_rows: validCount ?? 0,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", importId);
  revalidatePath(`/app/khach-hang/import/${importId}`);
  redirect(`/app/khach-hang/import/${importId}?duplicateApproved=1`);
}

export async function commitCustomerImportAction(importId: string) {
  if (!z.string().uuid().safeParse(importId).success) {
    redirect("/app/khach-hang/import?error=invalid-import");
  }
  const authorized = await requireCustomerImport();
  if (!authorized.authorized) {
    redirect(`/app/khach-hang/import/${importId}?error=forbidden`);
  }
  const { context, supabase } = authorized;
  await applyImportRateLimit(context.organizationId, context.userId);
  const { data, error } = await supabase.rpc("commit_customer_import", {
    p_organization_id: context.organizationId,
    p_import_id: importId,
  });
  if (error) {
    redirect(`/app/khach-hang/import/${importId}?error=commit`);
  }
  const result = (Array.isArray(data) ? data[0] : data) as
    | { imported_rows?: number; failed_rows?: number }
    | null;
  let enrichmentFailed = false;
  const { data: importedRows, error: importedRowsError } = await supabase
    .from("import_rows")
    .select("imported_entity_id, normalized_data")
    .eq("organization_id", context.organizationId)
    .eq("import_id", importId)
    .eq("status", "imported");
  if (importedRowsError) {
    enrichmentFailed = true;
  } else {
    for (const row of importedRows ?? []) {
      const customerId = row.imported_entity_id as string | null;
      const normalized =
        row.normalized_data &&
        typeof row.normalized_data === "object" &&
        !Array.isArray(row.normalized_data)
          ? (row.normalized_data as Record<string, unknown>)
          : null;
      if (!customerId || !normalized) continue;

      const tagIds = Array.isArray(normalized.tag_ids)
        ? normalized.tag_ids.filter(
            (tagId): tagId is string => typeof tagId === "string",
          )
        : [];
      if (tagIds.length > 0) {
        const { error: tagError } = await supabase.from("customer_tags").upsert(
          tagIds.map((tagId) => ({
            organization_id: context.organizationId,
            customer_id: customerId,
            tag_id: tagId,
            created_by: context.userId,
          })),
          {
            onConflict: "organization_id,customer_id,tag_id",
            ignoreDuplicates: true,
          },
        );
        if (tagError) enrichmentFailed = true;
      }

      const shipping =
        normalized.shipping_address &&
        typeof normalized.shipping_address === "object" &&
        !Array.isArray(normalized.shipping_address)
          ? (normalized.shipping_address as Record<string, unknown>)
          : null;
      const shippingAddressId =
        typeof normalized.shipping_address_id === "string"
          ? normalized.shipping_address_id
          : null;
      if (
        shipping &&
        shippingAddressId &&
        typeof shipping.line1 === "string" &&
        shipping.line1
      ) {
        const { error: addressError } = await supabase
          .from("customer_addresses")
          .upsert(
            {
              id: shippingAddressId,
              organization_id: context.organizationId,
              customer_id: customerId,
              address_type: "shipping",
              label: "Địa chỉ giao hàng",
              line1: shipping.line1,
              line2:
                typeof shipping.line2 === "string" ? shipping.line2 : null,
              ward: typeof shipping.ward === "string" ? shipping.ward : null,
              district:
                typeof shipping.district === "string"
                  ? shipping.district
                  : null,
              province:
                typeof shipping.province === "string"
                  ? shipping.province
                  : null,
              postal_code:
                typeof shipping.postal_code === "string"
                  ? shipping.postal_code
                  : null,
              country_code:
                typeof shipping.country_code === "string"
                  ? shipping.country_code
                  : "VN",
              is_primary: true,
              created_by: context.userId,
              updated_by: context.userId,
            },
            { onConflict: "id" },
          );
        if (addressError) enrichmentFailed = true;
      }
    }
  }
  revalidatePath("/app/khach-hang");
  revalidatePath(`/app/khach-hang/import/${importId}`);
  redirect(
    `/app/khach-hang/import/${importId}?committed=${result?.imported_rows ?? 0}&failed=${result?.failed_rows ?? 0}${enrichmentFailed ? "&enrichment=1" : ""}`,
  );
}

export async function rollbackCustomerImportAction(
  importId: string,
  formData: FormData,
) {
  if (!z.string().uuid().safeParse(importId).success) {
    redirect("/app/khach-hang/import?error=invalid-import");
  }
  const reason = sanitizePlainText(text(formData, "reason"), 500);
  if (reason.length < 3) {
    redirect(`/app/khach-hang/import/${importId}?error=rollback-reason`);
  }
  const authorized = await requireCustomerImport();
  if (!authorized.authorized) {
    redirect(`/app/khach-hang/import/${importId}?error=forbidden`);
  }
  const { context, supabase } = authorized;
  const { data, error } = await supabase.rpc("rollback_customer_import", {
    p_organization_id: context.organizationId,
    p_import_id: importId,
    p_reason: reason,
  });
  if (error) {
    redirect(`/app/khach-hang/import/${importId}?error=rollback`);
  }
  const result = (Array.isArray(data) ? data[0] : data) as
    | { rolled_back_rows?: number; blocked?: boolean; detail?: string }
    | null;
  revalidatePath("/app/khach-hang");
  revalidatePath(`/app/khach-hang/import/${importId}`);
  redirect(
    `/app/khach-hang/import/${importId}?rolledBack=${result?.rolled_back_rows ?? 0}&blocked=${result?.blocked ? "1" : "0"}`,
  );
}
