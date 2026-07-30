"use server";

import { TZDate } from "@date-fns/tz";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { sanitizePlainText } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { recordCustomerQuickAction } from "@/src/server/services/customers";
import {
  resolveTenantSession,
  type ActiveTenantContext,
} from "@/src/lib/tenant/context";

export type ActivityActionState = ActionResult<{ activityId: string }>;
type ActivityActionFailure = Extract<ActivityActionState, { ok: false }>;
type AuthorizedActivityMutation = {
  context: ActiveTenantContext;
  supabase: NonNullable<
    Awaited<ReturnType<typeof createServerSupabaseClient>>
  >;
};
type ActivityAuthorization =
  | AuthorizedActivityMutation
  | { error: ActivityActionFailure };

const optionalUuid = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Mã bản ghi không hợp lệ.").optional(),
);

const optionalDateTime = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
      "Ngày giờ không hợp lệ.",
    )
    .optional(),
);

const activitySchema = z.object({
  activityTypeId: z.string().uuid("Loại hoạt động không hợp lệ."),
  title: z.string().trim().min(2, "Tiêu đề là bắt buộc.").max(240),
  content: z.string().trim().max(10_000).optional(),
  status: z.enum(["open", "in_progress"]).default("open"),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  startsAt: optionalDateTime,
  dueAt: optionalDateTime,
  teamId: optionalUuid,
  customerId: optionalUuid,
  contactId: optionalUuid,
  opportunityId: optionalUuid,
});

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseForm(formData: FormData) {
  return activitySchema.safeParse({
    activityTypeId: text(formData, "activityTypeId"),
    title: text(formData, "title"),
    content: text(formData, "content"),
    status: text(formData, "status") || "open",
    priority: text(formData, "priority") || "normal",
    startsAt: text(formData, "startsAt"),
    dueAt: text(formData, "dueAt"),
    teamId: text(formData, "teamId"),
    customerId: text(formData, "customerId"),
    contactId: text(formData, "contactId"),
    opportunityId: text(formData, "opportunityId"),
  });
}

function localDateTimeToIso(value: string | undefined, timeZone: string) {
  if (!value) return null;
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return TZDate.tz(
    timeZone,
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
  ).toISOString();
}

async function requireActivityMutation(): Promise<ActivityAuthorization> {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return {
      error: {
        ok: false as const,
        code: "AUTH_REQUIRED" as const,
        error: "Phiên đăng nhập hoặc workspace không còn hợp lệ.",
      },
    };
  }
  if (!hasPermission(session.context.permissions, "activities.write")) {
    return {
      error: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Bạn không có quyền quản lý hoạt động.",
      },
    };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      error: {
        ok: false as const,
        code: "CONFIGURATION" as const,
        error: "Supabase chưa được cấu hình.",
      },
    };
  }
  return { context: session.context, supabase };
}

function safeReturnPath(value: string) {
  return (value === "/app" || value.startsWith("/app/")) &&
    !value.startsWith("//")
    ? value
    : "/app/hoat-dong";
}

function mutationFailure(
  fallback: string,
  code?: string,
): ActivityActionState {
  return {
    ok: false,
    code:
      code === "23505"
        ? "CONFLICT"
        : code === "42501"
          ? "FORBIDDEN"
          : "INTERNAL",
    error:
      code === "42501"
        ? "Hoạt động nằm ngoài phạm vi được phép cập nhật."
        : fallback,
  };
}

async function validateTypeAndTeam(
  authorized: AuthorizedActivityMutation,
  typeId: string,
  teamId: string | undefined,
) {
  const { context, supabase } = authorized;
  if (teamId && !context.teamIds.includes(teamId)) {
    return "Đội được chọn không thuộc phạm vi thành viên của bạn.";
  }
  const { data, error } = await supabase
    .from("activity_types")
    .select("id")
    .eq("organization_id", context.organizationId)
    .eq("id", typeId)
    .eq("is_active", true)
    .maybeSingle();
  if (error || !data) return "Loại hoạt động không tồn tại hoặc đã ngừng dùng.";
  return null;
}

function activityPayload(
  data: z.infer<typeof activitySchema>,
  context: ActiveTenantContext,
) {
  const startsAt = localDateTimeToIso(data.startsAt, context.timezone);
  const dueAt = localDateTimeToIso(data.dueAt, context.timezone);
  return {
    activity_type_id: data.activityTypeId,
    owner_membership_id: context.membershipId,
    team_id: data.teamId ?? null,
    customer_id: data.customerId ?? null,
    contact_id: data.contactId ?? null,
    opportunity_id: data.opportunityId ?? null,
    title: sanitizePlainText(data.title, 240),
    content_plain: data.content
      ? sanitizePlainText(data.content, 10_000)
      : null,
    status: data.status,
    priority: data.priority,
    starts_at: startsAt,
    due_at: dueAt,
  };
}

