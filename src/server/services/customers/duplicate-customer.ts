import { scoreCustomerDuplicate } from "@/src/lib/duplicates";
import { hasPermission } from "@/src/lib/permissions";
import type { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { parseTaxCode } from "@/src/lib/tax-code";

type ServerSupabaseClient = NonNullable<
  Awaited<ReturnType<typeof createServerSupabaseClient>>
>;

export interface ExactCustomerDuplicate {
  code: string;
  id: string;
  name: string;
  taxId: string;
}

export class DuplicateCustomerService {
  constructor(
    private readonly supabase: ServerSupabaseClient,
    private readonly organizationId: string,
  ) {}

  calculateDuplicateScore = scoreCustomerDuplicate;

  canOverrideDuplicate(permissions: readonly string[]) {
    return hasPermission(permissions, "customer.duplicate.override");
  }

  async findExactDuplicate(
    taxCode: string | null | undefined,
    excludeCustomerId?: string,
  ): Promise<ExactCustomerDuplicate | null> {
    const parsed = parseTaxCode(taxCode);
    if (!parsed.isValid || !parsed.normalizedValue) return null;

    let query = this.supabase
      .from("customers")
      .select("id,code,name,tax_id")
      .eq("organization_id", this.organizationId)
      .eq("normalized_tax_code", parsed.normalizedValue)
      .is("deleted_at", null);
    if (excludeCustomerId) query = query.neq("id", excludeCustomerId);
    const { data, error } = await query.limit(1).maybeSingle();
    if (error) throw new Error(`Không thể kiểm tra khách hàng trùng: ${error.message}`);
    return data
      ? {
          code: String(data.code),
          id: String(data.id),
          name: String(data.name),
          taxId: String(data.tax_id),
        }
      : null;
  }
}
