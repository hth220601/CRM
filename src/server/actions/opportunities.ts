"use server";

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

export type OpportunityActionState = ActionResult<{ opportunityId: string }>;
type OpportunityActionFailure = Extract<
  OpportunityActionState,
  { ok: false }
>;
export type StageTransitionResult = ActionResult<{
  opportunityId: string;
  stageId: string;
}>;

type AuthorizedOpportunityMutation = {
  context: ActiveTenantContext;
  supabase: NonNullable<
    Awaited<ReturnType<typeof createServerSupabaseClient>>
  >;
};
type OpportunityAuthorization =
  | AuthorizedOpportunityMutation
  | { error: OpportunityActionFailure };

const optionalUuid = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Mã bản ghi không hợp lệ.").optional(),
);

const optionalText = (maximum: number) =>
  z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().trim().max(maximum).optional(),
  );

const opportunitySchema = z.object({
  name: z.string().trim().min(2, "Tên cơ hội là bắt buộc.").max(240),
  customerId: z.string().uuid("Khách hàng không hợp lệ."),
  primaryContactId: optionalUuid,
  pipelineId: z.string().uuid("Pipeline không hợp lệ."),
  stageId: z.string().uuid("Giai đoạn không hợp lệ."),
  teamId: optionalUuid,
  expectedValue: z
    .string()
    .trim()
    .regex(/^\d{1,16}(?:\.\d{1,4})?$/, "Giá trị dự kiến không hợp lệ."),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Mã tiền tệ không hợp lệ."),
  expectedCloseDate: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().date("Ngày dự kiến chốt không hợp lệ.").optional(),
  ),
  source: optionalText(120),
  nextAction: optionalText(500),
  notes: optionalText(10_000),
});

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseForm(formData: FormData) {
  return opportunitySchema.safeParse({
    name: text(formData, "name"),
    customerId: text(formData, "customerId"),
    primaryContactId: text(formData, "primaryContactId"),
    pipelineId: text(formData, "pipelineId"),
    stageId: text(formData, "stageId"),
    teamId: text(formData, "teamId"),
    expectedValue: text(formData, "expectedValue") || "0",
    currencyCode: text(formData, "currencyCode") || "VND",
    expectedCloseDate: text(formData, "expectedCloseDate"),
    source: text(formData, "source"),
    nextAction: text(formData, "nextAction"),
    notes: text(formData, "notes"),
  });
}

