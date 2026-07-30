"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { isFeatureEnabled } from "@/src/lib/entitlements";
import { calculateQuotationTotals } from "@/src/lib/commercial/money";
import { hasPermission } from "@/src/lib/permissions";
import { sanitizePlainText } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { recordCustomerQuickAction } from "@/src/server/services/customers";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { renderQuotationPdf } from "@/src/server/pdf/quotation";
import { getQuotationDetail } from "@/src/server/queries/quotations";
import { createEmailProvider } from "@/src/server/services/email/provider";

export type QuotationActionState = ActionResult<{ quotationId: string }>;

const itemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.string().regex(/^\d+(?:\.\d{1,4})?$/),
  unitPrice: z.string().regex(/^\d+(?:\.\d{1,4})?$/),
  discountType: z.enum(["percentage", "amount"]).nullable().optional(),
  discountValue: z.string().regex(/^\d+(?:\.\d{1,4})?$/).default("0"),
  vatRate: z.string().regex(/^\d+(?:\.\d{1,4})?$/).default("0"),
});

const quoteSchema = z.object({
  customerId: z.string().uuid(),
  contactId: z.string().uuid().optional(),
  opportunityId: z.string().uuid().optional(),
  validUntil: z.string().date().optional(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
  shippingAmount: z.string().regex(/^\d+(?:\.\d{1,4})?$/),
  paymentTerms: z.string().trim().max(2_000).optional(),
  deliveryTerms: z.string().trim().max(2_000).optional(),
  notes: z.string().trim().max(10_000).optional(),
  items: z.array(itemSchema).min(1).max(500),
});

function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseQuote(formData: FormData) {
  let items: unknown = [];
  try {
    items = JSON.parse(formText(formData, "itemsJson"));
  } catch {
    items = [];
  }
  const parsed = quoteSchema.safeParse({
    customerId: formText(formData, "customerId"),
    contactId: formText(formData, "contactId") || undefined,
    opportunityId: formText(formData, "opportunityId") || undefined,
    validUntil: formText(formData, "validUntil") || undefined,
    currencyCode:
      formText(formData, "currencyCode").trim().toUpperCase() || "VND",
    shippingAmount: formText(formData, "shippingAmount") || "0",
    paymentTerms: formText(formData, "paymentTerms") || undefined,
    deliveryTerms: formText(formData, "deliveryTerms") || undefined,
    notes: formText(formData, "notes") || undefined,
    items,
  });
  if (!parsed.success) return parsed;
  try {
    calculateQuotationTotals(
      parsed.data.items.map((item) => ({
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountType: item.discountType,
        discountValue: item.discountValue,
        vatRate: item.vatRate,
      })),
      parsed.data.shippingAmount,
    );
    return parsed;
  } catch {
    return {
      success: false as const,
      error: new z.ZodError([
        {
          code: "custom",
          path: ["items"],
          message: "Dòng hàng có số tiền hoặc chiết khấu không hợp lệ.",
        },
      ]),
    };
  }
}

async function authorize(permission = "quotations.write") {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return { error: "Phiên đăng nhập hoặc workspace không hợp lệ." } as const;
  }
  if (!hasPermission(session.context.permissions, permission)) {
    return { error: "Bạn không có quyền thực hiện thao tác này." } as const;
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { error: "Supabase chưa được cấu hình." } as const;
  return { context: session.context, supabase } as const;
}

function actionFailure(message: string, code?: string): QuotationActionState {
  return {
    ok: false,
    code:
      code === "42501"
        ? "FORBIDDEN"
        : code === "23505"
          ? "CONFLICT"
          : "INTERNAL",
    error: message,
  };
}

export async function createQuotationAction(
  _state: QuotationActionState,
  formData: FormData,
): Promise<QuotationActionState> {
  const parsed = parseQuote(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra khách hàng và các dòng hàng.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await authorize();
  if ("error" in authorized) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: authorized.error ?? "Bạn không có quyền tạo báo giá.",
    };
  }
  const { data, error } = await authorized.supabase.rpc("create_quotation", {
    p_organization_id: authorized.context.organizationId,
    p_customer_id: parsed.data.customerId,
    p_items: parsed.data.items.map((item, index) => ({
      product_id: item.productId,
      line_number: index + 1,
      sort_order: (index + 1) * 10,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      discount_type: item.discountType ?? null,
      discount_value: item.discountValue,
      vat_rate: item.vatRate,
    })),
    p_contact_id: parsed.data.contactId ?? null,
    p_opportunity_id: parsed.data.opportunityId ?? null,
    p_valid_until: parsed.data.validUntil ?? null,
    p_currency_code: parsed.data.currencyCode,
    p_shipping_amount: parsed.data.shippingAmount,
    p_payment_terms: parsed.data.paymentTerms ?? null,
    p_delivery_terms: parsed.data.deliveryTerms ?? null,
    p_notes: parsed.data.notes ?? null,
  });
  const result = Array.isArray(data) ? data[0] : data;
  if (error || !result?.quotation_id) {
    return actionFailure("Chưa thể tạo báo giá.", error?.code);
  }
  await recordCustomerQuickAction({
    customerId: parsed.data.customerId,
    entityId: String(result.quotation_id),
    entityType: "quotation",
    organizationId: authorized.context.organizationId,
    source: formData.get("customerContextSource"),
    supabase: authorized.supabase,
  });
  revalidatePath("/app/bao-gia");
  revalidatePath(`/app/khach-hang/${parsed.data.customerId}`);
  redirect(`/app/bao-gia/${result.quotation_id}?created=1`);
}

