import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerEnvironment } from "@/src/lib/env";
import type { VerifiedBillingEvent } from "@/src/server/services/billing/provider";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function stringValue(
  object: Record<string, unknown>,
  key: string,
): string | null {
  return typeof object[key] === "string" ? (object[key] as string) : null;
}

function metadataOf(object: Record<string, unknown>) {
  const metadata = object.metadata;
  return metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>)
    : {};
}

function epochToIso(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    return null;
  }
  return new Date(value * 1000).toISOString();
}

function subscriptionPeriod(object: Record<string, unknown>) {
  let start = epochToIso(object.current_period_start);
  let end = epochToIso(object.current_period_end);
  if (start || end) return { start, end };
  const items =
    object.items && typeof object.items === "object"
      ? (object.items as Record<string, unknown>)
      : null;
  const data = Array.isArray(items?.data) ? items.data : [];
  const first =
    data[0] && typeof data[0] === "object"
      ? (data[0] as Record<string, unknown>)
      : null;
  start = epochToIso(first?.current_period_start);
  end = epochToIso(first?.current_period_end);
  return { start, end };
}

function stripeStatus(value: unknown) {
  switch (value) {
    case "trialing":
      return "trialing";
    case "active":
      return "active";
    case "past_due":
    case "unpaid":
    case "incomplete":
      return "past_due";
    case "paused":
      return "paused";
    case "canceled":
      return "cancelled";
    case "incomplete_expired":
      return "expired";
    default:
      return null;
  }
}

function organizationStatus(subscriptionStatus: string) {
  if (subscriptionStatus === "trialing") return "trial";
  if (subscriptionStatus === "active") return "active";
  return "past_due";
}

function priceIdOf(object: Record<string, unknown>): string | null {
  const items =
    object.items && typeof object.items === "object"
      ? (object.items as Record<string, unknown>)
      : null;
  const data = Array.isArray(items?.data) ? items.data : [];
  if (data.length !== 1) return null;
  const first =
    data[0] && typeof data[0] === "object"
      ? (data[0] as Record<string, unknown>)
      : null;
  if (
    typeof first?.quantity === "number" &&
    first.quantity !== 1
  ) {
    return null;
  }
  const price =
    first?.price && typeof first.price === "object"
      ? (first.price as Record<string, unknown>)
      : null;
  return typeof price?.id === "string" ? price.id : null;
}

function planKeyFromObject(object: Record<string, unknown>) {
  const priceId = priceIdOf(object);
  if (!priceId) return null;
  const environment = getServerEnvironment();
  const priceMap = environment.STRIPE_PRICE_MAP_JSON
    ? (JSON.parse(environment.STRIPE_PRICE_MAP_JSON) as Record<string, string>)
    : {};
  return (
    Object.entries(priceMap).find(([, value]) => value === priceId)?.[0] ??
    null
  );
}

