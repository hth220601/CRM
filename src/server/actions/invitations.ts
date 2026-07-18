"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/src/lib/errors";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export type InvitationActionState = ActionResult<{
  organizationId?: string;
  organizationSlug?: string;
}>;

export async function acceptInvitationAction(
  _previousState: InvitationActionState,
  formData: FormData,
): Promise<InvitationActionState> {
  const token = formData.get("token");
  if (
    typeof token !== "string" ||
    token.length < 32 ||
    token.length > 256
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Liên kết lời mời không hợp lệ.",
    };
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
    redirect(`/dang-nhap?redirectTo=/loi-moi/${encodeURIComponent(token)}`);
  }

  const { data, error } = await supabase.rpc("accept_invitation", {
    p_token: token,
  });

  if (error || !data) {
    return {
      ok: false,
      code: error?.code === "P0002" ? "NOT_FOUND" : "FORBIDDEN",
      error:
        error?.code === "P0002"
          ? "Lời mời không tồn tại hoặc đã hết hạn."
          : "Email đăng nhập không khớp với lời mời này.",
    };
  }

  const result = (Array.isArray(data) ? data[0] : data) as {
    organization_id?: string;
    organization_slug?: string;
  };
  if (!result.organization_id) {
    return {
      ok: false,
      code: "INTERNAL",
      error: "Không thể xác định workspace của lời mời.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.set("biocrm_active_organization", result.organization_id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  redirect("/app");
}
