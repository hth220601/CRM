"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { resolvePlatformAdministrator } from "@/src/server/queries/platform";

export type PlatformActionState = ActionResult<Record<string, never>>;

const tenantStatusSchema = z.object({
  organizationId: z.string().uuid(),
  status: z.enum(["active", "suspended", "closed"]),
  reason: z.string().trim().max(500).optional(),
});

function value(formData: FormData, key: string) {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw : "";
}

export async function setPlatformTenantStatusAction(
  _previous: PlatformActionState,
  formData: FormData,
): Promise<PlatformActionState> {
  const parsed = tenantStatusSchema.safeParse({
    organizationId: value(formData, "organizationId"),
    status: value(formData, "status"),
    reason: value(formData, "reason") || undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Trạng thái hoặc lý do không hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  if (
    parsed.data.status === "suspended" &&
    (!parsed.data.reason || parsed.data.reason.length < 10)
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Cần lý do ít nhất 10 ký tự khi khóa tenant.",
      fieldErrors: {
        reason: ["Nhập lý do rõ ràng để phục vụ kiểm toán."],
      },
    };
  }

  const admin = await resolvePlatformAdministrator();
  if (admin.status !== "ready") {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Tài khoản không có quyền Platform Super Admin.",
    };
  }
  const { error } = await admin.supabase.rpc("set_platform_tenant_status", {
    p_organization_id: parsed.data.organizationId,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason ?? null,
  });
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể cập nhật tenant: ${error.message}`,
    };
  }
  revalidatePath("/platform");
  return {
    ok: true,
    data: {},
    message: "Đã cập nhật trạng thái tenant và ghi audit.",
  };
}