async function findSubscription(
  supabase: SupabaseClient,
  organizationId: string | null,
  providerSubscriptionId: string | null,
) {
  if (providerSubscriptionId) {
    const result = await supabase
      .from("subscriptions")
      .select("id, organization_id, plan_id, metadata, provider_subscription_id")
      .eq("provider", "stripe")
      .eq("provider_subscription_id", providerSubscriptionId)
      .maybeSingle();
    if (result.error) throw new Error(result.error.message);
    if (result.data) return result.data;
  }
  if (!organizationId) return null;
  const current = await supabase
    .from("subscriptions")
    .select("id, organization_id, plan_id, metadata, provider_subscription_id")
    .eq("organization_id", organizationId)
    .in("status", ["trialing", "active", "past_due", "paused"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (current.error) throw new Error(current.error.message);
  if (current.data) return current.data;
  const latest = await supabase
    .from("subscriptions")
    .select("id, organization_id, plan_id, metadata, provider_subscription_id")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latest.error) throw new Error(latest.error.message);
  return latest.data;
}

async function resolveOrganizationId(
  supabase: SupabaseClient,
  object: Record<string, unknown>,
  providerSubscriptionId: string | null,
) {
  const metadata = metadataOf(object);
  const candidate =
    typeof metadata.organization_id === "string"
      ? metadata.organization_id
      : stringValue(object, "client_reference_id");
  if (candidate && UUID_PATTERN.test(candidate)) return candidate;
  const subscription = await findSubscription(
    supabase,
    null,
    providerSubscriptionId,
  );
  return typeof subscription?.organization_id === "string"
    ? subscription.organization_id
    : null;
}

async function planIdForKey(
  supabase: SupabaseClient,
  planKey: string | null,
) {
  if (!planKey) return null;
  const { data, error } = await supabase
    .from("plans")
    .select("id")
    .eq("key", planKey)
    .eq("is_active", true)
    .single();
  if (error || !data) {
    throw new Error("Stripe event references an unknown plan.");
  }
  return data.id as string;
}

async function updateOrganizationStatus(
  supabase: SupabaseClient,
  organizationId: string,
  subscriptionStatus: string,
) {
  const { error } = await supabase
    .from("organizations")
    .update({ status: organizationStatus(subscriptionStatus) })
    .eq("id", organizationId)
    .in("status", ["trial", "active", "past_due"]);
  if (error) throw new Error(error.message);
}

async function processCheckout(
  supabase: SupabaseClient,
  object: Record<string, unknown>,
  event: VerifiedBillingEvent,
) {
  const providerSubscriptionId = stringValue(object, "subscription");
  if (!providerSubscriptionId?.startsWith("sub_")) {
    throw new Error("Checkout session subscription ID is invalid.");
  }
  const organizationId = await resolveOrganizationId(
    supabase,
    object,
    providerSubscriptionId,
  );
  if (!organizationId) {
    throw new Error("Checkout session does not identify an organization.");
  }
  const existing = await findSubscription(
    supabase,
    organizationId,
    providerSubscriptionId,
  );
  if (!existing) throw new Error("Organization subscription was not found.");
  if (
    typeof existing.provider_subscription_id === "string" &&
    existing.provider_subscription_id !== providerSubscriptionId
  ) {
    throw new Error("Organization already has a different Stripe subscription.");
  }
  const metadata =
    existing.metadata &&
    typeof existing.metadata === "object" &&
    !Array.isArray(existing.metadata)
      ? (existing.metadata as Record<string, unknown>)
      : {};
  const { error } = await supabase
    .from("subscriptions")
    .update({
      provider: "stripe",
      provider_customer_id: stringValue(object, "customer"),
      provider_subscription_id: providerSubscriptionId,
      last_provider_event_created_at: event.createdAt,
      last_provider_event_id: event.id,
      metadata: {
        ...metadata,
        checkout_session_id: stringValue(object, "id"),
      },
    })
    .eq("id", existing.id as string)
    .eq("organization_id", organizationId);
  if (error) throw new Error(error.message);
  return organizationId;
}

async function processSubscription(
  supabase: SupabaseClient,
  object: Record<string, unknown>,
  event: VerifiedBillingEvent,
) {
  const providerSubscriptionId = stringValue(object, "id");
  if (!providerSubscriptionId?.startsWith("sub_")) {
    throw new Error("Stripe subscription ID is invalid.");
  }
  const organizationId = await resolveOrganizationId(
    supabase,
    object,
    providerSubscriptionId,
  );
  if (!organizationId) {
    throw new Error("Subscription event does not identify an organization.");
  }
  const existing = await findSubscription(
    supabase,
    organizationId,
    providerSubscriptionId,
  );
  if (
    existing &&
    typeof existing.provider_subscription_id === "string" &&
    existing.provider_subscription_id !== providerSubscriptionId
  ) {
    throw new Error("Organization already has a different Stripe subscription.");
  }
  const priceId = priceIdOf(object);
  const planKey = planKeyFromObject(object);
  if (!priceId || !planKey) {
    throw new Error("Stripe subscription must contain exactly one configured price.");
  }
  const planId = await planIdForKey(supabase, planKey);
  if (!planId) throw new Error("Subscription plan was not found.");
  const status = stripeStatus(object.status);
  if (!status) throw new Error("Stripe subscription status is unsupported.");
  const period = subscriptionPeriod(object);
  const metadata = {
    ...(existing?.metadata &&
    typeof existing.metadata === "object" &&
    !Array.isArray(existing.metadata)
      ? (existing.metadata as Record<string, unknown>)
      : {}),
    stripe_price_id: priceId,
  };
  const values = {
    organization_id: organizationId,
    plan_id: planId,
    provider: "stripe",
    provider_customer_id: stringValue(object, "customer"),
    provider_subscription_id: providerSubscriptionId,
    status,
    current_period_start: period.start,
    current_period_end: period.end,
    trial_ends_at: epochToIso(object.trial_end),
    cancel_at_period_end: Boolean(object.cancel_at_period_end),
    last_provider_event_created_at: event.createdAt,
    last_provider_event_id: event.id,
    cancelled_at:
      status === "cancelled"
        ? epochToIso(object.canceled_at) ?? new Date().toISOString()
        : null,
    metadata,
  };
  const result = existing
    ? await supabase
        .from("subscriptions")
        .update(values)
        .eq("id", existing.id as string)
        .eq("organization_id", organizationId)
    : await supabase.from("subscriptions").insert(values);
  if (result.error) throw new Error(result.error.message);
  await updateOrganizationStatus(supabase, organizationId, status);
  return organizationId;
}

function invoiceSubscriptionId(object: Record<string, unknown>) {
  const direct = stringValue(object, "subscription");
  if (direct) return direct;
  const parent =
    object.parent && typeof object.parent === "object"
      ? (object.parent as Record<string, unknown>)
      : null;
  const details =
    parent?.subscription_details &&
    typeof parent.subscription_details === "object"
      ? (parent.subscription_details as Record<string, unknown>)
      : null;
  return typeof details?.subscription === "string"
    ? details.subscription
    : null;
}

async function processInvoice(
  supabase: SupabaseClient,
  object: Record<string, unknown>,
  status: "active" | "past_due",
  event: VerifiedBillingEvent,
) {
  const providerSubscriptionId = invoiceSubscriptionId(object);
  if (!providerSubscriptionId) return null;
  const existing = await findSubscription(
    supabase,
    null,
    providerSubscriptionId,
  );
  if (!existing) return null;
  const organizationId = existing.organization_id as string;
  const { error } = await supabase
    .from("subscriptions")
    .update({
      status,
      last_provider_event_created_at: event.createdAt,
      last_provider_event_id: event.id,
    })
    .eq("id", existing.id as string)
    .eq("organization_id", organizationId);
  if (error) throw new Error(error.message);
  await updateOrganizationStatus(supabase, organizationId, status);
  return organizationId;
}

export async function processBillingEvent(
  supabase: SupabaseClient,
  event: VerifiedBillingEvent,
): Promise<string | null> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      return processCheckout(supabase, event.data.object, event);
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return processSubscription(supabase, event.data.object, event);
    case "invoice.payment_failed":
      return processInvoice(supabase, event.data.object, "past_due", event);
    case "invoice.paid":
      return processInvoice(supabase, event.data.object, "active", event);
    default:
      return null;
  }
}
