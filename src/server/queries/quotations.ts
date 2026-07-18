import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export interface QuotationFilters {
  page?: number;
  search?: string;
  status?: string;
}

export interface QuotationListRow {
  id: string;
  number: string;
  customerName: string;
  status: string;
  versionNumber: number;
  issueDate: string;
  validUntil: string | null;
  grandTotal: string;
  currencyCode: string;
  updatedAt: string;
}

export interface QuotationItem {
  id: string;
  productId: string | null;
  lineNumber: number;
  sku: string | null;
  name: string;
  unit: string | null;
  quantity: string;
  unitPrice: string;
  discountType: "percentage" | "amount" | null;
  discountValue: string;
  discountAmount: string;
  vatRate: string;
  netAmount: string;
  taxAmount: string;
  grossAmount: string;
}

export interface QuotationVersion {
  id: string;
  versionNumber: number;
  lifecycleState: string;
  issueDate: string;
  validUntil: string | null;
  currencyCode: string;
  seller: Record<string, unknown>;
  customer: Record<string, unknown>;
  contact: Record<string, unknown>;
  billingAddress: Record<string, unknown>;
  shippingAddress: Record<string, unknown>;
  subtotal: string;
  discountTotal: string;
  shippingAmount: string;
  taxTotal: string;
  grandTotal: string;
  paymentTerms: string | null;
  deliveryTerms: string | null;
  notes: string | null;
  finalizedAt: string | null;
  items: QuotationItem[];
}

export interface QuotationDetail {
  id: string;
  number: string;
  customerId: string;
  customerName: string;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  opportunityId: string | null;
  status: string;
  currentVersionId: string | null;
  currentVersion: QuotationVersion | null;
  versions: Array<{
    id: string;
    versionNumber: number;
    lifecycleState: string;
    grandTotal: string;
    finalizedAt: string | null;
  }>;
  approvalRequest: {
    id: string;
    status: string;
    currentStep: number;
    reason: string | null;
    requestedAt: string;
  } | null;
  sendHistory: Array<{
    id: string;
    channel: string;
    recipient: string | null;
    status: string;
    sentAt: string;
  }>;
  orderId: string | null;
}

export interface QuotationOption {
  id: string;
  name: string;
  customerId?: string | null;
  sku?: string;
  salePrice?: string;
  vatRate?: string;
}

export interface QuotationFormOptions {
  customers: QuotationOption[];
  contacts: QuotationOption[];
  opportunities: QuotationOption[];
  products: QuotationOption[];
}

function one(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return (value[0] as Record<string, unknown>) ?? null;
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown, fallback = "0") {
  return typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : fallback;
}

function mapItem(row: Record<string, unknown>): QuotationItem {
  return {
    id: String(row.id),
    productId: typeof row.product_id === "string" ? row.product_id : null,
    lineNumber: Number(row.line_number),
    sku: typeof row.sku_snapshot === "string" ? row.sku_snapshot : null,
    name: String(row.product_name_snapshot),
    unit: typeof row.unit_snapshot === "string" ? row.unit_snapshot : null,
    quantity: text(row.quantity),
    unitPrice: text(row.unit_price),
    discountType:
      row.discount_type === "percentage" || row.discount_type === "amount"
        ? row.discount_type
        : null,
    discountValue: text(row.discount_value),
    discountAmount: text(row.discount_amount),
    vatRate: text(row.vat_rate),
    netAmount: text(row.net_amount),
    taxAmount: text(row.tax_amount),
    grossAmount: text(row.gross_amount),
  };
}

