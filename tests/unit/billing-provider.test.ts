// @vitest-environment node

import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BillingProviderError,
  createBillingProvider,
} from "@/src/server/services/billing/provider";

const originalEnvironment = { ...process.env };

function configureStripe() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
    "publishable_test_key_1234567890";
  process.env.NEXT_PUBLIC_APP_URL = "https://crm.example.com";
  process.env.BILLING_ENABLED = "true";
  process.env.BILLING_PROVIDER = "stripe";
  process.env.STRIPE_SECRET_KEY = "sk_test_secret";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
  process.env.STRIPE_PRICE_MAP_JSON =
    '{"starter":"price_starter123","professional":"price_pro456"}';
}

beforeEach(() => {
  configureStripe();
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...originalEnvironment };
});

describe("Stripe billing provider", () => {
  it("creates a tenant-bound subscription checkout session", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = new URLSearchParams(String(init?.body));
      expect(body.get("mode")).toBe("subscription");
      expect(body.get("line_items[0][price]")).toBe("price_starter123");
      expect(body.get("metadata[organization_id]")).toBe(
        "11111111-1111-4111-8111-111111111111",
      );
      expect(body.get("subscription_data[metadata][plan_key]")).toBe(
        "starter",
      );
      return new Response(
        JSON.stringify({
          id: "cs_test_123",
          url: "https://checkout.stripe.com/c/pay/test",
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const provider = createBillingProvider();
    const session = await provider.createCheckoutSession({
      organizationId: "11111111-1111-4111-8111-111111111111",
      planKey: "starter",
      customerEmail: "owner@example.com",
      idempotencyKey: "checkout:test",
    });

    expect(session.id).toBe("cs_test_123");
    expect(session.url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("verifies a current Stripe signature against the exact raw body", () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const rawPayload = JSON.stringify({
      id: "evt_test123",
      type: "customer.subscription.updated",
      created: timestamp,
      data: {
        object: {
          id: "sub_test123",
          metadata: {
            organization_id: "11111111-1111-4111-8111-111111111111",
          },
        },
      },
    });
    const signature = createHmac(
      "sha256",
      process.env.STRIPE_WEBHOOK_SECRET!,
    )
      .update(`${timestamp}.${rawPayload}`)
      .digest("hex");

    const event = createBillingProvider().verifyWebhook(
      rawPayload,
      `t=${timestamp},v1=${signature}`,
    );

    expect(event.id).toBe("evt_test123");
    expect(event.createdAt).toBe(new Date(timestamp * 1000).toISOString());
    expect(event.payloadHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects a modified webhook payload", () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac(
      "sha256",
      process.env.STRIPE_WEBHOOK_SECRET!,
    )
      .update(`${timestamp}.{"safe":true}`)
      .digest("hex");

    expect(() =>
      createBillingProvider().verifyWebhook(
        '{"safe":false}',
        `t=${timestamp},v1=${signature}`,
      ),
    ).toThrow(BillingProviderError);
  });

  it("rejects a signed event without Stripe's creation timestamp", () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const rawPayload = JSON.stringify({
      id: "evt_missing_created",
      type: "invoice.paid",
      data: { object: { id: "in_test" } },
    });
    const signature = createHmac(
      "sha256",
      process.env.STRIPE_WEBHOOK_SECRET!,
    )
      .update(`${timestamp}.${rawPayload}`)
      .digest("hex");

    expect(() =>
      createBillingProvider().verifyWebhook(
        rawPayload,
        `t=${timestamp},v1=${signature}`,
      ),
    ).toThrow(BillingProviderError);
  });

  it("rejects ambiguous duplicate Stripe price mappings", () => {
    process.env.STRIPE_PRICE_MAP_JSON =
      '{"starter":"price_same123","professional":"price_same123"}';
    expect(() => createBillingProvider()).toThrow(
      /STRIPE_PRICE_MAP_JSON/,
    );
  });

  it("rejects provider redirect URLs outside Stripe", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: "cs_test_123",
            url: "https://attacker.example/steal",
          }),
          { status: 200 },
        ),
      ),
    );

    await expect(
      createBillingProvider().createCheckoutSession({
        organizationId: "11111111-1111-4111-8111-111111111111",
        planKey: "starter",
        idempotencyKey: "checkout:test",
      }),
    ).rejects.toMatchObject({ code: "invalid_provider_url" });
  });
});
