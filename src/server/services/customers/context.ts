import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export interface CustomerContext {
  billingAddressId: string | null;
  customerId: string;
  customerName: string;
  organizationId: string;
  ownerMembershipId: string | null;
  primaryContactId: string | null;
  shippingAddressId: string | null;
  teamId: string | null;
  currencyCode: string;
}

export async function resolveCustomerContext(
  context: ActiveTenantContext,
  customerId: string | null | undefined,
): Promise<CustomerContext | null> {
  if (
    !customerId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      customerId,
    )
  ) {
    return null;
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const { data, error } = await supabase
    .from("customers")
    .select("id,name,owner_membership_id,team_id")
    .eq("organization_id", context.organizationId)
    .eq("id", customerId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(`Không thể tải ngữ cảnh khách hàng: ${error.message}`);
  if (!data) return null;
  const [contactResult, addressResult] = await Promise.all([
    supabase
      .from("contacts")
      .select("id")
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .eq("is_primary", true)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("customer_addresses")
      .select("id,address_type")
      .eq("organization_id", context.organizationId)
      .eq("customer_id", customerId)
      .eq("is_primary", true)
      .is("deleted_at", null),
  ]);
  if (contactResult.error || addressResult.error) {
    throw new Error("Không thể tải liên hệ hoặc địa chỉ mặc định của khách hàng.");
  }
  const addresses = addressResult.data ?? [];
  const billingAddressId =
    addresses.find((address) => address.address_type === "billing")?.id ?? null;
  const shippingAddressId =
    addresses.find((address) => address.address_type === "shipping")?.id ?? null;
  return {
    billingAddressId,
    customerId: String(data.id),
    customerName: String(data.name),
    organizationId: context.organizationId,
    ownerMembershipId:
      typeof data.owner_membership_id === "string"
        ? data.owner_membership_id
        : null,
    primaryContactId: contactResult.data?.id ?? null,
    shippingAddressId,
    teamId: typeof data.team_id === "string" ? data.team_id : null,
    currencyCode: context.currencyCode,
  };
}
