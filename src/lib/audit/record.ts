import { logger } from "@/src/lib/logger";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export async function recordAuditEvent({
  organizationId,
  action,
  entityType,
  entityId,
  changes,
  reason,
  metadata,
}: {
  organizationId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  changes?: Record<string, unknown> | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.rpc("write_audit_event", {
    p_organization_id: organizationId,
    p_action: action,
    p_entity_type: entityType,
    p_entity_id: entityId ?? null,
    p_changes: changes ?? null,
    p_reason: reason ?? null,
    p_metadata: metadata ?? null,
  });

  if (error) {
    logger.warn("audit.write_failed", {
      action,
      entityType,
      entityId,
      code: error.code,
    });
  }
}

