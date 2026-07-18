import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/src/lib/logger";
import { createEmailProvider } from "@/src/server/services/email/provider";

interface ClaimedEmailEvent {
  eventId: string;
  emailMessageId: string;
  attemptCount: number;
}

interface EmailMessageRow {
  id: string;
  from_name: string | null;
  to_addresses: string[];
  subject: string;
  body_text: string | null;
}

export interface NotificationProcessingResult {
  generated: number;
  claimed: number;
  sent: number;
  failed: number;
}

function parseClaimedEvents(value: unknown): ClaimedEmailEvent[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    if (
      typeof row.event_id !== "string" ||
      typeof row.email_message_id !== "string"
    ) {
      return [];
    }
    return [
      {
        eventId: row.event_id,
        emailMessageId: row.email_message_id,
        attemptCount:
          typeof row.attempt_count === "number" ? row.attempt_count : 1,
      },
    ];
  });
}

async function completeEvent(
  supabase: SupabaseClient,
  event: ClaimedEmailEvent,
  result: {
    succeeded: boolean;
    provider?: string;
    providerMessageId?: string;
    error?: string;
  },
) {
  const { error } = await supabase.rpc(
    "complete_notification_email_event",
    {
      p_event_id: event.eventId,
      p_succeeded: result.succeeded,
      p_provider: result.provider ?? null,
      p_provider_message_id: result.providerMessageId ?? null,
      p_error: result.error ?? null,
    },
  );
  if (error) {
    logger.error("notifications.complete_event_failed", {
      eventId: event.eventId,
      code: error.code,
    });
  }
}

async function processEvent(
  supabase: SupabaseClient,
  event: ClaimedEmailEvent,
  messageById: Map<string, EmailMessageRow>,
) {
  const message = messageById.get(event.emailMessageId);
  if (!message) {
    await completeEvent(supabase, event, {
      succeeded: false,
      error: "email_message_not_found",
    });
    return false;
  }

  const provider = createEmailProvider(supabase);
  const delivery = await provider.sendTransactional({
    recipients: message.to_addresses,
    subject: message.subject,
    bodyText: message.body_text ?? "",
    senderName: message.from_name,
    idempotencyKey: `notification:${event.eventId}`,
  });

  await completeEvent(supabase, event, {
    succeeded: delivery.delivered,
    provider: delivery.provider,
    providerMessageId: delivery.providerMessageId,
    error: delivery.errorCode,
  });
  return delivery.delivered;
}

export async function processNotificationQueue(
  supabase: SupabaseClient,
): Promise<NotificationProcessingResult> {
  const dueResult = await supabase.rpc("generate_due_notifications", {
    p_organization_id: null,
  });
  if (dueResult.error) {
    throw new Error(
      `Không thể tạo nhắc hạn: ${dueResult.error.code ?? "database_error"}`,
    );
  }

  const claimResult = await supabase.rpc(
    "claim_notification_email_events",
    { p_limit: 25 },
  );
  if (claimResult.error) {
    throw new Error(
      `Không thể nhận hàng đợi email: ${
        claimResult.error.code ?? "database_error"
      }`,
    );
  }
  const claimed = parseClaimedEvents(claimResult.data);
  if (claimed.length === 0) {
    return {
      generated:
        typeof dueResult.data === "number" ? dueResult.data : 0,
      claimed: 0,
      sent: 0,
      failed: 0,
    };
  }

  const { data: messages, error: messageError } = await supabase
    .from("email_messages")
    .select("id, from_name, to_addresses, subject, body_text")
    .in(
      "id",
      claimed.map((event) => event.emailMessageId),
    );
  if (messageError) {
    await Promise.all(
      claimed.map((event) =>
        completeEvent(supabase, event, {
          succeeded: false,
          error: "email_message_query_failed",
        }),
      ),
    );
    throw new Error(
      `Không thể đọc email đang chờ: ${
        messageError.code ?? "database_error"
      }`,
    );
  }

  const messageById = new Map(
    (messages ?? []).map((row) => [
      row.id as string,
      row as EmailMessageRow,
    ]),
  );
  let sent = 0;
  for (let index = 0; index < claimed.length; index += 5) {
    const batch = claimed.slice(index, index + 5);
    const outcomes = await Promise.all(
      batch.map((event) => processEvent(supabase, event, messageById)),
    );
    sent += outcomes.filter(Boolean).length;
  }

  return {
    generated: typeof dueResult.data === "number" ? dueResult.data : 0,
    claimed: claimed.length,
    sent,
    failed: claimed.length - sent,
  };
}