async function requireOpportunityMutation(
  permission = "opportunities.write",
): Promise<OpportunityAuthorization> {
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
  if (!hasPermission(session.context.permissions, permission)) {
    return {
      error: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Bạn không có quyền quản lý cơ hội.",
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

function failure(
  fallback: string,
  code?: string,
): OpportunityActionState {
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
        ? "Mã cơ hội đã tồn tại."
        : code === "42501"
          ? "Cơ hội nằm ngoài phạm vi được phép."
          : fallback,
  };
}

async function validateRelations(
  authorized: AuthorizedOpportunityMutation,
  data: z.infer<typeof opportunitySchema>,
): Promise<
  | { error: string }
  | { probability: number; stageType: string }
> {
  if (data.teamId && !authorized.context.teamIds.includes(data.teamId)) {
    return {
      error: "Đội được chọn không thuộc phạm vi thành viên của bạn.",
    };
  }

  const [customer, stage, contact] = await Promise.all([
    authorized.supabase
      .from("customers")
      .select("id")
      .eq("organization_id", authorized.context.organizationId)
      .eq("id", data.customerId)
      .is("deleted_at", null)
      .maybeSingle(),
    authorized.supabase
      .from("pipeline_stages")
      .select("id,probability,stage_type")
      .eq("organization_id", authorized.context.organizationId)
      .eq("pipeline_id", data.pipelineId)
      .eq("id", data.stageId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .maybeSingle(),
    data.primaryContactId
      ? authorized.supabase
          .from("contacts")
          .select("id")
          .eq("organization_id", authorized.context.organizationId)
          .eq("customer_id", data.customerId)
          .eq("id", data.primaryContactId)
          .is("deleted_at", null)
          .maybeSingle()
      : Promise.resolve({ data: { id: null }, error: null }),
  ]);

  if (customer.error || !customer.data) {
    return { error: "Khách hàng không tồn tại hoặc nằm ngoài phạm vi." };
  }
  if (stage.error || !stage.data) {
    return { error: "Giai đoạn không thuộc pipeline đã chọn." };
  }
  if (contact.error || !contact.data) {
    return { error: "Liên hệ không thuộc khách hàng đã chọn." };
  }
  return {
    probability: Number(stage.data.probability ?? 0),
    stageType: String(stage.data.stage_type),
  };
}

function payload(
  data: z.infer<typeof opportunitySchema>,
  context: ActiveTenantContext,
  probability: number,
) {
  return {
    name: sanitizePlainText(data.name, 240),
    customer_id: data.customerId,
    primary_contact_id: data.primaryContactId ?? null,
    pipeline_id: data.pipelineId,
    owner_membership_id: context.membershipId,
    team_id: data.teamId ?? null,
    expected_value: data.expectedValue,
    currency_code: data.currencyCode,
    probability,
    expected_close_date: data.expectedCloseDate ?? null,
    source: data.source ? sanitizePlainText(data.source, 120) : null,
    next_action: data.nextAction
      ? sanitizePlainText(data.nextAction, 500)
      : null,
    notes_plain: data.notes ? sanitizePlainText(data.notes, 10_000) : null,
  };
}

async function saveProducts(
  authorized: AuthorizedOpportunityMutation,
  opportunityId: string,
  formData: FormData,
) {
  const productIds = [
    ...new Set(
      formData
        .getAll("productIds")
        .filter((value): value is string => typeof value === "string")
        .filter((value) => z.string().uuid().safeParse(value).success),
    ),
  ];

  const { data: existingProducts, error: existingError } =
    await authorized.supabase
    .from("opportunity_products")
    .select("product_id")
    .eq("organization_id", authorized.context.organizationId)
    .eq("opportunity_id", opportunityId);
  if (existingError) return existingError;
  if (productIds.length === 0) return null;

  const { data: validProducts, error: validationError } =
    await authorized.supabase
      .from("products")
      .select("id")
      .eq("organization_id", authorized.context.organizationId)
      .in("id", productIds)
      .eq("business_status", "active")
      .is("deleted_at", null);
  if (validationError) return validationError;

  const existingIds = new Set(
    (existingProducts ?? []).map((row) => row.product_id as string),
  );
  const ids = (validProducts ?? [])
    .map((row) => row.id as string)
    .filter((productId) => !existingIds.has(productId));
  if (ids.length === 0) return null;
  const { error } = await authorized.supabase
    .from("opportunity_products")
    .insert(
      ids.map((productId) => ({
        organization_id: authorized.context.organizationId,
        opportunity_id: opportunityId,
        product_id: productId,
        quantity: 1,
        created_by: authorized.context.userId,
        updated_by: authorized.context.userId,
      })),
    );
  return error;
}

export async function createOpportunityAction(
  _previousState: OpportunityActionState,
  formData: FormData,
): Promise<OpportunityActionState> {
  const parsed = parseForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin cơ hội.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await requireOpportunityMutation();
  if ("error" in authorized) return authorized.error;

  const relationValidation = await validateRelations(authorized, parsed.data);
  if ("error" in relationValidation) {
    return {
      ok: false,
      code: "VALIDATION",
      error: relationValidation.error,
    };
  }
  if (relationValidation.stageType !== "open") {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Cơ hội mới phải bắt đầu ở một giai đoạn đang mở.",
    };
  }

  const numberResult = await authorized.supabase.rpc("next_document_number", {
    p_organization_id: authorized.context.organizationId,
    p_entity_type: "opportunity",
  });
  if (numberResult.error || typeof numberResult.data !== "string") {
    return failure("Không thể cấp mã cơ hội.");
  }

  const { data, error } = await authorized.supabase
    .from("opportunities")
    .insert({
      organization_id: authorized.context.organizationId,
      code: numberResult.data,
      stage_id: parsed.data.stageId,
      ...payload(
        parsed.data,
        authorized.context,
        relationValidation.probability,
      ),
      created_by: authorized.context.userId,
      updated_by: authorized.context.userId,
    })
    .select("id")
    .single();
  if (error || !data) {
    return failure("Chưa thể tạo cơ hội.", error?.code);
  }

  const productError = await saveProducts(authorized, data.id as string, formData);
  if (productError) {
    return failure(
      "Cơ hội đã được tạo nhưng chưa thể lưu sản phẩm.",
      productError.code,
    );
  }

  await recordCustomerQuickAction({
    customerId: parsed.data.customerId,
    entityId: String(data.id),
    entityType: "opportunity",
    organizationId: authorized.context.organizationId,
    source: formData.get("customerContextSource"),
    supabase: authorized.supabase,
  });
  revalidatePath("/app/co-hoi");
  revalidatePath(`/app/khach-hang/${parsed.data.customerId}`);
  redirect(`/app/co-hoi/${data.id}?created=1`);
}

export async function updateOpportunityAction(
  opportunityId: string,
  _previousState: OpportunityActionState,
  formData: FormData,
): Promise<OpportunityActionState> {
  if (!z.string().uuid().safeParse(opportunityId).success) {
    return { ok: false, code: "VALIDATION", error: "Cơ hội không hợp lệ." };
  }
  const parsed = parseForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin cơ hội.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await requireOpportunityMutation();
  if ("error" in authorized) return authorized.error;
  const { data: current, error: currentError } = await authorized.supabase
    .from("opportunities")
    .select("pipeline_id,stage_id")
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", opportunityId)
    .is("deleted_at", null)
    .maybeSingle();
  if (currentError || !current) {
    return failure("Không tìm thấy cơ hội.", currentError?.code);
  }
  if (
    current.pipeline_id !== parsed.data.pipelineId ||
    current.stage_id !== parsed.data.stageId
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Hãy đổi giai đoạn bằng bảng Kanban để bảo toàn lịch sử pipeline.",
    };
  }
  const relationValidation = await validateRelations(authorized, parsed.data);
  if ("error" in relationValidation) {
    return {
      ok: false,
      code: "VALIDATION",
      error: relationValidation.error,
    };
  }

  const { data, error } = await authorized.supabase
    .from("opportunities")
    .update({
      ...payload(
        parsed.data,
        authorized.context,
        relationValidation.probability,
      ),
      updated_by: authorized.context.userId,
    })
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", opportunityId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    return failure(
      data ? "Chưa thể cập nhật cơ hội." : "Không tìm thấy cơ hội.",
      error?.code,
    );
  }

  const productError = await saveProducts(authorized, opportunityId, formData);
  if (productError) {
    return failure(
      "Cơ hội đã cập nhật nhưng chưa thể lưu sản phẩm.",
      productError.code,
    );
  }

  revalidatePath("/app/co-hoi");
  revalidatePath(`/app/co-hoi/${opportunityId}`);
  redirect(`/app/co-hoi/${opportunityId}?updated=1`);
}

