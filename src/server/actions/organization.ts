"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/src/lib/errors";
import { validateUploadedFile } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import {
  MAX_LOGO_BYTES,
  organizationSchema,
  validateLogoFile,
} from "@/src/lib/validation/organization";

export type OrganizationActionState = ActionResult<{
  organizationId: string;
  organizationSlug: string;
}>;

function value(formData: FormData, key: string) {
  const item = formData.get(key);
  return typeof item === "string" ? item : "";
}

export async function createOrganizationAction(
  _previousState: OrganizationActionState,
  formData: FormData,
): Promise<OrganizationActionState> {
  const parsed = organizationSchema.safeParse({
    name: value(formData, "name"),
    slug: value(formData, "slug"),
    industry: value(formData, "industry"),
    taxCode: value(formData, "taxCode") || undefined,
    phone: value(formData, "phone") || undefined,
    email: value(formData, "email") || undefined,
    currency: value(formData, "currency") || "VND",
    timezone: value(formData, "timezone") || "Asia/Ho_Chi_Minh",
    defaultTaxRate: value(formData, "defaultTaxRate") || "10",
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra lại thông tin doanh nghiệp.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const logo = formData.get("logo");
  const logoError = validateLogoFile(logo);
  if (logoError) {
    return {
      ok: false,
      code: "VALIDATION",
      error: logoError,
      fieldErrors: { logo: [logoError] },
    };
  }
  if (logo instanceof File && logo.size > 0) {
    const contentValidation = await validateUploadedFile(logo, MAX_LOGO_BYTES);
    if (!contentValidation.ok) {
      return {
        ok: false,
        code: "VALIDATION",
        error: contentValidation.error,
        fieldErrors: { logo: [contentValidation.error] },
      };
    }
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      code: "CONFIGURATION",
      error: "Supabase chưa được cấu hình.",
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      ok: false,
      code: "AUTH_REQUIRED",
      error: "Phiên đăng nhập đã hết hạn.",
    };
  }

  const { data, error } = await supabase.rpc("create_organization_with_owner", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_industry: parsed.data.industry,
    p_currency: parsed.data.currency,
    p_timezone: parsed.data.timezone,
    p_default_tax_rate: parsed.data.defaultTaxRate.toString(),
  });

  if (error || !data) {
    return {
      ok: false,
      code: error?.code === "23505" ? "CONFLICT" : "INTERNAL",
      error:
        error?.code === "23505"
          ? "Đường dẫn workspace đã được sử dụng."
          : "Chưa thể tạo workspace. Vui lòng thử lại.",
    };
  }

  const result = (Array.isArray(data) ? data[0] : data) as {
    organization_id?: string;
    organization_slug?: string;
  };

  if (!result.organization_id || !result.organization_slug) {
    return {
      ok: false,
      code: "INTERNAL",
      error: "Database không trả về workspace vừa tạo.",
    };
  }

  let setupWarning = false;
  const { error: profileError } = await supabase.rpc(
    "update_organization_profile",
    {
      p_organization_id: result.organization_id,
      p_payload: {
        tax_id: parsed.data.taxCode || null,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
      },
    },
  );
  if (profileError) setupWarning = true;

  if (logo instanceof File && logo.size > 0) {
    const extension = logo.type === "image/png" ? "png" : logo.type === "image/webp" ? "webp" : "jpg";
    const logoPath = `${result.organization_id}/branding/logo-${crypto.randomUUID()}.${extension}`;
    const bytes = await logo.arrayBuffer();
    const { error: uploadError } = await supabase.storage
      .from("tenant-branding")
      .upload(logoPath, bytes, {
        contentType: logo.type,
        upsert: false,
      });

    if (!uploadError) {
      const { error: brandingError } = await supabase.rpc(
        "set_organization_branding_asset",
        {
          p_organization_id: result.organization_id,
          p_asset_kind: "logo",
          p_storage_path: logoPath,
        },
      );
      if (brandingError) setupWarning = true;
    } else {
      setupWarning = true;
    }
  }

  const cookieStore = await cookies();
  cookieStore.set("biocrm_active_organization", result.organization_id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  revalidatePath("/app", "layout");
  redirect(
    setupWarning
      ? "/app/quan-tri/cau-hinh?warning=onboarding-details"
      : "/app",
  );
}

export async function switchOrganizationAction(formData: FormData) {
  const organizationId = value(formData, "organizationId");
  if (!/^[0-9a-f-]{36}$/i.test(organizationId)) return;

  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/dang-nhap");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/dang-nhap");

  const { data: membership } = await supabase
    .from("memberships")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (!membership) redirect("/app?error=workspace-access");

  const cookieStore = await cookies();
  cookieStore.set("biocrm_active_organization", organizationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/app", "layout");
  redirect("/app");
}
