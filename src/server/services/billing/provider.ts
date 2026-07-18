import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getServerEnvironment } from "@/src/lib/env";
import { logger } from "@/src/lib/logger";

export class BillingProviderError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "BillingProviderError";
  }
}

export interface CheckoutSessionInput {
  organizationId: string;
  planKey: string;
  customerId?: string | null;
  customerEmail?: string | null;
  idempotencyKey: string;
}

export interface PortalSessionInput {
  customerId: string;
  idempotencyKey: string;
}

export interface BillingSession {
  id: string;
  url: string;
}

export interface VerifiedBillingEvent {
  id: string;
  type: string;
  createdAt: string;
  data: {
    object: Record<string, unknown>;
  };
  payloadHash: string;
}

export interface BillingProvider {
  readonly key: "stripe" | "disabled";
  readonly enabled: boolean;
  readonly configuredPlanKeys: string[];
  createCheckoutSession(
    input: CheckoutSessionInput,
  ): Promise<BillingSession>;
  createPortalSession(input: PortalSessionInput): Promise<BillingSession>;
  verifyWebhook(
    rawPayload: string,
    signatureHeader: string | null,
  ): VerifiedBillingEvent;
}

interface StripeResponse {
  id?: unknown;
  url?: unknown;
  error?: {
    type?: unknown;
    code?: unknown;
  };
}

function safeStripeError(payload: StripeResponse | null, status: number) {
  const code =
    typeof payload?.error?.code === "string"
      ? payload.error.code
      : typeof payload?.error?.type === "string"
        ? payload.error.type
        : `http_${status}`;
  return code.slice(0, 80);
}

class StripeBillingProvider implements BillingProvider {
  readonly key = "stripe" as const;
  readonly enabled = true;
  readonly configuredPlanKeys: string[];

  constructor(
    private readonly secretKey: string,
    private readonly webhookSecret: string,
    private readonly appUrl: string,
    private readonly priceMap: Record<string, string>,
  ) {
    this.configuredPlanKeys = Object.keys(priceMap).sort();
  }

