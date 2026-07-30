import type { SupabaseClient } from "@supabase/supabase-js";

import { parseTaxCode } from "@/src/lib/tax-code";

export interface CustomerTaxPolicy {
  readonly required: boolean;
  readonly subject: "business" | "individual";
}

export async function resolveCustomerTaxPolicy(
  supabase: SupabaseClient,
  organizationId: string,
  customerTypeId: string | undefined,
): Promise<CustomerTaxPolicy> {
  const [settingsResult, typeResult] = await Promise.all([
    supabase
      .from("organization_settings")
      .select(
        "require_tax_code_for_business_customer, require_tax_code_for_individual_customer",
      )
      .eq("organization_id", organizationId)
      .single(),
    customerTypeId
      ? supabase
          .from("customer_types")
          .select("tax_code_subject")
          .eq("organization_id", organizationId)
          .eq("id", customerTypeId)
          .eq("is_active", true)
          .is("deleted_at", null)
          .single()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (settingsResult.error) {
    throw new Error(
      `Không thể tải chính sách mã số thuế: ${settingsResult.error.message}`,
    );
  }
  if (typeResult.error) {
    throw new Error(
      `Loại khách hàng không hợp lệ: ${typeResult.error.message}`,
    );
  }

  const subject =
    typeResult.data?.tax_code_subject === "individual"
      ? "individual"
      : "business";
  return Object.freeze({
    subject,
    required:
      subject === "individual"
        ? settingsResult.data.require_tax_code_for_individual_customer === true
        : settingsResult.data.require_tax_code_for_business_customer !== false,
  });
}

export function validateTaxCodeForPolicy(
  taxCode: string | undefined,
  policy: CustomerTaxPolicy,
): string | null {
  const parsed = parseTaxCode(taxCode);
  if (parsed.type === "empty") {
    return policy.required
      ? "Vui lòng nhập mã số thuế của khách hàng."
      : null;
  }
  return parsed.isValid
    ? null
    : "Mã số thuế phải gồm 10 chữ số hoặc 13 chữ số đối với đơn vị phụ thuộc.";
}
