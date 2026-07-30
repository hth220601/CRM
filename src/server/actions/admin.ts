"use server";

import { revalidatePath } from "next/cache";
import { recordAuditEvent } from "@/src/lib/audit/record";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { validateUploadedFile } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  MAX_LOGO_BYTES,
  validateLogoFile,
} from "@/src/lib/validation/organization";
import {
  featureFlagSchema,
  membershipAccessSchema,
  organizationSettingsSchema,
  rolePermissionsSchema,
  teamMemberSchema,
  teamSchema,
} from "@/src/lib/validation/admin";

export type AdminActionState = ActionResult<Record<string, never>>;

function stringValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function validateBrandingAsset(
  value: FormDataEntryValue | null,
  field: "logo" | "favicon",
) {
  const metadataError = validateLogoFile(value);
  if (metadataError) {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "VALIDATION" as const,
        error: metadataError,
        fieldErrors: { [field]: [metadataError] },
      },
    };
  }
  if (!(value instanceof File) || value.size === 0) {
    return { ok: true as const, file: null };
  }
  const content = await validateUploadedFile(value, MAX_LOGO_BYTES);
  if (!content.ok) {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "VALIDATION" as const,
        error: content.error,
        fieldErrors: { [field]: [content.error] },
      },
    };
  }
  return { ok: true as const, file: value };
}

