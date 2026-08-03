import { headers } from "next/headers";
import { logger } from "@/src/lib/logger";

export type AuthTelemetryContext = {
  action: string;
  correlationId: string;
  durationMs?: number;
  errorCode?: string;
  onboardingRequestId?: string;
  organizationId?: string;
  result: "failure" | "started" | "success";
  route: string;
  userId?: string;
};

export async function createAuthRequestContext(route: string, action: string) {
  const requestHeaders = await headers();
  const correlationId =
    requestHeaders.get("x-request-id") ??
    requestHeaders.get("x-vercel-id") ??
    crypto.randomUUID();

  return {
    action,
    correlationId: correlationId.slice(0, 200),
    route,
    startedAt: performance.now(),
  };
}

export function writeAuthTelemetry(context: AuthTelemetryContext) {
  const payload = {
    ...context,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "unknown",
  };

  if (context.result === "failure") logger.warn("auth.flow", payload);
  else logger.info("auth.flow", payload);
}
