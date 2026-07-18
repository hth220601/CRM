import { NextResponse } from "next/server";
import { logger } from "@/src/lib/logger";
import { createServiceRoleSupabaseClient } from "@/src/lib/supabase/server";
import {
  BillingProviderError,
  createBillingProvider,
} from "@/src/server/services/billing/provider";
import { processBillingEvent } from "@/src/server/services/billing/webhook";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  const rawPayload = await request.text();
  let event;
  try {
    event = createBillingProvider().verifyWebhook(
      rawPayload,
      request.headers.get("stripe-signature"),
    );
  } catch (error) {
    logger.warn("billing.webhook_rejected", {
      code:
        error instanceof BillingProviderError
          ? error.code
          : "configuration_error",
    });
    return NextResponse.json(
      { received: false, error: "Sự kiện không hợp lệ." },
      { status: 400 },
    );
  }

  const supabase = createServiceRoleSupabaseClient();
  const claim = await supabase.rpc("claim_billing_webhook_event", {
    p_event_id: event.id,
    p_event_type: event.type,
    p_payload_hash: event.payloadHash,
    p_provider_event_created_at: event.createdAt,
  });
  if (claim.error) {
    logger.error("billing.webhook_claim_failed", {
      eventId: event.id,
      code: claim.error.code,
    });
    return NextResponse.json(
      { received: false, error: "Chưa thể nhận sự kiện." },
      { status: 500 },
    );
  }
  if (claim.data !== true) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    const organizationId = await processBillingEvent(supabase, event);
    const completion = await supabase.rpc(
      "complete_billing_webhook_event",
      {
        p_event_id: event.id,
        p_succeeded: true,
        p_organization_id: organizationId,
        p_error: null,
      },
    );
    if (completion.error) throw new Error(completion.error.message);
    return NextResponse.json({ received: true });
  } catch (error) {
    const code = error instanceof Error ? error.name : "processing_error";
    await supabase.rpc("complete_billing_webhook_event", {
      p_event_id: event.id,
      p_succeeded: false,
      p_organization_id: null,
      p_error: code,
    });
    logger.error("billing.webhook_processing_failed", {
      eventId: event.id,
      eventType: event.type,
      code,
    });
    return NextResponse.json(
      { received: false, error: "Chưa thể xử lý sự kiện." },
      { status: 500 },
    );
  }
}