function mapVersion(
  row: Record<string, unknown>,
  items: Record<string, unknown>[],
): QuotationVersion {
  const object = (value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    id: String(row.id),
    versionNumber: Number(row.version_number),
    lifecycleState: String(row.lifecycle_state),
    issueDate: String(row.issue_date),
    validUntil: typeof row.valid_until === "string" ? row.valid_until : null,
    currencyCode: String(row.currency_code),
    seller: object(row.seller_snapshot),
    customer: object(row.customer_snapshot),
    contact: object(row.contact_snapshot),
    billingAddress: object(row.billing_address_snapshot),
    shippingAddress: object(row.shipping_address_snapshot),
    subtotal: text(row.subtotal),
    discountTotal: text(row.discount_total),
    shippingAmount: text(row.shipping_amount),
    taxTotal: text(row.tax_total),
    grandTotal: text(row.grand_total),
    paymentTerms:
      typeof row.payment_terms === "string" ? row.payment_terms : null,
    deliveryTerms:
      typeof row.delivery_terms === "string" ? row.delivery_terms : null,
    notes: typeof row.notes === "string" ? row.notes : null,
    finalizedAt:
      typeof row.finalized_at === "string" ? row.finalized_at : null,
    items: items.map(mapItem).sort((a, b) => a.lineNumber - b.lineNumber),
  };
}

export async function getQuotationList(
  context: ActiveTenantContext,
  filters: QuotationFilters = {},
) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = 20;
  let query = supabase
    .from("quotations")
    .select(
      "id,number,status,current_version_id,updated_at,customers(name),quotation_versions!quotations_current_version_fk(version_number,issue_date,valid_until,grand_total,currency_code)",
      { count: "exact" },
    )
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null);
  if (filters.search?.trim()) {
    query = query.ilike("number", `%${filters.search.trim().slice(0, 80)}%`);
  }
  if (filters.status) query = query.eq("status", filters.status);
  const { data, error, count } = await query
    .order("updated_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw new Error(`Không thể tải báo giá: ${error.message}`);
  const rows: QuotationListRow[] = (data ?? []).map((raw) => {
    const row = raw as unknown as Record<string, unknown>;
    const customer = one(row.customers);
    const version = one(row.quotation_versions);
    return {
      id: String(row.id),
      number: String(row.number),
      customerName: String(customer?.name ?? "—"),
      status: String(row.status),
      versionNumber: Number(version?.version_number ?? 0),
      issueDate: String(version?.issue_date ?? ""),
      validUntil:
        typeof version?.valid_until === "string" ? version.valid_until : null,
      grandTotal: text(version?.grand_total),
      currencyCode: String(version?.currency_code ?? context.currencyCode),
      updatedAt: String(row.updated_at),
    };
  });
  return { rows, total: count ?? 0, page, pageSize };
}