  private async post(
    path: string,
    body: URLSearchParams,
    idempotencyKey: string,
  ): Promise<BillingSession> {
    let response: Response;
    try {
      response = await fetch(`https://api.stripe.com/v1/${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": idempotencyKey.slice(0, 255),
          "User-Agent": "BioCRM/1.0",
        },
        body,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      logger.warn("billing.stripe_unavailable", {
        code: error instanceof Error ? error.name : "network_error",
      });
      throw new BillingProviderError(
        "provider_unavailable",
        "Cổng thanh toán đang tạm thời không phản hồi.",
      );
    }

    const payload = (await response.json().catch(() => null)) as
      | StripeResponse
      | null;
    if (
      !response.ok ||
      typeof payload?.id !== "string" ||
      typeof payload.url !== "string"
    ) {
      const code = safeStripeError(payload, response.status);
      logger.warn("billing.stripe_request_failed", {
        path,
        status: response.status,
        code,
      });
      throw new BillingProviderError(
        code,
        "Stripe chưa thể tạo phiên thanh toán.",
      );
    }

    const url = new URL(payload.url);
    if (
      url.protocol !== "https:" ||
      !["checkout.stripe.com", "billing.stripe.com"].some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
      )
    ) {
      throw new BillingProviderError(
        "invalid_provider_url",
        "Stripe trả về liên kết không hợp lệ.",
      );
    }
    return { id: payload.id, url: url.toString() };
  }

  async createCheckoutSession(
    input: CheckoutSessionInput,
  ): Promise<BillingSession> {
    const priceId = this.priceMap[input.planKey];
    if (!priceId) {
      throw new BillingProviderError(
        "plan_not_configured",
        "Gói này chưa được cấu hình để thanh toán trực tuyến.",
      );
    }

    const body = new URLSearchParams({
      mode: "subscription",
      client_reference_id: input.organizationId,
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      success_url: `${this.appUrl}/app/quan-tri/goi-dich-vu?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${this.appUrl}/app/quan-tri/goi-dich-vu?checkout=cancelled`,
      "metadata[organization_id]": input.organizationId,
      "metadata[plan_key]": input.planKey,
      "subscription_data[metadata][organization_id]":
        input.organizationId,
      "subscription_data[metadata][plan_key]": input.planKey,
      "tax_id_collection[enabled]": "true",
      billing_address_collection: "required",
      allow_promotion_codes: "true",
    });
    if (input.customerId) {
      body.set("customer", input.customerId);
    } else if (input.customerEmail) {
      body.set("customer_email", input.customerEmail);
    }
    return this.post(
      "checkout/sessions",
      body,
      input.idempotencyKey,
    );
  }

  async createPortalSession(
    input: PortalSessionInput,
  ): Promise<BillingSession> {
    return this.post(
      "billing_portal/sessions",
      new URLSearchParams({
        customer: input.customerId,
        return_url: `${this.appUrl}/app/quan-tri/goi-dich-vu`,
        locale: "vi",
      }),
      input.idempotencyKey,
    );
  }

  verifyWebhook(
    rawPayload: string,
    signatureHeader: string | null,
  ): VerifiedBillingEvent {
    if (!signatureHeader) {
      throw new BillingProviderError(
        "missing_signature",
        "Thiếu chữ ký Stripe.",
      );
    }
    const fields = signatureHeader.split(",").reduce(
      (result, part) => {
        const separator = part.indexOf("=");
        if (separator <= 0) return result;
        const key = part.slice(0, separator).trim();
        const value = part.slice(separator + 1).trim();
        if (!result[key]) result[key] = [];
        result[key].push(value);
        return result;
      },
      {} as Record<string, string[]>,
    );
    const timestamp = Number(fields.t?.[0]);
    const signatures = fields.v1 ?? [];
    if (
      !Number.isSafeInteger(timestamp) ||
      Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300 ||
      signatures.length === 0
    ) {
      throw new BillingProviderError(
        "stale_or_invalid_signature",
        "Chữ ký Stripe không còn hợp lệ.",
      );
    }

    const expected = createHmac("sha256", this.webhookSecret)
      .update(`${timestamp}.${rawPayload}`, "utf8")
      .digest();
    const signatureMatches = signatures.some((signature) => {
      if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
      const actual = Buffer.from(signature, "hex");
      return (
        actual.length === expected.length &&
        timingSafeEqual(actual, expected)
      );
    });
    if (!signatureMatches) {
      throw new BillingProviderError(
        "signature_mismatch",
        "Không thể xác thực chữ ký Stripe.",
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawPayload);
    } catch {
      throw new BillingProviderError(
        "invalid_payload",
        "Payload Stripe không phải JSON hợp lệ.",
      );
    }
    if (!parsed || typeof parsed !== "object") {
      throw new BillingProviderError(
        "invalid_event",
        "Sự kiện Stripe không hợp lệ.",
      );
    }
    const event = parsed as Record<string, unknown>;
    const data =
      event.data && typeof event.data === "object"
        ? (event.data as Record<string, unknown>)
        : null;
    if (
      typeof event.id !== "string" ||
      !/^evt_[A-Za-z0-9]+$/.test(event.id) ||
      typeof event.type !== "string" ||
      typeof event.created !== "number" ||
      !Number.isSafeInteger(event.created) ||
      event.created <= 0 ||
      !data?.object ||
      typeof data.object !== "object" ||
      Array.isArray(data.object)
    ) {
      throw new BillingProviderError(
        "invalid_event",
        "Cấu trúc sự kiện Stripe không hợp lệ.",
      );
    }

    return {
      id: event.id,
      type: event.type,
      createdAt: new Date(event.created * 1000).toISOString(),
      data: { object: data.object as Record<string, unknown> },
      payloadHash: createHash("sha256")
        .update(rawPayload, "utf8")
        .digest("hex"),
    };
  }
}

class DisabledBillingProvider implements BillingProvider {
  readonly key = "disabled" as const;
  readonly enabled = false;
  readonly configuredPlanKeys: string[] = [];

  private unavailable(): never {
    throw new BillingProviderError(
      "billing_disabled",
      "Thanh toán trực tuyến chưa được bật cho hệ thống này.",
    );
  }

  async createCheckoutSession(): Promise<BillingSession> {
    return this.unavailable();
  }

  async createPortalSession(): Promise<BillingSession> {
    return this.unavailable();
  }

  verifyWebhook(): VerifiedBillingEvent {
    return this.unavailable();
  }
}

export function createBillingProvider(): BillingProvider {
  const environment = getServerEnvironment();
  if (
    environment.BILLING_ENABLED !== "true" ||
    environment.BILLING_PROVIDER !== "stripe"
  ) {
    return new DisabledBillingProvider();
  }
  const priceMap = JSON.parse(
    environment.STRIPE_PRICE_MAP_JSON!,
  ) as Record<string, string>;
  return new StripeBillingProvider(
    environment.STRIPE_SECRET_KEY!,
    environment.STRIPE_WEBHOOK_SECRET!,
    environment.NEXT_PUBLIC_APP_URL.replace(/\/$/, ""),
    priceMap,
  );
}