async function uploadBrandingAsset({
  supabase,
  organizationId,
  file,
  kind,
  previousPath,
}: {
  supabase: NonNullable<
    Awaited<ReturnType<typeof createServerSupabaseClient>>
  >;
  organizationId: string;
  file: File;
  kind: "logo" | "favicon";
  previousPath: string | null;
}) {
  const extension =
    file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
        ? "webp"
        : "jpg";
  const path = `${organizationId}/branding/${kind}-${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from("tenant-branding")
    .upload(path, await file.arrayBuffer(), {
      contentType: file.type,
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message);

  const { error: updateError } = await supabase.rpc(
    "set_organization_branding_asset",
    {
      p_organization_id: organizationId,
      p_asset_kind: kind,
      p_storage_path: path,
    },
  );
  if (updateError) {
    await supabase.storage.from("tenant-branding").remove([path]);
    throw new Error(updateError.message);
  }
  if (previousPath && previousPath !== path) {
    await supabase.storage.from("tenant-branding").remove([previousPath]);
  }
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
        error: "Bạn không có quyền thực hiện thao tác này.",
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

export async function updateOrganizationSettingsAction(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = organizationSettingsSchema.safeParse({
    workspaceName: stringValue(formData, "workspaceName"),
    legalName: stringValue(formData, "legalName"),
    industry: stringValue(formData, "industry"),
    primaryColor: stringValue(formData, "primaryColor"),
    addressLine1: stringValue(formData, "addressLine1"),
    addressLine2: stringValue(formData, "addressLine2"),
    province: stringValue(formData, "province"),
    country: stringValue(formData, "country"),
    taxId: stringValue(formData, "taxId"),
    email: stringValue(formData, "email"),
    phone: stringValue(formData, "phone"),
    customerCodePrefix: stringValue(formData, "customerCodePrefix"),
    quotationCodePrefix: stringValue(formData, "quotationCodePrefix"),
    orderCodePrefix: stringValue(formData, "orderCodePrefix"),
    locale: stringValue(formData, "locale"),
    currencyCode: stringValue(formData, "currencyCode"),
    timezone: stringValue(formData, "timezone"),
    defaultVatRate: stringValue(formData, "defaultVatRate"),
    requireTaxCodeForBusiness: formData.has("requireTaxCodeForBusiness"),
    requireTaxCodeForIndividual: formData.has("requireTaxCodeForIndividual"),
    pdfTemplateKey: stringValue(formData, "pdfTemplateKey"),
    emailSenderName: stringValue(formData, "emailSenderName"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra lại cấu hình doanh nghiệp.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await authorize("organization.manage");
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const logo = await validateBrandingAsset(formData.get("logo"), "logo");
  if (!logo.ok) return logo.result;
  const favicon = await validateBrandingAsset(
    formData.get("favicon"),
    "favicon",
  );
  if (!favicon.ok) return favicon.result;
  const value = parsed.data;
  const { error } = await supabase.rpc("update_organization_profile", {
    p_organization_id: context.organizationId,
    p_payload: {
      name: value.workspaceName,
      legal_name: value.legalName,
      industry: value.industry,
      workspace_name: value.workspaceName,
      primary_color: value.primaryColor,
      address: {
        line1: value.addressLine1,
        line2: value.addressLine2,
        province: value.province,
        country: value.country,
      },
      tax_id: value.taxId,
      email: value.email,
      phone: value.phone,
      customer_code_prefix: value.customerCodePrefix,
      quotation_code_prefix: value.quotationCodePrefix,
      order_code_prefix: value.orderCodePrefix,
      locale: value.locale,
      currency_code: value.currencyCode,
      timezone: value.timezone,
      default_vat_rate: value.defaultVatRate,
      pdf_template_key: value.pdfTemplateKey,
      email_sender_name: value.emailSenderName,
    },
  });
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể lưu cấu hình: ${error.message}`,
    };
  }
  const { error: taxPolicyError } = await supabase.rpc(
    "update_customer_tax_policy",
    {
      p_organization_id: context.organizationId,
      p_require_business: value.requireTaxCodeForBusiness,
      p_require_individual: value.requireTaxCodeForIndividual,
    },
  );
  if (taxPolicyError) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Thông tin chung đã lưu nhưng chưa thể cập nhật chính sách mã số thuế: ${taxPolicyError.message}`,
    };
  }

  if (logo.file || favicon.file) {
    const { data: currentBranding, error: brandingReadError } = await supabase
      .from("organization_settings")
      .select("logo_path, favicon_path")
      .eq("organization_id", context.organizationId)
      .single();
    if (brandingReadError || !currentBranding) {
      return {
        ok: false,
        code: "INTERNAL",
        error:
          "Thông tin đã lưu nhưng chưa thể đọc trạng thái ảnh thương hiệu.",
      };
    }
    try {
      if (logo.file) {
        await uploadBrandingAsset({
          supabase,
          organizationId: context.organizationId,
          file: logo.file,
          kind: "logo",
          previousPath:
            (currentBranding.logo_path as string | null) ?? null,
        });
      }
      if (favicon.file) {
        await uploadBrandingAsset({
          supabase,
          organizationId: context.organizationId,
          file: favicon.file,
          kind: "favicon",
          previousPath:
            (currentBranding.favicon_path as string | null) ?? null,
        });
      }
    } catch (brandingError) {
      return {
        ok: false,
        code: "INTERNAL",
        error: `Thông tin văn bản đã lưu nhưng ảnh thương hiệu chưa cập nhật: ${
          brandingError instanceof Error
            ? brandingError.message
            : "lỗi không xác định"
        }`,
      };
    }
  }

  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "organization_change",
    entityType: "organization",
    entityId: context.organizationId,
    metadata: {
      primaryColor: value.primaryColor,
      locale: value.locale,
      currencyCode: value.currencyCode,
      timezone: value.timezone,
    },
  });
  revalidatePath("/app", "layout");
  revalidatePath("/app/quan-tri");
  return {
    ok: true,
    data: {},
    message: "Đã cập nhật thông tin và nhận diện workspace.",
  };
}

export async function updateMembershipAccessAction(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = membershipAccessSchema.safeParse({
    membershipId: stringValue(formData, "membershipId"),
    roleId: stringValue(formData, "roleId"),
    dataScope: stringValue(formData, "dataScope"),
    status: stringValue(formData, "status"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Thiết lập thành viên không hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await authorize("members.manage");
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const { data: target, error: targetError } = await supabase
    .from("memberships")
    .select("id, user_id, role_id, data_scope, status")
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data.membershipId)
    .single();
  if (targetError || !target) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Không tìm thấy thành viên trong workspace.",
    };
  }
  if (target.user_id === context.userId && parsed.data.status !== "active") {
    return {
      ok: false,
      code: "CONFLICT",
      error: "Bạn không thể tự đình chỉ tài khoản đang sử dụng.",
    };
  }

  const { data: role, error: roleError } = await supabase
    .from("roles")
    .select("id, key")
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data.roleId)
    .is("deleted_at", null)
    .single();
  if (roleError || !role) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vai trò được chọn không tồn tại.",
    };
  }

  const { data: currentRole } = await supabase
    .from("roles")
    .select("key")
    .eq("organization_id", context.organizationId)
    .eq("id", target.role_id)
    .single();
  if (
    currentRole?.key === "owner" &&
    (role.key !== "owner" || parsed.data.status !== "active")
  ) {
    const { count } = await supabase
      .from("memberships")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", context.organizationId)
      .eq("role_id", target.role_id)
      .eq("status", "active");
    if ((count ?? 0) <= 1) {
      return {
        ok: false,
        code: "CONFLICT",
        error: "Workspace phải còn ít nhất một chủ sở hữu đang hoạt động.",
      };
    }
  }

  const { error } = await supabase.rpc("update_membership_access", {
    p_organization_id: context.organizationId,
    p_membership_id: parsed.data.membershipId,
    p_role_id: parsed.data.roleId,
    p_data_scope: parsed.data.dataScope,
    p_status: parsed.data.status,
  });
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể cập nhật thành viên: ${error.message}`,
    };
  }

  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "member_change",
    entityType: "membership",
    entityId: parsed.data.membershipId,
    changes: {
      old: {
        roleId: target.role_id,
        dataScope: target.data_scope,
        status: target.status,
      },
      next: {
        roleId: parsed.data.roleId,
        dataScope: parsed.data.dataScope,
        status: parsed.data.status,
      },
    },
    reason: "Cập nhật vai trò, phạm vi dữ liệu hoặc trạng thái thành viên.",
  });
  revalidatePath("/app/quan-tri/thanh-vien");
  return { ok: true, data: {}, message: "Đã cập nhật quyền thành viên." };
}

