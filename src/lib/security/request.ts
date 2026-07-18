import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { AppError } from "@/src/lib/errors";
import { getServerEnvironment } from "@/src/lib/env";
import { createServiceRoleSupabaseClient } from "@/src/lib/supabase/server";

export async function hashSensitiveKey(value: string) {
  const environment = getServerEnvironment();
  const secret =
    environment.RATE_LIMIT_SECRET ??
    environment.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new AppError(
      "Chưa cấu hình khóa bí mật cho giới hạn yêu cầu.",
      "CONFIGURATION",
      500,
    );
  }
  return createHmac("sha256", secret)
    .update(value.trim().toLowerCase(), "utf8")
    .digest("hex");
}

export async function requestNetworkFingerprint() {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for");
  const clientAddress =
    forwarded?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip") ||
    requestHeaders.get("cf-connecting-ip") ||
    "unknown";
  return hashSensitiveKey(`network:${clientAddress}`);
}

export async function consumeRateLimit({
  bucket,
  key,
  limit,
  windowSeconds,
}: {
  bucket:
    | "auth_signin"
    | "auth_signup"
    | "auth_recovery"
    | "auth_magic"
    | "import"
    | "search"
    | "ai"
    | "export"
    | "billing";
  key: string;
  limit: number;
  windowSeconds: number;
}) {
  const supabase = createServiceRoleSupabaseClient();

  const { data, error } = await supabase.rpc("consume_rate_limit", {
    p_bucket: bucket,
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });

  if (error) {
    throw new AppError(
      "Không thể xác minh giới hạn yêu cầu.",
      "INTERNAL",
      500,
    );
  }

  const allowed =
    typeof data === "boolean"
      ? data
      : Boolean(
          (Array.isArray(data) ? data[0] : data as { allowed?: boolean })
            ?.allowed,
        );

  if (!allowed) {
    throw new AppError(
      "Bạn thao tác quá nhanh. Vui lòng thử lại sau.",
      "RATE_LIMITED",
      429,
    );
  }
}
