"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { sanitizePlainText } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { recordCustomerQuickAction } from "@/src/server/services/customers";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { contactSchema } from "@/src/lib/validation/crm";
import {
  getContactDuplicateSuggestions,
  type ContactDuplicateSuggestion,
} from "@/src/server/queries/contacts";

export type ContactActionState = ActionResult<{ contactId: string }>;
export type ContactDuplicateActionState = ActionResult<{
  suggestions: ContactDuplicateSuggestion[];
}>;

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function checked(formData: FormData, key: string) {
  const value = formData.get(key);
  return value === "on" || value === "true" || value === "1";
}

function parseContactForm(formData: FormData) {
  return contactSchema.safeParse({
    customerId: text(formData, "customerId"),
    fullName: text(formData, "fullName"),
    jobTitle: text(formData, "jobTitle"),
    department: text(formData, "department"),
    phone: text(formData, "phone"),
    secondaryPhone: text(formData, "secondaryPhone"),
    email: text(formData, "email"),
    zalo: text(formData, "zalo"),
    birthday: text(formData, "birthday"),
    isDecisionMaker: checked(formData, "isDecisionMaker"),
    isInfluencer: checked(formData, "isInfluencer"),
    isPrimary: checked(formData, "isPrimary"),
    consentStatus: text(formData, "consentStatus") || "unknown",
    status: text(formData, "status") || "active",
    notes: text(formData, "notes"),
  });
}

async function requireContactMutation(permission = "contacts.write") {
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
  return { authorized: true as const, context: session.context, supabase };
}

function contactMutationError(code?: string): ContactActionState {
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
        ? "Khách hàng này đã có liên hệ chính hoặc dữ liệu liên hệ bị trùng."
        : "Chưa thể lưu liên hệ. Vui lòng thử lại.",
  };
}

export async function checkContactDuplicatesAction(
  _previousState: ContactDuplicateActionState,
  formData: FormData,
): Promise<ContactDuplicateActionState> {
  const fullName = sanitizePlainText(text(formData, "fullName"), 160);
  if (fullName.length < 2) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Nhập họ tên trước khi kiểm tra trùng.",
    };
  }
  const authorized = await requireContactMutation("contacts.read");
  if (!authorized.authorized) return authorized.error;
  const suggestions = await getContactDuplicateSuggestions(authorized.context, {
    contactId: text(formData, "contactId") || undefined,
    fullName,
    email: text(formData, "email") || null,
    phone: text(formData, "phone") || null,
  });
  return {
    ok: true,
    data: { suggestions },
    message:
      suggestions.length === 0
        ? "Không tìm thấy liên hệ có khả năng trùng."
        : `Tìm thấy ${suggestions.length} liên hệ cần đối chiếu.`,
  };
}

export async function createContactAction(
  _previousState: ContactActionState,
  formData: FormData,
): Promise<ContactActionState> {
  const parsed = parseContactForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra lại thông tin liên hệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireContactMutation();
  if (!authorized.authorized) return authorized.error;
  const { context, supabase } = authorized;

  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .select("owner_membership_id, team_id")
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data.customerId)
    .is("deleted_at", null)
    .maybeSingle();
  if (customerError || !customer) {
    return {
      ok: false,
      code: customerError ? "INTERNAL" : "NOT_FOUND",
      error: customerError
        ? "Không thể xác minh khách hàng."
        : "Khách hàng không tồn tại hoặc bạn không có quyền truy cập.",
    };
  }

  const { data, error } = await supabase
    .from("contacts")
    .insert({
      organization_id: context.organizationId,
      customer_id: parsed.data.customerId,
      owner_membership_id:
        customer.owner_membership_id ?? context.membershipId,
      team_id: customer.team_id,
      full_name: sanitizePlainText(parsed.data.fullName, 160),
      job_title: parsed.data.jobTitle
        ? sanitizePlainText(parsed.data.jobTitle, 120)
        : null,
      department_name: parsed.data.department
        ? sanitizePlainText(parsed.data.department, 120)
        : null,
      phone: parsed.data.phone
        ? sanitizePlainText(parsed.data.phone, 32)
        : null,
      email: parsed.data.email ?? null,
      communication_channels: {
        ...(parsed.data.secondaryPhone
          ? {
              secondary_phone: sanitizePlainText(
                parsed.data.secondaryPhone,
                32,
              ),
            }
          : {}),
        ...(parsed.data.zalo
          ? { zalo: sanitizePlainText(parsed.data.zalo, 80) }
          : {}),
      },
      birth_date: parsed.data.birthday ?? null,
      is_decision_maker: parsed.data.isDecisionMaker,
      is_influencer: parsed.data.isInfluencer,
      is_primary: parsed.data.isPrimary,
      consent_status: parsed.data.consentStatus,
      consent_updated_at:
        parsed.data.consentStatus === "unknown"
          ? null
          : new Date().toISOString(),
      status: parsed.data.status,
      notes_plain: parsed.data.notes
        ? sanitizePlainText(parsed.data.notes, 5_000)
        : null,
      created_by: context.userId,
      updated_by: context.userId,
    })
    .select("id")
    .single();
  if (error || !data) return contactMutationError(error?.code);

  await recordCustomerQuickAction({
    customerId: parsed.data.customerId,
    entityId: String(data.id),
    entityType: "contact",
    organizationId: context.organizationId,
    source: formData.get("customerContextSource"),
    supabase,
  });
  revalidatePath("/app/lien-he");
  revalidatePath(`/app/khach-hang/${parsed.data.customerId}`);
  redirect(`/app/lien-he/${data.id}?created=1`);
}

