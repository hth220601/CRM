"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseDecimal } from "@/src/lib/commercial/money";
import { hasPermission } from "@/src/lib/permissions";
import { sanitizePlainText } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

const allocationSchema = z.object({
  receivableId: z.string().uuid(),
  amount: z.string().regex(/^\d+(?:\.\d{1,4})?$/),
});

export async function postPaymentAction(formData: FormData) {
  let allocations: unknown = [];
  try {
    allocations = JSON.parse(text(formData, "allocationsJson"));
  } catch {
    allocations = [];
  }
  const receivedAtInput = text(formData, "receivedAt");
  const receivedAtDate = new Date(receivedAtInput);
  const receivedAt = Number.isNaN(receivedAtDate.getTime())
    ? ""
    : receivedAtDate.toISOString();
  const parsed = z
    .object({
      customerId: z.string().uuid(),
      amount: z.string().regex(/^\d+(?:\.\d{1,4})?$/),
      currencyCode: z.string().regex(/^[A-Z]{3}$/),
      receivedAt: z.string().datetime(),
      allocations: z.array(allocationSchema).max(500),
    })
    .safeParse({
      customerId: text(formData, "customerId"),
      amount: text(formData, "amount"),
      currencyCode: text(formData, "currencyCode").toUpperCase(),
      receivedAt,
      allocations,
    });
  if (!parsed.success || parseDecimal(parsed.data.amount) <= 0n) {
    throw new Error("Thông tin thanh toán không hợp lệ.");
  }
  const allocated = parsed.data.allocations.reduce(
    (sum, allocation) => sum + parseDecimal(allocation.amount),
    0n,
  );
  if (allocated > parseDecimal(parsed.data.amount)) {
    throw new Error("Tổng phân bổ vượt quá số tiền nhận.");
  }
  const session = await resolveTenantSession();
  if (
    session.status !== "ready" ||
    !hasPermission(session.context.permissions, "payments.write")
  ) {
    throw new Error("Bạn không có quyền ghi nhận thanh toán.");
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const { data, error } = await supabase.rpc("post_payment", {
    p_organization_id: session.context.organizationId,
    p_customer_id: parsed.data.customerId,
    p_amount: parsed.data.amount,
    p_currency_code: parsed.data.currencyCode,
    p_received_at: parsed.data.receivedAt,
    p_payment_method: text(formData, "paymentMethod") || null,
    p_reference_number: text(formData, "referenceNumber") || null,
    p_allocations: parsed.data.allocations.map((allocation) => ({
      receivable_id: allocation.receivableId,
      amount: allocation.amount,
    })),
    p_notes: text(formData, "notes")
      ? sanitizePlainText(text(formData, "notes"), 2_000)
      : null,
  });
  if (error || typeof data !== "string") {
    throw new Error("Không thể ghi nhận và phân bổ thanh toán.");
  }
  revalidatePath("/app/thanh-toan");
  revalidatePath("/app/don-hang");
  redirect(`/app/thanh-toan?view=payments&posted=${data}`);
}