export async function reviseQuotationAction(
  quotationId: string,
  _state: QuotationActionState,
  formData: FormData,
): Promise<QuotationActionState> {
  if (!z.string().uuid().safeParse(quotationId).success) {
    return { ok: false, code: "VALIDATION", error: "Báo giá không hợp lệ." };
  }
  const parsed = parseQuote(formData);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra các dòng hàng.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await authorize();
  if ("error" in authorized) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: authorized.error ?? "Bạn không có quyền sửa báo giá.",
    };
  }
  const { error } = await authorized.supabase.rpc("revise_quotation", {
    p_organization_id: authorized.context.organizationId,
    p_quotation_id: quotationId,
    p_items: parsed.data.items.map((item, index) => ({
      product_id: item.productId,
      line_number: index + 1,
      sort_order: (index + 1) * 10,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      discount_type: item.discountType ?? null,
      discount_value: item.discountValue,
      vat_rate: item.vatRate,
    })),
    p_valid_until: parsed.data.validUntil ?? null,
    p_currency_code: parsed.data.currencyCode,
    p_shipping_amount: parsed.data.shippingAmount,
    p_payment_terms: parsed.data.paymentTerms ?? null,
    p_delivery_terms: parsed.data.deliveryTerms ?? null,
    p_notes: parsed.data.notes ?? null,
  });
  if (error) {
    return actionFailure("Chưa thể tạo phiên bản báo giá.", error.code);
  }
  revalidatePath("/app/bao-gia");
  revalidatePath(`/app/bao-gia/${quotationId}`);
  redirect(`/app/bao-gia/${quotationId}?revised=1`);
}

export async function submitQuotationAction(formData: FormData) {
  const quotationId = formText(formData, "quotationId");
  const reason = formText(formData, "reason");
  const authorized = await authorize();
  if ("error" in authorized) throw new Error(authorized.error);
  const { error } = await authorized.supabase.rpc("submit_quotation", {
    p_organization_id: authorized.context.organizationId,
    p_quotation_id: quotationId,
    p_reason: reason ? sanitizePlainText(reason, 500) : null,
  });
  if (error) throw new Error("Không thể gửi duyệt báo giá.");
  revalidatePath(`/app/bao-gia/${quotationId}`);
  redirect(`/app/bao-gia/${quotationId}?submitted=1`);
}