export async function getQuotationDetail(
  context: ActiveTenantContext,
  quotationId: string,
): Promise<QuotationDetail | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const quoteResult = await supabase
    .from("quotations")
    .select(
      "id,number,customer_id,contact_id,opportunity_id,status,current_version_id,customers(name),contacts(full_name,email)",
    )
    .eq("organization_id", context.organizationId)
    .eq("id", quotationId)
    .is("deleted_at", null)
    .maybeSingle();
  if (quoteResult.error) {
    throw new Error(`Không thể tải báo giá: ${quoteResult.error.message}`);
  }
  if (!quoteResult.data) return null;
  const quote = quoteResult.data as unknown as Record<string, unknown>;
  const [versionsResult, itemsResult, approvalResult, historyResult, orderResult] =
    await Promise.all([
      supabase
        .from("quotation_versions")
        .select("*")
        .eq("organization_id", context.organizationId)
        .eq("quotation_id", quotationId)
        .order("version_number", { ascending: false }),
      supabase
        .from("quotation_items")
        .select("*")
        .eq("organization_id", context.organizationId)
        .eq("quotation_version_id", String(quote.current_version_id)),
      supabase
        .from("approval_requests")
        .select("id,status,current_step,reason,requested_at")
        .eq("organization_id", context.organizationId)
        .eq("quotation_id", quotationId)
        .order("requested_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("quotation_send_history")
        .select("id,channel,recipient,status,sent_at")
        .eq("organization_id", context.organizationId)
        .eq("quotation_id", quotationId)
        .order("sent_at", { ascending: false })
        .limit(30),
      supabase
        .from("orders")
        .select("id")
        .eq("organization_id", context.organizationId)
        .eq("source_quotation_id", quotationId)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle(),
    ]);
  const error =
    versionsResult.error ??
    itemsResult.error ??
    approvalResult.error ??
    historyResult.error ??
    orderResult.error;
  if (error) throw new Error(`Không thể tải chi tiết báo giá: ${error.message}`);
  const versionRows = (versionsResult.data ?? []) as unknown as Record<
    string,
    unknown
  >[];
  const itemRows = (itemsResult.data ?? []) as unknown as Record<
    string,
    unknown
  >[];
  const currentRaw = versionRows.find(
    (version) => version.id === quote.current_version_id,
  );
  const contact = one(quote.contacts);
  const approval = approvalResult.data as Record<string, unknown> | null;
  return {
    id: String(quote.id),
    number: String(quote.number),
    customerId: String(quote.customer_id),
    customerName: String(one(quote.customers)?.name ?? "—"),
    contactId: typeof quote.contact_id === "string" ? quote.contact_id : null,
    contactName:
      typeof contact?.full_name === "string" ? contact.full_name : null,
    contactEmail: typeof contact?.email === "string" ? contact.email : null,
    opportunityId:
      typeof quote.opportunity_id === "string" ? quote.opportunity_id : null,
    status: String(quote.status),
    currentVersionId:
      typeof quote.current_version_id === "string"
        ? quote.current_version_id
        : null,
    currentVersion: currentRaw ? mapVersion(currentRaw, itemRows) : null,
    versions: versionRows.map((version) => ({
      id: String(version.id),
      versionNumber: Number(version.version_number),
      lifecycleState: String(version.lifecycle_state),
      grandTotal: text(version.grand_total),
      finalizedAt:
        typeof version.finalized_at === "string"
          ? version.finalized_at
          : null,
    })),
    approvalRequest: approval
      ? {
          id: String(approval.id),
          status: String(approval.status),
          currentStep: Number(approval.current_step),
          reason: typeof approval.reason === "string" ? approval.reason : null,
          requestedAt: String(approval.requested_at),
        }
      : null,
    sendHistory: ((historyResult.data ?? []) as Record<string, unknown>[]).map(
      (history) => ({
        id: String(history.id),
        channel: String(history.channel),
        recipient:
          typeof history.recipient === "string" ? history.recipient : null,
        status: String(history.status),
        sentAt: String(history.sent_at),
      }),
    ),
    orderId:
      typeof orderResult.data?.id === "string" ? orderResult.data.id : null,
  };
}

export async function getQuotationFormOptions(
  context: ActiveTenantContext,
): Promise<QuotationFormOptions> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const [customers, contacts, opportunities, products] = await Promise.all([
    supabase
      .from("customers")
      .select("id,name")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name")
      .limit(300),
    supabase
      .from("contacts")
      .select("id,full_name,customer_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("full_name")
      .limit(300),
    supabase
      .from("opportunities")
      .select("id,name,customer_id")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(300),
    supabase
      .from("products")
      .select("id,sku,name,sale_price,vat_rate")
      .eq("organization_id", context.organizationId)
      .eq("business_status", "active")
      .is("deleted_at", null)
      .order("name")
      .limit(500),
  ]);
  const error =
    customers.error ?? contacts.error ?? opportunities.error ?? products.error;
  if (error) throw new Error(`Không thể tải dữ liệu báo giá: ${error.message}`);
  return {
    customers: (customers.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
    })),
    contacts: (contacts.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.full_name),
      customerId: String(row.customer_id),
    })),
    opportunities: (opportunities.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      customerId: String(row.customer_id),
    })),
    products: (products.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      sku: String(row.sku),
      salePrice: text(row.sale_price),
      vatRate: text(row.vat_rate),
    })),
  };
}
