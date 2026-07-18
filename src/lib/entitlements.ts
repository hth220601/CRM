import type { SupabaseClient } from "@supabase/supabase-js";

export type FeatureKey =
  | "ai"
  | "exports"
  | "custom_fields"
  | "advanced_reports";

export async function isFeatureEnabled(
  supabase: SupabaseClient,
  organizationId: string,
  featureKey: FeatureKey,
) {
  const { data, error } = await supabase.rpc("is_feature_enabled", {
    p_organization_id: organizationId,
    p_feature_key: featureKey,
  });
  if (error) {
    throw new Error(
      `Không thể kiểm tra quyền lợi gói: ${error.message}`,
    );
  }
  return data === true;
}
