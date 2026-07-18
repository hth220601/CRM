import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const amount = (value: unknown) =>
  typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : "0";
const relation = (value: unknown) =>
  (Array.isArray(value) ? value[0] : value) as
    | Record<string, unknown>
    | null;

export async function getPaymentWorkspace(
  context: ActiveTenantContext,
  filters: { view?: string; overdue?: boolean } = {},
) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  let receivableQuery = supabase
    .from("receivables")
    .select(
      "id,order_id,payment_schedule_id,customer_id,due_date,original_amount,outstanding_amount,currency_code,status,customers(name),orders(number)",
    )
    .eq("organization_id", context.organizationId)
    .in("status", ["open", "partially_paid"])
    .order("due_date");
  if (filters.overdue) {
    receivableQuery = receivableQuery.lt(
      "due_date",
      new Date().toISOString().slice(0, 10),
    );
  }
  const [receivables, payments, customers] = await Promise.all([
    receivableQuery.limit(500),
    supabase
      .from("payments")
      .select("*,customers(name),payment_allocations(amount,receivable_id)")
      .eq("organization_id", context.organizationId)
      .order("received_at", { ascending: false })
      .limit(200),
    supabase
      .from("customers")
      .select("id,name")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name")
      .limit(500),
  ]);
  const error = receivables.error ?? payments.error ?? customers.error;
  if (error) throw new Error(`Không thể tải công nợ: ${error.message}`);
  const receivableRows = (
    (receivables.data ?? []) as unknown as Record<string, unknown>[]
  ).map((row) => ({
    id: String(row.id),
    orderId: String(row.order_id),
    orderNumber: String(relation(row.orders)?.number ?? "—"),
    customerId: String(row.customer_id),
    customerName: String(relation(row.customers)?.name ?? "—"),
    dueDate: String(row.due_date),
    originalAmount: amount(row.original_amount),
    outstandingAmount: amount(row.outstanding_amount),
    currencyCode: String(row.currency_code),
    status: String(row.status),
  }));
  return {
    receivables: receivableRows,
    payments: (
      (payments.data ?? []) as unknown as Record<string, unknown>[]
    ).map((row) => ({
      id: String(row.id),
      number: String(row.payment_number),
      customerId: String(row.customer_id),
      customerName: String(relation(row.customers)?.name ?? "—"),
      receivedAt: String(row.received_at),
      amount: amount(row.amount),
      unallocatedAmount: amount(row.unallocated_amount),
      currencyCode: String(row.currency_code),
      method:
        typeof row.payment_method === "string" ? row.payment_method : null,
      reference:
        typeof row.reference_number === "string"
          ? row.reference_number
          : null,
      status: String(row.status),
    })),
    customers: (customers.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
    })),
    totalOutstanding: receivableRows.reduce(
      (sum, row) => sum + Number(row.outstandingAmount),
      0,
    ),
    overdueOutstanding: receivableRows
      .filter((row) => row.dueDate < new Date().toISOString().slice(0, 10))
      .reduce((sum, row) => sum + Number(row.outstandingAmount), 0),
  };
}
