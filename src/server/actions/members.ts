"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/src/lib/errors";
import { getPublicEnvironment } from "@/src/lib/env";
import { hasPermission } from "@/src/lib/permissions";
import { hashSensitiveKey } from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { invitationSchema } from "@/src/lib/validation/organization";
import { recordAuditEvent } from "@/src/lib/audit/record";
import { createEmailProvider } from "@/src/server/services/email/provider";

export type InviteMemberState = ActionResult<{
  delivered: boolean;
  invitationUrl?: string;
}>;

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function randomInvitationToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function inviteMemberAction(
  _previousState: InviteMemberState,
  formData: FormData,
): Promise<InviteMemberState> {
  const parsed = invitationSchema.safeParse({
    email: formValue(formData, "email"),
    roleKey: formValue(formData, "roleKey"),
    dataScope: formValue(formData, "dataScope"),
    teamId: formValue(formData, "teamId") || undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin lời mời.",
      fieldErrors: parsed.error.flatten().fieldErrors,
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
  if (!hasPermission(session.context.permissions, "members.manage")) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền mời thành viên.",
    };
  }

  const environment = getPublicEnvironment();
  const supabase = await createServerSupabaseClient();
  if (!environment || !supabase) {
    return {
      ok: false,
      code: "CONFIGURATION",
      error: "Supabase chưa được cấu hình.",
    };
  }

  const { data: role, error: roleError } = await supabase
    .from("roles")
    .select("id")
    .eq("organization_id", session.context.organizationId)
    .eq("key", parsed.data.roleKey)
    .is("deleted_at", null)
    .maybeSingle();

  if (roleError || !role) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vai trò được chọn không tồn tại trong workspace.",
    };
  }

  const token = randomInvitationToken();
  const tokenHash = await hashSensitiveKey(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const { data: invitation, error: invitationError } = await supabase
    .from("invitations")
    .insert({
      organization_id: session.context.organizationId,
      email: parsed.data.email,
      role_id: role.id,
      data_scope:
        parsed.data.dataScope === "organization" ? "all" : parsed.data.dataScope,
      team_id: parsed.data.teamId ?? null,
      token_hash: tokenHash,
      status: "pending",
      invited_by: session.context.userId,
      expires_at: expiresAt.toISOString(),
    })
    .select("id")
    .single();

  if (invitationError || !invitation) {
    return {
      ok: false,
      code: invitationError?.code === "23505" ? "CONFLICT" : "INTERNAL",
      error:
        invitationError?.code === "23505"
          ? "Email này đã có lời mời đang chờ."
          : "Chưa thể tạo lời mời.",
    };
  }

  const invitationPath = `/loi-moi/${token}`;
  const callbackUrl = `${environment.NEXT_PUBLIC_APP_URL}/auth/callback?next=${encodeURIComponent(invitationPath)}`;
  const provider = createEmailProvider(supabase);
  const delivery = await provider.sendWorkspaceInvitation({
    recipientEmail: parsed.data.email,
    callbackUrl,
    organizationName: session.context.organizationName,
    inviterName: session.context.displayName,
    expiresAt: expiresAt.toISOString(),
  });

  await recordAuditEvent({
    organizationId: session.context.organizationId,
    action: "invitation_sent",
    entityType: "invitation",
    entityId: invitation.id,
    metadata: {
      roleKey: parsed.data.roleKey,
      dataScope: parsed.data.dataScope,
      emailProvider: delivery.provider,
      delivered: delivery.delivered,
    },
  });

  revalidatePath("/app/quan-tri/thanh-vien");
  return {
    ok: true,
    data: {
      delivered: delivery.delivered,
      invitationUrl: delivery.delivered
        ? undefined
        : `${environment.NEXT_PUBLIC_APP_URL}${invitationPath}`,
    },
    message: delivery.delivered
      ? "Lời mời đã được gửi qua email."
      : "Lời mời đã tạo. Hãy sao chép liên kết vì email đang tắt.",
  };
}
