import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/src/lib/logger";

export async function recordAuthAudit(
  supabase: SupabaseClient,
  action: "login" | "logout",
) {
  const { error } = await supabase.rpc("record_auth_event", {
    p_action: action,
  });
  if (error) {
    logger.warn("audit.auth_write_failed", {
      action,
      code: error.code,
    });
  }
}
