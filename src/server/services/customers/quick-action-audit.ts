import type { createServerSupabaseClient } from "@/src/lib/supabase/server";

type ServerSupabaseClient = NonNullable<
  Awaited<ReturnType<typeof createServerSupabaseClient>>
>;

export async function recordCustomerQuickAction({
  customerId,
  entityId,
  entityType,
  organizationId,
  source,
  supabase,
}: {
  customerId: string;
  entityId: string;
  entityType: "activity" | "contact" | "opportunity" | "quotation";
  organizationId: string;
  source: FormDataEntryValue | null;
  supabase: ServerSupabaseClient;
}) {
  if (source !== "customer_workspace") return;
  await supabase.rpc("record_customer_quick_action", {
    p_organization_id: organizationId,
    p_customer_id: customerId,
    p_entity_type: entityType,
    p_entity_id: entityId,
  });
}
