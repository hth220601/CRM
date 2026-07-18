"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseDecimal } from "@/src/lib/commercial/money";
import { hasPermission } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function authorize(permission: string) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") throw new Error("Phiên đăng nhập không hợp lệ.");
  if (!hasPermission(session.context.permissions, permission)) {
    throw new Error("Bạn không có quyền thực hiện thao tác này.");
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  return { context: session.context, supabase };
}

const transitions: Record<string, string[]> = {
  draft: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["cancelled"],
  partially_delivered: ["cancelled"],
  delivered: ["completed"],
};

const genericTransitionTargets = new Set([
  "confirmed",
  "processing",
  "completed",
  "cancelled",
]);

export async function transitionOrderAction(formData: FormData) {
  const orderId = text(formData, "orderId");
  const target = text(formData, "targetStatus");
  if (
    !z.string().uuid().safeParse(orderId).success ||
    !genericTransitionTargets.has(target)
  ) {
    throw new Error("Trạng thái đơn hàng không hợp lệ.");
  }
  const { context, supabase } = await authorize("orders.write");
  const { data: order } = await supabase
    .from("orders")
    .select("status")
    .eq("organization_id", context.organizationId)
    .eq("id", orderId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!order || !transitions[order.status]?.includes(target)) {
    throw new Error("Chuyển trạng thái đơn hàng không hợp lệ.");
  }
  const { error } = await supabase
    .from("orders")
    .update({
      status: target,
      updated_by: context.userId,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", orderId);
  if (error) throw new Error("Không thể cập nhật trạng thái đơn hàng.");
  revalidatePath("/app/don-hang");
  revalidatePath(`/app/don-hang/${orderId}`);
  redirect(`/app/don-hang/${orderId}?status=updated`);
}

const deliveryLineSchema = z.object({
  orderItemId: z.string().uuid(),
  quantity: z.string().regex(/^\d+(?:\.\d{1,4})?$/),
  lotNumber: z.string().trim().max(120).optional(),
  expiryDate: z.string().date().optional(),
});

export async function createDeliveryAction(formData: FormData) {
  const orderId = text(formData, "orderId");
  let rawLines: unknown = [];
  try {
    rawLines = JSON.parse(text(formData, "deliveryLinesJson"));
  } catch {
    rawLines = [];
  }
  const parsed = z.array(deliveryLineSchema).min(1).safeParse(rawLines);
  if (!z.string().uuid().safeParse(orderId).success || !parsed.success) {
    throw new Error("Thông tin giao hàng không hợp lệ.");
  }
  const { context, supabase } = await authorize("deliveries.write");
  const { error } = await supabase.rpc("record_order_delivery", {
    p_organization_id: context.organizationId,
    p_order_id: orderId,
    p_items: parsed.data.map((line) => ({
      order_item_id: line.orderItemId,
      quantity: line.quantity,
      lot_number: line.lotNumber || null,
      expiry_date: line.expiryDate || null,
    })),
    p_planned_date: text(formData, "plannedDate") || null,
    p_carrier: text(formData, "carrier") || null,
    p_tracking_number: text(formData, "trackingNumber") || null,
    p_recipient_name: text(formData, "recipientName") || null,
    p_notes: text(formData, "notes") || null,
  });
  if (error) throw new Error("Không thể ghi nhận giao hàng.");
  revalidatePath(`/app/don-hang/${orderId}`);
  redirect(`/app/don-hang/${orderId}?delivery=created`);
}

export async function createPaymentScheduleAction(formData: FormData) {
  const orderId = text(formData, "orderId");
  const dueDate = text(formData, "dueDate");
  const amount = text(formData, "amount");
  if (
    !z.string().uuid().safeParse(orderId).success ||
    !z.string().date().safeParse(dueDate).success ||
    !/^\d+(?:\.\d{1,4})?$/.test(amount) ||
    parseDecimal(amount) <= 0n
  ) {
    throw new Error("Lịch thanh toán không hợp lệ.");
  }
  const { context, supabase } = await authorize("payments.write");
  const { error } = await supabase.rpc(
    "create_payment_schedule_receivable",
    {
      p_organization_id: context.organizationId,
      p_order_id: orderId,
      p_due_date: dueDate,
      p_amount: amount,
      p_description: text(formData, "description") || null,
    },
  );
  if (error) throw new Error("Không thể tạo lịch thanh toán và khoản phải thu.");
  revalidatePath(`/app/don-hang/${orderId}`);
  revalidatePath("/app/thanh-toan");
  redirect(`/app/don-hang/${orderId}?schedule=created`);
}
