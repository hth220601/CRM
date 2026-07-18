import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerEnvironment } from "@/src/lib/env";
import { logger } from "@/src/lib/logger";

export interface WorkspaceInvitationEmail {
  recipientEmail: string;
  callbackUrl: string;
  organizationName: string;
  inviterName: string;
  expiresAt: string;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: "supabase" | "resend" | "console" | "disabled";
  providerMessageId?: string;
  errorCode?: string;
}

export interface TransactionalEmail {
  recipients: string[];
  subject: string;
  bodyText: string;
  senderName?: string | null;
  idempotencyKey: string;
  attachments?: Array<{
    filename: string;
    contentBase64: string;
  }>;
}

export interface EmailProvider {
  sendWorkspaceInvitation(
    message: WorkspaceInvitationEmail,
  ): Promise<EmailDeliveryResult>;
  sendTransactional(
    message: TransactionalEmail,
  ): Promise<EmailDeliveryResult>;
}

class SupabaseEmailProvider implements EmailProvider {
  constructor(private readonly supabase: SupabaseClient) {}

  async sendWorkspaceInvitation(
    message: WorkspaceInvitationEmail,
  ): Promise<EmailDeliveryResult> {
    const { error } = await this.supabase.auth.signInWithOtp({
      email: message.recipientEmail,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: message.callbackUrl,
        data: {
          invitation_organization: message.organizationName,
          invitation_inviter: message.inviterName,
          invitation_expires_at: message.expiresAt,
        },
      },
    });

    if (error) {
      logger.warn("email.invitation_failed", {
        provider: "supabase",
        code: error.code,
      });
      return { delivered: false, provider: "supabase" };
    }

    return { delivered: true, provider: "supabase" };
  }

  async sendTransactional(): Promise<EmailDeliveryResult> {
    return {
      delivered: false,
      provider: "supabase",
      errorCode: "transactional_email_not_supported",
    };
  }
}

class ConsoleEmailProvider implements EmailProvider {
  async sendWorkspaceInvitation(
    message: WorkspaceInvitationEmail,
  ): Promise<EmailDeliveryResult> {
    // Deliberately omit email address, token and callback URL from logs.
    logger.info("email.invitation_preview", {
      provider: "console",
      organizationName: message.organizationName,
      expiresAt: message.expiresAt,
    });
    return { delivered: false, provider: "console" };
  }

  async sendTransactional(
    message: TransactionalEmail,
  ): Promise<EmailDeliveryResult> {
    // Do not include recipients or business content in application logs.
    logger.info("email.transactional_preview", {
      provider: "console",
      recipientCount: message.recipients.length,
      idempotencyKey: message.idempotencyKey,
      attachmentCount: message.attachments?.length ?? 0,
    });
    return {
      delivered: false,
      provider: "console",
      errorCode: "console_preview_only",
    };
  }
}

class DisabledEmailProvider implements EmailProvider {
  async sendWorkspaceInvitation(): Promise<EmailDeliveryResult> {
    return { delivered: false, provider: "disabled" };
  }

  async sendTransactional(): Promise<EmailDeliveryResult> {
    return {
      delivered: false,
      provider: "disabled",
      errorCode: "email_disabled",
    };
  }
}

class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fromEmail: string,
  ) {}

  async sendWorkspaceInvitation(
    message: WorkspaceInvitationEmail,
  ): Promise<EmailDeliveryResult> {
    return this.sendTransactional({
      recipients: [message.recipientEmail],
      subject: `Lời mời tham gia ${message.organizationName}`,
      bodyText: [
        `${message.inviterName} mời bạn tham gia ${message.organizationName} trên BioCRM.`,
        `Mở lời mời: ${message.callbackUrl}`,
        `Lời mời hết hạn lúc ${message.expiresAt}.`,
      ].join("\n\n"),
      senderName: message.organizationName,
      idempotencyKey: `workspace-invitation:${message.organizationName}:${message.expiresAt}`,
    });
  }

  async sendTransactional(
    message: TransactionalEmail,
  ): Promise<EmailDeliveryResult> {
    const senderName = (message.senderName ?? "BioCRM")
      .replace(/[\r\n<>"]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": message.idempotencyKey.slice(0, 256),
          "User-Agent": "BioCRM/1.0",
        },
        body: JSON.stringify({
          from: `${senderName || "BioCRM"} <${this.fromEmail}>`,
          to: message.recipients,
          subject: message.subject,
          text: message.bodyText,
          attachments: message.attachments?.map((attachment) => ({
            filename: attachment.filename,
            content: attachment.contentBase64,
          })),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const payload = (await response.json().catch(() => null)) as {
        id?: unknown;
        name?: unknown;
      } | null;
      if (!response.ok || typeof payload?.id !== "string") {
        logger.warn("email.resend_failed", {
          status: response.status,
          code:
            typeof payload?.name === "string"
              ? payload.name
              : "provider_error",
        });
        return {
          delivered: false,
          provider: "resend",
          errorCode:
            typeof payload?.name === "string"
              ? payload.name.slice(0, 80)
              : `http_${response.status}`,
        };
      }
      return {
        delivered: true,
        provider: "resend",
        providerMessageId: payload.id,
      };
    } catch (error) {
      logger.warn("email.resend_unavailable", {
        code: error instanceof Error ? error.name : "unknown_error",
      });
      return {
        delivered: false,
        provider: "resend",
        errorCode:
          error instanceof Error ? error.name.slice(0, 80) : "network_error",
      };
    }
  }
}

export function createEmailProvider(supabase: SupabaseClient): EmailProvider {
  const environment = getServerEnvironment();
  switch (environment.EMAIL_PROVIDER) {
    case "supabase":
      return new SupabaseEmailProvider(supabase);
    case "resend":
      return new ResendEmailProvider(
        environment.EMAIL_API_KEY!,
        environment.EMAIL_FROM!,
      );
    case "console":
      return new ConsoleEmailProvider();
    default:
      return new DisabledEmailProvider();
  }
}
