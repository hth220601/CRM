"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { recordAuditEvent } from "@/src/lib/audit/record";
import { hasPermission } from "@/src/lib/permissions";
import { consumeRateLimit } from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { buildAiAnalysisInput } from "@/src/server/queries/ai";
import {
  AI_FEATURES,
  createAiProvider,
  type AiFeature,
} from "@/src/server/services/ai/provider";

export interface AiActionOutput {
  runId: string;
  feature: AiFeature;
  provider: string;
  model: string;
  text: string;
}

export type AiActionState = ActionResult<AiActionOutput | null>;

const aiRequestSchema = z
  .object({
    feature: z.enum(AI_FEATURES),
    customerId: z
      .preprocess(
        (value) => (value === "" ? undefined : value),
        z.string().uuid().optional(),
      ),
    userInstruction: z
      .preprocess(
        (value) => (value === "" ? undefined : value),
        z.string().trim().max(500).optional(),
      ),
  })
  .superRefine((value, context) => {
    if (
      ["customer_summary", "next_action", "followup_email"].includes(
        value.feature,
      ) &&
      !value.customerId
    ) {
      context.addIssue({
        code: "custom",
        path: ["customerId"],
        message: "Vui lòng chọn khách hàng.",
      });
    }
  });

function stringValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function runAiAnalysisAction(
  _previous: AiActionState,
  formData: FormData,
): Promise<AiActionState> {
  const parsed = aiRequestSchema.safeParse({
    feature: stringValue(formData, "feature"),
    customerId: stringValue(formData, "customerId"),
    userInstruction: stringValue(formData, "userInstruction"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra yêu cầu phân tích.",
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
  const context = session.context;
  if (!hasPermission(context.permissions, "ai.use")) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền sử dụng trợ lý AI.",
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
  const { data: featureEnabled, error: flagError } = await supabase.rpc(
    "is_feature_enabled",
    {
      p_organization_id: context.organizationId,
      p_feature_key: "ai",
    },
  );
  if (flagError || featureEnabled !== true) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Trợ lý AI đang tắt cho workspace này.",
    };
  }

  try {
    await consumeRateLimit({
      bucket: "ai",
      key: context.userId,
      limit: 10,
      windowSeconds: 60,
    });
  } catch (error) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      error:
        error instanceof Error
          ? error.message
          : "Bạn thao tác quá nhanh. Vui lòng thử lại.",
    };
  }

  let provider;
  try {
    provider = createAiProvider();
  } catch (error) {
    return {
      ok: false,
      code: "CONFIGURATION",
      error:
        error instanceof Error
          ? error.message
          : "Nhà cung cấp AI chưa được cấu hình.",
    };
  }

  let input;
  try {
    input = await buildAiAnalysisInput(context, parsed.data.feature, {
      customerId: parsed.data.customerId,
      userInstruction: parsed.data.userInstruction,
    });
  } catch (error) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error:
        error instanceof Error
          ? error.message
          : "Không thể tổng hợp dữ liệu trong phạm vi được phép.",
    };
  }

  const { data: run, error: runError } = await supabase
    .from("ai_runs")
    .insert({
      organization_id: context.organizationId,
      user_id: context.userId,
      feature_key: parsed.data.feature,
      provider_key: provider.key,
      model_key: provider.model,
      status: "started",
      redacted_request_summary: {
        feature: parsed.data.feature,
        hasCustomer: Boolean(input.customer),
        generatedAt: input.generatedAt,
      },
    })
    .select("id")
    .single();
  if (runError || !run) {
    return {
      ok: false,
      code: runError?.message.includes("usage limit exceeded")
        ? "RATE_LIMITED"
        : "INTERNAL",
      error: runError?.message.includes("usage limit exceeded")
        ? "Workspace đã sử dụng hết lượt AI của kỳ hiện tại."
        : "Chưa thể tạo nhật ký phân tích AI.",
    };
  }

  const sourceRows: Array<{
    organization_id: string;
    ai_run_id: string;
    entity_type: string;
    entity_id: string;
  }> = [];
  if (input.customer) {
    sourceRows.push({
      organization_id: context.organizationId,
      ai_run_id: run.id as string,
      entity_type: "customer",
      entity_id: input.customer.id,
    });
  }
  for (const customer of input.inactiveCustomers ?? []) {
    sourceRows.push({
      organization_id: context.organizationId,
      ai_run_id: run.id as string,
      entity_type: "customer",
      entity_id: customer.id,
    });
  }
  if (sourceRows.length > 0) {
    await supabase.from("ai_run_sources").insert(sourceRows);
  }

  try {
    const result = await provider.analyze(input);
    const { error: updateError } = await supabase
      .from("ai_runs")
      .update({
        provider_key: result.provider,
        model_key: result.model,
        status: "completed",
        input_token_count: result.inputTokens,
        output_token_count: result.outputTokens,
        redacted_response_summary: {
          excerpt: result.text.slice(0, 240),
          characterCount: result.text.length,
        },
        completed_at: new Date().toISOString(),
      })
      .eq("organization_id", context.organizationId)
      .eq("id", run.id);
    if (updateError) {
      throw new Error("Phân tích xong nhưng chưa thể cập nhật nhật ký.");
    }
    await recordAuditEvent({
      organizationId: context.organizationId,
      action: "ai_analysis",
      entityType: "ai_run",
      entityId: run.id as string,
      metadata: {
        feature: parsed.data.feature,
        provider: result.provider,
        model: result.model,
        sourceCount: sourceRows.length,
        status: "completed",
      },
    });
    revalidatePath("/app/tro-ly-ai");
    return {
      ok: true,
      data: {
        runId: run.id as string,
        feature: parsed.data.feature,
        provider: result.provider,
        model: result.model,
        text: result.text,
      },
      message: "Đã hoàn tất phân tích. Hãy kiểm tra trước khi áp dụng.",
    };
  } catch (error) {
    await supabase
      .from("ai_runs")
      .update({
        status: "failed",
        completed_at: new Date().toISOString(),
        error_code: "provider_error",
        redacted_response_summary: {},
      })
      .eq("organization_id", context.organizationId)
      .eq("id", run.id);
    await recordAuditEvent({
      organizationId: context.organizationId,
      action: "ai_analysis",
      entityType: "ai_run",
      entityId: run.id as string,
      metadata: {
        feature: parsed.data.feature,
        provider: provider.key,
        status: "failed",
      },
    });
    return {
      ok: false,
      code: "INTERNAL",
      error:
        error instanceof Error
          ? error.message
          : "Nhà cung cấp AI chưa thể hoàn tất phân tích.",
    };
  }
}
