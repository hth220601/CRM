"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { quotationApprovalRuleSchema } from "@/src/lib/validation/approval-rules";

export type ApprovalRuleActionState = ActionResult<{ ruleId: string }>;

function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseSteps(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function authorizeApprovalConfiguration() {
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
  if (!hasPermission(session.context.permissions, "settings.manage")) {
    return {
      ok: false as const,
      result: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Bạn không có quyền cấu hình quy trình duyệt báo giá.",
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

export async function saveQuotationApprovalRuleAction(
  _previous: ApprovalRuleActionState,
  formData: FormData,
): Promise<ApprovalRuleActionState> {
  const parsed = quotationApprovalRuleSchema.safeParse({
    ruleId: formText(formData, "ruleId"),
    name: formText(formData, "name"),
    minimumDiscountPercentage: formText(
      formData,
      "minimumDiscountPercentage",
    ),
    maximumMarginPercentage: formText(
      formData,
      "maximumMarginPercentage",
    ),
    minimumTotal: formText(formData, "minimumTotal"),
    currencyCode: formText(formData, "currencyCode"),
    priority: formText(formData, "priority"),
    isActive: formData.get("isActive") === "on",
    steps: parseSteps(formText(formData, "stepsJson")),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Quy tắc hoặc các bước duyệt chưa hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await authorizeApprovalConfiguration();
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const value = parsed.data;
  const { data, error } = await supabase.rpc(
    "upsert_quotation_approval_rule",
    {
      p_organization_id: context.organizationId,
      p_rule_id: value.ruleId,
      p_payload: {
        name: value.name,
        minimum_discount_percentage: value.minimumDiscountPercentage,
        maximum_margin_percentage: value.maximumMarginPercentage,
        minimum_total: value.minimumTotal,
        currency_code: value.currencyCode,
        priority: value.priority,
        is_active: value.isActive,
        steps: value.steps.map((step) => ({
          approver_type: step.approverType,
          approver_id: step.approverId,
          required_approvals: step.requiredApprovals,
        })),
      },
    },
  );
  if (error || typeof data !== "string") {
    const conflict = error?.message.includes("requests are pending");
    return {
      ok: false,
      code: conflict ? "CONFLICT" : "INTERNAL",
      error: conflict
        ? "Không thể sửa quy tắc khi vẫn còn báo giá đang chờ theo luồng này."
        : `Chưa thể lưu quy tắc: ${error?.message ?? "không nhận được mã quy tắc"}`,
    };
  }

  revalidatePath("/app/quan-tri/duyet-bao-gia");
  return {
    ok: true,
    data: { ruleId: data },
    message: value.ruleId ? "Đã cập nhật quy tắc duyệt." : "Đã tạo quy tắc duyệt.",
  };
}

const statusSchema = z.object({
  ruleId: z.string().uuid(),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export async function setQuotationApprovalRuleStatusAction(
  _previous: ApprovalRuleActionState,
  formData: FormData,
): Promise<ApprovalRuleActionState> {
  const parsed = statusSchema.safeParse({
    ruleId: formText(formData, "ruleId"),
    isActive: formText(formData, "isActive"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Quy tắc hoặc trạng thái không hợp lệ.",
    };
  }

  const authorized = await authorizeApprovalConfiguration();
  if (!authorized.ok) return authorized.result;
  const { context, supabase } = authorized;
  const { error } = await supabase.rpc(
    "set_quotation_approval_rule_status",
    {
      p_organization_id: context.organizationId,
      p_rule_id: parsed.data.ruleId,
      p_is_active: parsed.data.isActive,
    },
  );
  if (error) {
    const conflict = error.message.includes("requests are pending");
    return {
      ok: false,
      code: conflict ? "CONFLICT" : "INTERNAL",
      error: conflict
        ? "Không thể đổi trạng thái khi quy tắc còn báo giá chờ duyệt."
        : `Chưa thể đổi trạng thái quy tắc: ${error.message}`,
    };
  }

  revalidatePath("/app/quan-tri/duyet-bao-gia");
  return {
    ok: true,
    data: { ruleId: parsed.data.ruleId },
    message: parsed.data.isActive
      ? "Đã kích hoạt quy tắc."
      : "Đã tạm ngừng quy tắc.",
  };
}