export async function approveQuotationAction(formData: FormData) {
  const quotationId = formText(formData, "quotationId");
  const requestId = formText(formData, "approvalRequestId");
  const authorized = await authorize("quotations.approve");
  if ("error" in authorized) throw new Error(authorized.error);
  const { error } = await authorized.supabase.rpc("approve_quotation", {
    p_organization_id: authorized.context.organizationId,
    p_approval_request_id: requestId,
    p_comment: formText(formData, "comment") || null,
  });
  if (error) throw new Error("Không thể duyệt báo giá.");
  revalidatePath(`/app/bao-gia/${quotationId}`);
  redirect(`/app/bao-gia/${quotationId}?approved=1`);
}

export async function rejectQuotationAction(formData: FormData) {
  const quotationId = formText(formData, "quotationId");
  const requestId = formText(formData, "approvalRequestId");
  const comment = formText(formData, "comment").trim();
  if (!comment) throw new Error("Cần nhập lý do từ chối.");
  const authorized = await authorize("quotations.approve");
  if ("error" in authorized) throw new Error(authorized.error);
  const { error } = await authorized.supabase.rpc("reject_quotation", {
    p_organization_id: authorized.context.organizationId,
    p_approval_request_id: requestId,
    p_comment: sanitizePlainText(comment, 500),
  });
  if (error) throw new Error("Không thể từ chối báo giá.");
  revalidatePath(`/app/bao-gia/${quotationId}`);
  redirect(`/app/bao-gia/${quotationId}?rejected=1`);
}

export async function convertQuotationToOrderAction(formData: FormData) {
  const quotationId = formText(formData, "quotationId");
  const authorized = await authorize("orders.write");
  if ("error" in authorized) throw new Error(authorized.error);
  const { data, error } = await authorized.supabase.rpc(
    "convert_quotation_to_order",
    {
      p_organization_id: authorized.context.organizationId,
      p_quotation_id: quotationId,
      p_expected_delivery_date:
        formText(formData, "expectedDeliveryDate") || null,
    },
  );
  if (error || typeof data !== "string") {
    throw new Error("Không thể chuyển báo giá thành đơn hàng.");
  }
  revalidatePath("/app/don-hang");
  redirect(`/app/don-hang/${data}?converted=1`);
}

export async function cloneQuotationAction(formData: FormData) {
  const quotationId = formText(formData, "quotationId");
  const authorized = await authorize();
  if ("error" in authorized) throw new Error(authorized.error);
  const detail = await getQuotationDetail(authorized.context, quotationId);
  if (!detail?.currentVersion) throw new Error("Không tìm thấy báo giá để nhân bản.");
  const items = detail.currentVersion.items.filter((item) => item.productId);
  if (items.length !== detail.currentVersion.items.length) {
    throw new Error("Báo giá có dòng hàng không còn liên kết sản phẩm.");
  }
  const { data, error } = await authorized.supabase.rpc("create_quotation", {
    p_organization_id: authorized.context.organizationId,
    p_customer_id: detail.customerId,
    p_items: items.map((item, index) => ({
      product_id: item.productId,
      line_number: index + 1,
      sort_order: (index + 1) * 10,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      discount_type: item.discountType,
      discount_value: item.discountValue,
      vat_rate: item.vatRate,
    })),
    p_contact_id: detail.contactId,
    p_opportunity_id: detail.opportunityId,
    p_valid_until: detail.currentVersion.validUntil,
    p_currency_code: detail.currentVersion.currencyCode,
    p_shipping_amount: detail.currentVersion.shippingAmount,
    p_payment_terms: detail.currentVersion.paymentTerms,
    p_delivery_terms: detail.currentVersion.deliveryTerms,
    p_notes: detail.currentVersion.notes,
  });
  const result = Array.isArray(data) ? data[0] : data;
  if (error || !result?.quotation_id) throw new Error("Không thể nhân bản báo giá.");
  revalidatePath("/app/bao-gia");
  redirect(`/app/bao-gia/${result.quotation_id}?cloned=1`);
}