export async function createTeamAction(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = teamSchema.safeParse({
    code: stringValue(formData, "code"),
    name: stringValue(formData, "name"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Mã hoặc tên đội nhóm không hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await authorize("members.manage");
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const { data, error } = await supabase
    .from("teams")
    .insert({
      organization_id: context.organizationId,
      code: parsed.data.code,
      name: parsed.data.name,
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
          ? "Mã đội nhóm đã tồn tại."
          : "Chưa thể tạo đội nhóm.",
    };
  }
  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "member_change",
    entityType: "team",
    entityId: data.id as string,
    changes: { next: parsed.data },
    reason: "Tạo đội nhóm mới.",
  });
  revalidatePath("/app/quan-tri/thanh-vien");
  return { ok: true, data: {}, message: "Đã tạo đội nhóm." };
}

export async function addTeamMemberAction(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = teamMemberSchema.safeParse({
    teamId: stringValue(formData, "teamId"),
    membershipId: stringValue(formData, "membershipId"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Đội nhóm hoặc thành viên không hợp lệ.",
    };
  }
  const authorized = await authorize("members.manage");
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;

  const [{ data: team }, { data: membership }] = await Promise.all([
    supabase
      .from("teams")
      .select("id")
      .eq("organization_id", context.organizationId)
      .eq("id", parsed.data.teamId)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("memberships")
      .select("id")
      .eq("organization_id", context.organizationId)
      .eq("id", parsed.data.membershipId)
      .eq("status", "active")
      .maybeSingle(),
  ]);
  if (!team || !membership) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Đội nhóm hoặc thành viên không thuộc workspace hiện tại.",
    };
  }
  const { error } = await supabase.from("team_members").upsert(
    {
      organization_id: context.organizationId,
      team_id: parsed.data.teamId,
      membership_id: parsed.data.membershipId,
      created_by: context.userId,
    },
    { onConflict: "organization_id,team_id,membership_id" },
  );
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể thêm thành viên vào đội: ${error.message}`,
    };
  }
  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "member_change",
    entityType: "team",
    entityId: parsed.data.teamId,
    metadata: { membershipId: parsed.data.membershipId },
    reason: "Thêm thành viên vào đội nhóm.",
  });
  revalidatePath("/app/quan-tri/thanh-vien");
  return { ok: true, data: {}, message: "Đã thêm thành viên vào đội." };
}

export async function updateRolePermissionsAction(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = rolePermissionsSchema.safeParse({
    roleId: stringValue(formData, "roleId"),
    permissionKeys: formData
      .getAll("permissionKeys")
      .filter((value): value is string => typeof value === "string"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Danh sách quyền không hợp lệ.",
    };
  }
  const authorized = await authorize("members.manage");
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const { error } = await supabase.rpc("set_role_permissions", {
    p_organization_id: context.organizationId,
    p_role_id: parsed.data.roleId,
    p_permission_keys: parsed.data.permissionKeys,
  });
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể cập nhật vai trò: ${error.message}`,
    };
  }
  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "role_change",
    entityType: "role",
    entityId: parsed.data.roleId,
    metadata: { permissionKeys: parsed.data.permissionKeys },
    reason: "Cập nhật bộ quyền của vai trò.",
  });
  revalidatePath("/app/quan-tri/phan-quyen");
  return { ok: true, data: {}, message: "Đã cập nhật quyền của vai trò." };
}

export async function setFeatureFlagAction(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = featureFlagSchema.safeParse({
    key: stringValue(formData, "key"),
    enabled: stringValue(formData, "enabled"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Feature flag không hợp lệ.",
    };
  }
  const authorized = await authorize("billing.manage");
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const { error } = await supabase
    .from("feature_flags")
    .upsert({
      organization_id: context.organizationId,
      key: parsed.data.key,
      enabled: parsed.data.enabled,
      created_by: context.userId,
      updated_by: context.userId,
    }, {
      onConflict: "organization_id,key",
    });
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể cập nhật tính năng: ${error.message}`,
    };
  }
  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "billing_change",
    entityType: "feature_flag",
    metadata: parsed.data,
  });
  revalidatePath("/app/quan-tri/goi-dich-vu");
  revalidatePath("/app", "layout");
  return {
    ok: true,
    data: {},
    message: parsed.data.enabled
      ? "Đã bật tính năng."
      : "Đã tắt tính năng.",
  };
}
