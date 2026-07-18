import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const numberText = (value: unknown, fallback = "0") =>
  typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : fallback;
const one = (value: unknown) =>
  (Array.isArray(value) ? value[0] : value) as
    | Record<string, unknown>
    | null;

export async function getOrderList(
  context: ActiveTenantContext,
  filters: { page?: number; search?: string; status?: string } = {},
) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = 20;
  let query = supabase
    .from("orders")
    .select(
      "id,number,status,payment_status,delivery_status,order_date,expected_delivery_date,grand_total,currency_code,customers(name)",
      { count: "exact" },
    )
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null);
  if (filters.search?.trim()) {
    query = query.ilike("number", `%${filters.search.trim().slice(0, 80)}%`);
  }
  if (filters.status) query = query.eq("status", filters.status);
  const { data, error, count } = await query
    .order("order_date", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw new Error(`Không thể tải đơn hàng: ${error.message}`);
  return {
    rows: ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      number: String(row.number),
      customerName: String(one(row.customers)?.name ?? "—"),
      status: String(row.status),
      paymentStatus: String(row.payment_status),
      deliveryStatus: String(row.delivery_status),
      orderDate: String(row.order_date),
      expectedDeliveryDate:
        typeof row.expected_delivery_date === "string"
          ? row.expected_delivery_date
          : null,
      grandTotal: numberText(row.grand_total),
      currencyCode: String(row.currency_code),
    })),
    total: count ?? 0,
    page,
    pageSize,
  };
}

export async function getOrderDetail(
  context: ActiveTenantContext,
  orderId: string,
) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const [orderResult, items, deliveries, history, schedules, receivables] =
    await Promise.all([
      supabase
        .from("orders")
        .select("*,customers(name)")
        .eq("organization_id", context.organizationId)
        .eq("id", orderId)
        .is("deleted_at", null)
        .maybeSingle(),
      supabase
        .from("order_items")
        .select("*")
        .eq("organization_id", context.organizationId)
        .eq("order_id", orderId)
        .order("line_number"),
      supabase
        .from("deliveries")
        .select("*,delivery_items(*)")
        .eq("organization_id", context.organizationId)
        .eq("order_id", orderId)
        .order("created_at", { ascending: false }),
      supabase
        .from("order_status_history")
        .select("*")
        .eq("organization_id", context.organizationId)
        .eq("order_id", orderId)
        .order("changed_at", { ascending: false }),
      supabase
        .from("payment_schedules")
        .select("*")
        .eq("organization_id", context.organizationId)
        .eq("order_id", orderId)
        .order("installment_number"),
      supabase
        .from("receivables")
        .select("*")
        .eq("organization_id", context.organizationId)
        .eq("order_id", orderId)
        .order("due_date"),
    ]);
  const error =
    orderResult.error ??
    items.error ??
    deliveries.error ??
    history.error ??
    schedules.error ??
    receivables.error;
  if (error) throw new Error(`Không thể tải đơn hàng: ${error.message}`);
  if (!orderResult.data) return null;
  const order = orderResult.data as unknown as Record<string, unknown>;
  return {
    id: String(order.id),
    number: String(order.number),
    sourceQuotationId:
      typeof order.source_quotation_id === "string"
        ? order.source_quotation_id
        : null,
    customerId: String(order.customer_id),
    customerName: String(one(order.customers)?.name ?? "—"),
    status: String(order.status),
    paymentStatus: String(order.payment_status),
    deliveryStatus: String(order.delivery_status),
    orderDate: String(order.order_date),
    expectedDeliveryDate:
      typeof order.expected_delivery_date === "string"
        ? order.expected_delivery_date
        : null,
    currencyCode: String(order.currency_code),
    grandTotal: numberText(order.grand_total),
    shippingAddress:
      order.shipping_address_snapshot &&
      typeof order.shipping_address_snapshot === "object"
        ? (order.shipping_address_snapshot as Record<string, unknown>)
        : {},
    items: ((items.data ?? []) as Record<string, unknown>[]).map((item) => ({
      id: String(item.id),
      name: String(item.product_name_snapshot),
      sku: typeof item.sku_snapshot === "string" ? item.sku_snapshot : null,
      quantity: numberText(item.quantity),
      deliveredQuantity: numberText(item.delivered_quantity),
      unitPrice: numberText(item.unit_price),
      grossAmount: numberText(item.gross_amount),
    })),
    deliveries: (deliveries.data ?? []) as unknown as Record<string, unknown>[],
    history: (history.data ?? []) as unknown as Record<string, unknown>[],
    schedules: (schedules.data ?? []) as unknown as Record<string, unknown>[],
    receivables: (receivables.data ?? []) as unknown as Record<
      string,
      unknown
    >[],
  };
}
