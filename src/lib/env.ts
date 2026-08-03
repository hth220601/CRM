import { z } from "zod";

const publicEnvironmentSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
});

const serverEnvironmentSchema = publicEnvironmentSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  RATE_LIMIT_SECRET: z.string().min(32).optional(),
  AI_ENABLED: z.enum(["true", "false"]).default("false"),
  AI_PROVIDER: z.enum(["rules", "openai", "disabled"]).default("disabled"),
  AI_API_KEY: z.string().min(1).optional(),
  AI_MODEL: z.string().min(1).optional(),
  BILLING_ENABLED: z.enum(["true", "false"]).default("false"),
  BILLING_PROVIDER: z.enum(["stripe", "disabled"]).default("disabled"),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_PRICE_MAP_JSON: z.string().min(2).optional(),
  EMAIL_PROVIDER: z
    .enum(["supabase", "resend", "console", "disabled"])
    .default("supabase"),
  EMAIL_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.email().optional(),
  TAX_LOOKUP_PROVIDER: z.enum(["disabled", "http_json"]).default("disabled"),
  TAX_LOOKUP_API_URL: z.url().optional(),
  TAX_LOOKUP_API_KEY: z.string().min(1).optional(),
  TAX_LOOKUP_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(500)
    .max(15_000)
    .default(5_000),
  TAX_LOOKUP_CACHE_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(2_592_000)
    .default(604_800),
  CRON_SECRET: z.string().min(16).optional(),
  SENTRY_DSN: z.url().optional(),
});

export type PublicEnvironment = z.infer<typeof publicEnvironmentSchema>;
export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;

function rawPublicEnvironment() {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_APP_URL:
      process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  };
}

export function getPublicEnvironment(): PublicEnvironment | null {
  const parsed = publicEnvironmentSchema.safeParse(rawPublicEnvironment());
  return parsed.success ? parsed.data : null;
}

export function getApplicationUrl() {
  const environment = getPublicEnvironment();
  if (!environment) return null;

  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (process.env.VERCEL_ENV === "production" && productionHost) {
    return `https://${productionHost.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  }

  return environment.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
}

export function requirePublicEnvironment(): PublicEnvironment {
  const parsed = publicEnvironmentSchema.safeParse(rawPublicEnvironment());
  if (!parsed.success) {
    throw new Error(
      "Supabase chưa được cấu hình. Hãy thiết lập các biến NEXT_PUBLIC_SUPABASE_*.",
    );
  }
  return parsed.data;
}

export function getServerEnvironment(): ServerEnvironment {
  if (typeof window !== "undefined") {
    throw new Error("Cấu hình server không được đọc từ trình duyệt.");
  }

  const parsed = serverEnvironmentSchema.safeParse({
    ...rawPublicEnvironment(),
    SUPABASE_SERVICE_ROLE_KEY:
      process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY,
    RATE_LIMIT_SECRET: process.env.RATE_LIMIT_SECRET,
    AI_ENABLED: process.env.AI_ENABLED ?? "false",
    AI_PROVIDER: process.env.AI_PROVIDER ?? "disabled",
    AI_API_KEY: process.env.AI_API_KEY,
    AI_MODEL: process.env.AI_MODEL,
    BILLING_ENABLED: process.env.BILLING_ENABLED ?? "false",
    BILLING_PROVIDER: process.env.BILLING_PROVIDER ?? "disabled",
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRICE_MAP_JSON: process.env.STRIPE_PRICE_MAP_JSON,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER ?? "supabase",
    EMAIL_API_KEY: process.env.EMAIL_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    TAX_LOOKUP_PROVIDER: process.env.TAX_LOOKUP_PROVIDER ?? "disabled",
    TAX_LOOKUP_API_URL: process.env.TAX_LOOKUP_API_URL,
    TAX_LOOKUP_API_KEY: process.env.TAX_LOOKUP_API_KEY,
    TAX_LOOKUP_TIMEOUT_MS: process.env.TAX_LOOKUP_TIMEOUT_MS ?? "5000",
    TAX_LOOKUP_CACHE_SECONDS:
      process.env.TAX_LOOKUP_CACHE_SECONDS ?? "604800",
    CRON_SECRET: process.env.CRON_SECRET,
    SENTRY_DSN: process.env.SENTRY_DSN,
  });

  if (!parsed.success) {
    throw new Error(`Cấu hình môi trường không hợp lệ: ${parsed.error.message}`);
  }

  if (
    parsed.data.AI_ENABLED === "true" &&
    parsed.data.AI_PROVIDER === "openai" &&
    !parsed.data.AI_API_KEY
  ) {
    throw new Error("AI_PROVIDER=openai yêu cầu AI_API_KEY.");
  }

  if (
    parsed.data.BILLING_ENABLED === "true" &&
    (!parsed.data.STRIPE_SECRET_KEY ||
      !parsed.data.STRIPE_WEBHOOK_SECRET ||
      !parsed.data.STRIPE_PRICE_MAP_JSON ||
      parsed.data.BILLING_PROVIDER !== "stripe")
  ) {
    throw new Error(
      "Billing được bật nhưng cấu hình Stripe phía server chưa đầy đủ.",
    );
  }

  if (parsed.data.STRIPE_PRICE_MAP_JSON) {
    try {
      const priceMap = JSON.parse(parsed.data.STRIPE_PRICE_MAP_JSON) as unknown;
      if (
        !priceMap ||
        typeof priceMap !== "object" ||
        Array.isArray(priceMap) ||
        new Set(Object.values(priceMap)).size !==
          Object.values(priceMap).length ||
        Object.entries(priceMap).some(
          ([planKey, priceId]) =>
            !/^[a-z][a-z0-9_]{1,63}$/.test(planKey) ||
            typeof priceId !== "string" ||
            !/^price_[A-Za-z0-9]+$/.test(priceId),
        )
      ) {
        throw new Error("invalid Stripe price mapping");
      }
    } catch {
      throw new Error(
        "STRIPE_PRICE_MAP_JSON phải là object JSON ánh xạ plan_key sang price_id Stripe.",
      );
    }
  }

  if (
    parsed.data.EMAIL_PROVIDER === "resend" &&
    (!parsed.data.EMAIL_API_KEY || !parsed.data.EMAIL_FROM)
  ) {
    throw new Error(
      "EMAIL_PROVIDER=resend yêu cầu EMAIL_API_KEY và EMAIL_FROM.",
    );
  }

  if (
    parsed.data.TAX_LOOKUP_PROVIDER === "http_json" &&
    !parsed.data.TAX_LOOKUP_API_URL
  ) {
    throw new Error(
      "TAX_LOOKUP_PROVIDER=http_json yêu cầu TAX_LOOKUP_API_URL.",
    );
  }

  return parsed.data;
}