export async function recordQuotationResponseAction(formData: FormData) {
  const quotationId = formText(formData, "quotationId");
  const eventType = formText(formData, "eventType");
  if (!["viewed", "accepted", "rejected"].includes(eventType)) {
    throw new Error("Phản hồi báo giá không hợp lệ.");
  }
  const authorized = await authorize();
  if ("error" in authorized) throw new Error(authorized.error);
  const { error } = await authorized.supabase.rpc(
    "record_quotation_response",
    {
      p_organization_id: authorized.context.organizationId,
      p_quotation_id: quotationId,
      p_event_type: eventType,
      p_actor_name: formText(formData, "actorName") || null,
      p_actor_email: formText(formData, "actorEmail") || null,
    },
  );
  if (error) throw new Error("Không thể ghi nhận phản hồi báo giá.");
  revalidatePath(`/app/bao-gia/${quotationId}`);
  redirect(`/app/bao-gia/${quotationId}?response=${eventType}`);
}

export async function sendQuotationEmailAction(
  _state: QuotationActionState,
  formData: FormData,
): Promise<QuotationActionState> {
  const quotationId = formText(formData, "quotationId");
  const versionId = formText(formData, "quotationVersionId");
  const recipient = z.email().safeParse(formText(formData, "recipient"));
  if (!recipient.success) {
    return { ok: false, code: "VALIDATION", error: "Email người nhận không hợp lệ." };
  }
  const authorized = await authorize("quotations.export");
  if ("error" in authorized) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: authorized.error ?? "Bạn không có quyền gửi báo giá.",
    };
  }
  if (!(await isFeatureEnabled(authorized.supabase, authorized.context.organizationId, "exports"))) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Gói hiện tại chưa bật tính năng xuất và gửi báo giá.",
    };
  }
  const { data: quote } = await authorized.supabase
    .from("quotations")
    .select("number,current_version_id,status")
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", quotationId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!quote || quote.current_version_id !== versionId) {
    return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy báo giá." };
  }
  const detail = await getQuotationDetail(authorized.context, quotationId);
  if (!detail?.currentVersion) {
    return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy phiên bản PDF." };
  }
  const pdf = await renderQuotationPdf(detail);
  const provider = createEmailProvider(authorized.supabase);
  const delivery = await provider.sendTransactional({
    recipients: [recipient.data],
    subject: `Báo giá ${quote.number} - ${authorized.context.organizationName}`,
    bodyText: [
      `Kính gửi Quý khách,`,
      `${authorized.context.organizationName} trân trọng gửi báo giá ${quote.number}.`,
      "Bản PDF báo giá được đính kèm trong email này.",
    ].join("\n\n"),
    senderName: authorized.context.organizationName,
    idempotencyKey: `quotation:${quotationId}:${versionId}:${recipient.data}`,
    attachments: [
      {
        filename: `${quote.number}.pdf`,
        contentBase64: Buffer.from(pdf).toString("base64"),
      },
    ],
  });
  if (delivery.delivered && quote.status === "approved") {
    await authorized.supabase.rpc("mark_quotation_sent", {
      p_organization_id: authorized.context.organizationId,
      p_quotation_id: quotationId,
    });
  }
  const { error: historyError } = await authorized.supabase.rpc(
    "record_quotation_send",
    {
      p_organization_id: authorized.context.organizationId,
      p_quotation_id: quotationId,
      p_quotation_version_id: versionId,
      p_channel: "email",
      p_recipient: recipient.data,
      p_provider_message_id: delivery.providerMessageId ?? null,
      p_status: delivery.delivered ? "sent" : "failed",
      p_metadata: {
        provider: delivery.provider,
        error_code: delivery.errorCode ?? null,
      },
    },
  );
  if (historyError) {
    return actionFailure("Email đã được xử lý nhưng chưa thể lưu lịch sử.");
  }
  revalidatePath(`/app/bao-gia/${quotationId}`);
  return delivery.delivered
    ? {
        ok: true,
        data: { quotationId },
        message: "Đã gửi báo giá qua email.",
      }
    : {
        ok: false,
        code: "INTERNAL",
        error: "Nhà cung cấp email chưa gửi được thư; lịch sử thất bại đã được lưu.",
      };
}