export async function createActivityAction(
  _previousState: ActivityActionState,
  formData: FormData,
): Promise<ActivityActionState> {
  const parsed = parseForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin hoạt động.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireActivityMutation();
  if ("error" in authorized) return authorized.error;
  const validationError = await validateTypeAndTeam(
    authorized,
    parsed.data.activityTypeId,
    parsed.data.teamId,
  );
  if (validationError) {
    return { ok: false, code: "VALIDATION", error: validationError };
  }

  const payload = activityPayload(parsed.data, authorized.context);
  if (
    payload.starts_at &&
    payload.due_at &&
    payload.due_at < payload.starts_at
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Hạn hoàn thành phải sau thời gian bắt đầu.",
    };
  }

  const { data, error } = await authorized.supabase
    .from("activities")
    .insert({
      organization_id: authorized.context.organizationId,
      ...payload,
      created_by: authorized.context.userId,
      updated_by: authorized.context.userId,
    })
    .select("id")
    .single();

  if (error || !data) {
    return mutationFailure("Chưa thể tạo hoạt động.", error?.code);
  }

  if (parsed.data.customerId) {
    await recordCustomerQuickAction({
      customerId: parsed.data.customerId,
      entityId: String(data.id),
      entityType: "activity",
      organizationId: authorized.context.organizationId,
      source: formData.get("customerContextSource"),
      supabase: authorized.supabase,
    });
    revalidatePath(`/app/khach-hang/${parsed.data.customerId}`);
  }
  revalidatePath("/app/hoat-dong");
  revalidatePath("/app/ban-lam-viec");
  revalidatePath("/app/lich");
  redirect(`/app/hoat-dong/${data.id}?created=1`);
}

export async function updateActivityAction(
  activityId: string,
  _previousState: ActivityActionState,
  formData: FormData,
): Promise<ActivityActionState> {
  if (!z.string().uuid().safeParse(activityId).success) {
    return { ok: false, code: "VALIDATION", error: "Hoạt động không hợp lệ." };
  }
  const parsed = parseForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin hoạt động.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireActivityMutation();
  if ("error" in authorized) return authorized.error;
  const validationError = await validateTypeAndTeam(
    authorized,
    parsed.data.activityTypeId,
    parsed.data.teamId,
  );
  if (validationError) {
    return { ok: false, code: "VALIDATION", error: validationError };
  }

  const payload = activityPayload(parsed.data, authorized.context);
  if (
    payload.starts_at &&
    payload.due_at &&
    payload.due_at < payload.starts_at
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Hạn hoàn thành phải sau thời gian bắt đầu.",
    };
  }

  const { data, error } = await authorized.supabase
    .from("activities")
    .update({
      ...payload,
      updated_by: authorized.context.userId,
    })
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", activityId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    return mutationFailure(
      data ? "Chưa thể cập nhật hoạt động." : "Không tìm thấy hoạt động.",
      error?.code,
    );
  }

  revalidatePath("/app/hoat-dong");
  revalidatePath(`/app/hoat-dong/${activityId}`);
  revalidatePath("/app/ban-lam-viec");
  revalidatePath("/app/lich");
  redirect(`/app/hoat-dong/${activityId}?updated=1`);
}

export async function completeActivityAction(formData: FormData) {
  const activityId = text(formData, "activityId");
  const returnTo = safeReturnPath(text(formData, "returnTo"));
  if (!z.string().uuid().safeParse(activityId).success) {
    throw new Error("Hoạt động không hợp lệ.");
  }
  const authorized = await requireActivityMutation();
  if ("error" in authorized) throw new Error(authorized.error.error);

  const { data, error } = await authorized.supabase
    .from("activities")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
      updated_by: authorized.context.userId,
    })
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", activityId)
    .in("status", ["open", "in_progress"])
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) throw new Error("Không thể hoàn thành hoạt động.");

  revalidatePath("/app/hoat-dong");
  revalidatePath("/app/ban-lam-viec");
  revalidatePath("/app/lich");
  redirect(`${returnTo}?action=completed`);
}

export async function rescheduleActivityAction(formData: FormData) {
  const activityId = text(formData, "activityId");
  const returnTo = safeReturnPath(text(formData, "returnTo"));
  const dueAtValue = text(formData, "dueAt");
  if (
    !z.string().uuid().safeParse(activityId).success ||
    !optionalDateTime.safeParse(dueAtValue).success ||
    !dueAtValue
  ) {
    throw new Error("Thông tin dời lịch không hợp lệ.");
  }
  const authorized = await requireActivityMutation();
  if ("error" in authorized) throw new Error(authorized.error.error);
  const dueAt = localDateTimeToIso(dueAtValue, authorized.context.timezone);
  if (!dueAt) throw new Error("Thời gian mới không hợp lệ.");

  const { data, error } = await authorized.supabase
    .from("activities")
    .update({
      due_at: dueAt,
      status: "open",
      completed_at: null,
      updated_by: authorized.context.userId,
    })
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", activityId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) throw new Error("Không thể dời lịch hoạt động.");

  revalidatePath("/app/hoat-dong");
  revalidatePath("/app/ban-lam-viec");
  revalidatePath("/app/lich");
  redirect(`${returnTo}?action=rescheduled`);
}

export async function cancelActivityAction(formData: FormData) {
  const activityId = text(formData, "activityId");
  const returnTo = safeReturnPath(text(formData, "returnTo"));
  if (!z.string().uuid().safeParse(activityId).success) {
    throw new Error("Hoạt động không hợp lệ.");
  }
  const authorized = await requireActivityMutation();
  if ("error" in authorized) throw new Error(authorized.error.error);

  const { data, error } = await authorized.supabase
    .from("activities")
    .update({
      status: "cancelled",
      completed_at: null,
      updated_by: authorized.context.userId,
    })
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", activityId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) throw new Error("Không thể hủy hoạt động.");

  revalidatePath("/app/hoat-dong");
  revalidatePath("/app/ban-lam-viec");
  revalidatePath("/app/lich");
  redirect(`${returnTo}?action=cancelled`);
}
