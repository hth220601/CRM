"use server";

import { z } from "zod";
import { recordAuditEvent } from "@/src/lib/audit/record";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import {
  consumeRateLimit,
  hashSensitiveKey,
} from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  BillingProviderError,
  createBillingProvider,
} from "@/src/server/services/billing/provider";

export type BillingActionState = ActionResult<{ url: string } | null>;

const planSchema = z.object({
  planKey: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
});

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function authorizeBillingManagement() {
  const session = await resolveTenantSession();
  if (
    session.status !== "ready" ||
    !hasPermission(session.context.permissions, "billing.manage")
  ) {
    return null;
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;
  return { context: session.context, supabase };
}

function providerFailure(error: unknown): BillingActionState {
  return {
    ok: false,
    code:
      error instanceof BillingProviderError &&
      error.code === "billing_disabled"
        ? "CONFIGURATION"
        : "INTERNAL",
    error:
      error instanceof BillingProviderError
        ? error.message
        : "Chưa thể mở cổng thanh toán.",
  };
}

async function applyBillingRateLimit(
  organizationId: string,
  userId: string,
) {
  await consumeRateLimit({
    bucket: "billing",
    key: await hashSensitiveKey(`${organizationId}:${userId}`),
    limit: 8,
    windowSeconds: 60,
  });
}

export async function createCheckoutSessionAction(
  _previous: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const parsed = planSchema.safeParse({
    planKey: text(formData, "planKey"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Gói dịch vụ không hợp lệ.",
    };
  }
  const authorized = await authorizeBillingManagement();
  if (!authorized) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền quản lý thanh toán.",
    };
  }
  const { context, supabase } = authorized;

  const [planResult, subscriptionResult, userResult] = await Promise.all([
    supabase
      .from("plans")
      .select("id")
      .eq("key", parsed.data.planKey)
      .eq("is_active", true)
      .eq("is_public", true)
      .single(),
    supabase
      .from("subscriptions")
      .select("id, provider_customer_id, provider_subscription_id")
      .eq("organization_id", context.organizationId)
      .in("status", ["trialing", "active", "past_due", "paused"])
      .maybeSingle(),
    supabase.auth.getUser(),
  ]);
  if (planResult.error || !planResult.data) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Gói dịch vụ không còn khả dụng.",
    };
  }
  try {
    await applyBillingRateLimit(context.organizationId, context.userId);
    const provider = createBillingProvider();
    const hasManagedSubscription =
      typeof subscriptionResult.data?.provider_subscription_id === "string";
    const providerCustomerId =
      (subscriptionResult.data?.provider_customer_id as string | null) ?? null;
    if (hasManagedSubscription && !providerCustomerId) {
      return {
        ok: false,
        code: "CONFLICT",
        error: "Thuê bao hiện tại thiếu hồ sơ khách hàng Stripe.",
      };
    }
    const session = hasManagedSubscription
      ? await provider.createPortalSession({
          customerId: providerCustomerId!,
          idempotencyKey: `portal:${context.organizationId}:${Math.floor(Date.now() / 60_000)}`,
        })
      : await provider.createCheckoutSession({
          organizationId: context.organizationId,
          planKey: parsed.data.planKey,
          customerId: providerCustomerId,
          customerEmail: userResult.data.user?.email ?? null,
          idempotencyKey: `checkout:${context.organizationId}:${parsed.data.planKey}:${Math.floor(Date.now() / 60_000)}`,
        });
    await recordAuditEvent({
      organizationId: context.organizationId,
      action: "billing_change",
      entityType: "subscription",
      entityId:
        (subscriptionResult.data?.id as string | undefined) ?? null,
      metadata: {
        intent: hasManagedSubscription ? "portal_plan_change" : "checkout",
        planKey: parsed.data.planKey,
        provider: "stripe",
        providerSessionId: session.id,
      },
    });
    return {
      ok: true,
      data: { url: session.url },
      message: "Đang chuyển đến cổng thanh toán bảo mật.",
    };
  } catch (error) {
    return providerFailure(error);
  }
}

export async function createBillingPortalSessionAction(
  _previous: BillingActionState,
): Promise<BillingActionState> {
  void _previous;
  const authorized = await authorizeBillingManagement();
  if (!authorized) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền quản lý thanh toán.",
    };
  }
  const { context, supabase } = authorized;
  const { data: subscription, error } = await supabase
    .from("subscriptions")
    .select("id, provider_customer_id")
    .eq("organization_id", context.organizationId)
    .eq("provider", "stripe")
    .in("status", ["trialing", "active", "past_due", "paused"])
    .maybeSingle();
  if (
    error ||
    !subscription ||
    typeof subscription.provider_customer_id !== "string"
  ) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Workspace chưa có hồ sơ thanh toán Stripe.",
    };
  }
  try {
    await applyBillingRateLimit(context.organizationId, context.userId);
    const session = await createBillingProvider().createPortalSession({
      customerId: subscription.provider_customer_id,
      idempotencyKey: `portal:${context.organizationId}:${Math.floor(Date.now() / 60_000)}`,
    });
    await recordAuditEvent({
      organizationId: context.organizationId,
      action: "billing_change",
      entityType: "subscription",
      entityId: subscription.id as string,
      metadata: {
        intent: "portal",
        provider: "stripe",
        providerSessionId: session.id,
      },
    });
    return {
      ok: true,
      data: { url: session.url },
      message: "Đang mở cổng quản lý thanh toán.",
    };
  } catch (providerError) {
    return providerFailure(providerError);
  }
}
