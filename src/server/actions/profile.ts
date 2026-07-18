"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { sanitizePlainText } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { NOTIFICATION_EVENTS } from "@/src/server/queries/profile";

export type ProfileActionState = ActionResult<Record<string, never>>;

const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  timezone: z.string().trim().min(3).max(64),
});

function value(formData: FormData, key: string) {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw : "";
}

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("vi-VN", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export async function updatePersonalSettingsAction(
  _previous: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const parsed = profileSchema.safeParse({
    displayName: value(formData, "displayName"),
    timezone: value(formData, "timezone"),
  });
  if (!parsed.success || !isTimeZone(parsed.data?.timezone ?? "")) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Tên hiển thị hoặc múi giờ không hợp lệ.",
      fieldErrors: parsed.success
        ? { timezone: ["Múi giờ không được hệ thống hỗ trợ."] }
        : parsed.error.flatten().fieldErrors,
    };
  }
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return {
      ok: false,
      code: "AUTH_REQUIRED",
      error: "Phiên làm việc không hợp lệ.",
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

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      display_name: sanitizePlainText(parsed.data.displayName, 120),
      timezone: parsed.data.timezone,
    })
    .eq("id", session.context.userId);
  if (profileError) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể cập nhật hồ sơ: ${profileError.message}`,
    };
  }

  const preferenceRows = NOTIFICATION_EVENTS.map((event) => ({
    organization_id: session.context.organizationId,
    user_id: session.context.userId,
    event_key: event.key,
    in_app_enabled: formData.get(`in_app_${event.key}`) === "on",
    email_enabled: formData.get(`email_${event.key}`) === "on",
  }));
  const { error: preferenceError } = await supabase
    .from("notification_preferences")
    .upsert(preferenceRows, {
      onConflict: "organization_id,user_id,event_key",
    });
  if (preferenceError) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Hồ sơ đã lưu nhưng tùy chọn thông báo chưa cập nhật: ${preferenceError.message}`,
    };
  }
  revalidatePath("/app", "layout");
  revalidatePath("/app/cai-dat-ca-nhan");
  return {
    ok: true,
    data: {},
    message: "Đã cập nhật hồ sơ và tùy chọn thông báo.",
  };
}
