import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerEnvironment } from "@/src/lib/env";
import { logger } from "@/src/lib/logger";
import { createServiceRoleSupabaseClient } from "@/src/lib/supabase/server";
import { processNotificationQueue } from "@/src/server/services/notifications/processor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isAuthorized(request: Request, cronSecret: string) {
  const authorization = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${cronSecret}`;
  const actualBuffer = Buffer.from(authorization);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

export async function GET(request: Request) {
  let environment;
  try {
    environment = getServerEnvironment();
  } catch (error) {
    logger.error("notifications.configuration_invalid", {
      code: error instanceof Error ? error.name : "unknown_error",
    });
    return NextResponse.json(
      { ok: false, error: "Cấu hình server chưa hoàn chỉnh." },
      { status: 503 },
    );
  }

  if (
    !environment.CRON_SECRET ||
    !isAuthorized(request, environment.CRON_SECRET)
  ) {
    return NextResponse.json(
      { ok: false, error: "Không được phép." },
      { status: 401 },
    );
  }

  try {
    const supabase = createServiceRoleSupabaseClient();
    const result = await processNotificationQueue(supabase);
    logger.info("notifications.job_completed", { ...result });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    logger.error("notifications.job_failed", {
      code: error instanceof Error ? error.name : "unknown_error",
    });
    return NextResponse.json(
      { ok: false, error: "Tác vụ thông báo chưa thể hoàn tất." },
      { status: 500 },
    );
  }
}