export async function transitionOpportunityStageAction(
  opportunityId: string,
  stageId: string,
  reason?: string,
): Promise<StageTransitionResult> {
  if (
    !z.string().uuid().safeParse(opportunityId).success ||
    !z.string().uuid().safeParse(stageId).success
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Cơ hội hoặc giai đoạn không hợp lệ.",
    };
  }
  const authorized = await requireOpportunityMutation();
  if ("error" in authorized) return authorized.error;

  const { error } = await authorized.supabase.rpc(
    "transition_opportunity_stage",
    {
      p_organization_id: authorized.context.organizationId,
      p_opportunity_id: opportunityId,
      p_stage_id: stageId,
      p_reason: reason ? sanitizePlainText(reason, 500) : null,
    },
  );
  if (error) {
    return {
      ok: false,
      code: error.code === "42501" ? "FORBIDDEN" : "INTERNAL",
      error: "Không thể chuyển giai đoạn cơ hội.",
    };
  }

  revalidatePath("/app/co-hoi");
  revalidatePath(`/app/co-hoi/${opportunityId}`);
  return {
    ok: true,
    data: { opportunityId, stageId },
    message: "Đã cập nhật giai đoạn.",
  };
}

export async function archiveOpportunityAction(formData: FormData) {
  const opportunityId = text(formData, "opportunityId");
  if (!z.string().uuid().safeParse(opportunityId).success) {
    throw new Error("Cơ hội không hợp lệ.");
  }
  const authorized = await requireOpportunityMutation("opportunities.delete");
  if ("error" in authorized) throw new Error(authorized.error.error);

  const { data, error } = await authorized.supabase
    .from("opportunities")
    .update({
      deleted_at: new Date().toISOString(),
      updated_by: authorized.context.userId,
    })
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", opportunityId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) throw new Error("Không thể lưu trữ cơ hội.");

  revalidatePath("/app/co-hoi");
  redirect("/app/co-hoi?action=archived");
}