export async function updateContactAction(
  contactId: string,
  _previousState: ContactActionState,
  formData: FormData,
): Promise<ContactActionState> {
  if (!z.string().uuid().safeParse(contactId).success) {
    return { ok: false, code: "VALIDATION", error: "Liên hệ không hợp lệ." };
  }
  const parsed = parseContactForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra lại thông tin liên hệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireContactMutation();
  if (!authorized.authorized) return authorized.error;
  const { context, supabase } = authorized;

  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .select("owner_membership_id, team_id")
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data.customerId)
    .is("deleted_at", null)
    .maybeSingle();
  if (customerError || !customer) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Khách hàng không tồn tại hoặc bạn không có quyền truy cập.",
    };
  }

  const { error } = await supabase
    .from("contacts")
    .update({
      customer_id: parsed.data.customerId,
      owner_membership_id:
        customer.owner_membership_id ?? context.membershipId,
      team_id: customer.team_id,
      full_name: sanitizePlainText(parsed.data.fullName, 160),
      job_title: parsed.data.jobTitle
        ? sanitizePlainText(parsed.data.jobTitle, 120)
        : null,
      department_name: parsed.data.department
        ? sanitizePlainText(parsed.data.department, 120)
        : null,
      phone: parsed.data.phone
        ? sanitizePlainText(parsed.data.phone, 32)
        : null,
      email: parsed.data.email ?? null,
      communication_channels: {
        ...(parsed.data.secondaryPhone
          ? {
              secondary_phone: sanitizePlainText(
                parsed.data.secondaryPhone,
                32,
              ),
            }
          : {}),
        ...(parsed.data.zalo
          ? { zalo: sanitizePlainText(parsed.data.zalo, 80) }
          : {}),
      },
      birth_date: parsed.data.birthday ?? null,
      is_decision_maker: parsed.data.isDecisionMaker,
      is_influencer: parsed.data.isInfluencer,
      is_primary: parsed.data.isPrimary,
      consent_status: parsed.data.consentStatus,
      consent_updated_at:
        parsed.data.consentStatus === "unknown"
          ? null
          : new Date().toISOString(),
      status: parsed.data.status,
      notes_plain: parsed.data.notes
        ? sanitizePlainText(parsed.data.notes, 5_000)
        : null,
      updated_by: context.userId,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", contactId)
    .is("deleted_at", null);
  if (error) return contactMutationError(error.code);

  revalidatePath("/app/lien-he");
  revalidatePath(`/app/lien-he/${contactId}`);
  revalidatePath(`/app/khach-hang/${parsed.data.customerId}`);
  redirect(`/app/lien-he/${contactId}?updated=1`);
}

export async function updateContactTagsAction(
  contactId: string,
  formData: FormData,
) {
  const parsed = z
    .object({
      contactId: z.string().uuid(),
      tagIds: z.array(z.string().uuid()).max(50),
    })
    .safeParse({
      contactId,
      tagIds: formData
        .getAll("tagIds")
        .filter((value): value is string => typeof value === "string"),
    });
  if (!parsed.success) {
    redirect(`/app/lien-he/${contactId}?error=invalid-tags`);
  }

  const authorized = await requireContactMutation();
  if (!authorized.authorized) {
    redirect(`/app/lien-he/${contactId}?error=forbidden`);
  }
  const { context, supabase } = authorized;
  const { error } = await supabase.rpc("set_contact_tags", {
    p_organization_id: context.organizationId,
    p_contact_id: parsed.data.contactId,
    p_tag_ids: [...new Set(parsed.data.tagIds)],
  });
  if (error) {
    redirect(`/app/lien-he/${contactId}?error=update-tags`);
  }

  revalidatePath("/app/lien-he");
  revalidatePath(`/app/lien-he/${contactId}`);
  redirect(`/app/lien-he/${contactId}?tags=updated`);
}

export async function softDeleteContactAction(contactId: string) {
  if (!z.string().uuid().safeParse(contactId).success) {
    redirect("/app/lien-he?error=invalid-contact");
  }
  const authorized = await requireContactMutation("contacts.delete");
  if (!authorized.authorized) {
    redirect(`/app/lien-he/${contactId}?error=forbidden`);
  }
  const { context, supabase } = authorized;
  const { error } = await supabase
    .from("contacts")
    .update({
      deleted_at: new Date().toISOString(),
      updated_by: context.userId,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", contactId)
    .is("deleted_at", null);
  if (error) redirect(`/app/lien-he/${contactId}?error=delete`);
  revalidatePath("/app/lien-he");
  redirect("/app/lien-he?deleted=1");
}

export async function restoreContactAction(contactId: string) {
  if (!z.string().uuid().safeParse(contactId).success) {
    redirect("/app/lien-he?deleted=true&error=invalid-contact");
  }
  const authorized = await requireContactMutation("contacts.delete");
  if (!authorized.authorized) {
    redirect("/app/lien-he?deleted=true&error=forbidden");
  }
  const { context, supabase } = authorized;
  const { error } = await supabase
    .from("contacts")
    .update({ deleted_at: null, updated_by: context.userId })
    .eq("organization_id", context.organizationId)
    .eq("id", contactId)
    .not("deleted_at", "is", null);
  if (error) redirect("/app/lien-he?deleted=true&error=restore");
  revalidatePath("/app/lien-he");
  redirect(`/app/lien-he/${contactId}?restored=1`);
}
