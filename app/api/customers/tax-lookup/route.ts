import { NextRequest, NextResponse } from "next/server";

import { getServerEnvironment } from "@/src/lib/env";
import { AppError, toSafeError } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import {
  consumeRateLimit,
  hashSensitiveKey,
} from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { parseTaxCode } from "@/src/lib/tax-code";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  createTaxLookupService,
  type TaxLookupCompany,
  type TaxLookupResult,
} from "@/src/server/services/tax-lookup";

export const dynamic = "force-dynamic";

function cachedCompany(value: unknown): TaxLookupCompany | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as TaxLookupCompany)
    : null;
}

export async function GET(request: NextRequest) {
  try {
    const session = await resolveTenantSession();
    if (session.status !== "ready") {
      throw new AppError("Chưa đăng nhập.", "AUTH_REQUIRED", 401);
    }
    if (
      !hasPermission(
        session.context.permissions,
        "customer.tax_lookup.use",
      )
    ) {
      throw new AppError(
        "Bạn không có quyền tra cứu mã số thuế.",
        "FORBIDDEN",
        403,
      );
    }

    const parsed = parseTaxCode(
      request.nextUrl.searchParams.get("taxCode") ?? "",
    );
    if (!parsed.isValid || parsed.type === "empty") {
      throw new AppError(
        "Mã số thuế phải gồm 10 chữ số hoặc 13 chữ số đối với đơn vị phụ thuộc.",
        "VALIDATION",
        400,
      );
    }

    await consumeRateLimit({
      bucket: "search",
      key: await hashSensitiveKey(
        `${session.context.organizationId}:${session.context.userId}:tax-lookup`,
      ),
      limit: 30,
      windowSeconds: 60,
    });

    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      throw new AppError(
        "Supabase chưa được cấu hình.",
        "CONFIGURATION",
        503,
      );
    }
    const service = createTaxLookupService();
    const now = new Date().toISOString();
    const [cacheResult, duplicateResult] = await Promise.all([
      supabase
        .from("tax_lookup_cache")
        .select(
          "provider, lookup_status, response_data, reference_id, expires_at",
        )
        .eq("organization_id", session.context.organizationId)
        .eq("normalized_tax_code", parsed.normalizedValue)
        .eq("provider", service.providerName)
        .gt("expires_at", now)
        .maybeSingle(),
      supabase
        .from("customers")
        .select("id, code, name")
        .eq("organization_id", session.context.organizationId)
        .eq("normalized_tax_code", parsed.normalizedValue)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle(),
    ]);
    if (cacheResult.error || duplicateResult.error) {
      throw new AppError(
        "Không thể kiểm tra dữ liệu tra cứu.",
        "INTERNAL",
        500,
      );
    }

    let result: TaxLookupResult;
    if (cacheResult.data) {
      result = {
        company: cachedCompany(cacheResult.data.response_data),
        fromCache: true,
        message:
          cacheResult.data.lookup_status === "found"
            ? "Đã tìm thấy thông tin doanh nghiệp từ bộ nhớ đệm."
            : "Không tìm thấy thông tin doanh nghiệp. Bạn có thể tiếp tục nhập thủ công.",
        provider: cacheResult.data.provider,
        referenceId: cacheResult.data.reference_id,
        status: cacheResult.data.lookup_status as TaxLookupResult["status"],
      };
    } else {
      result = await service.lookupByTaxCode(parsed.displayValue);
      if (result.status === "found" || result.status === "not_found") {
        const environment = getServerEnvironment();
        const expiresAt = new Date(
          Date.now() + environment.TAX_LOOKUP_CACHE_SECONDS * 1_000,
        ).toISOString();
        const { error: cacheWriteError } = await supabase
          .from("tax_lookup_cache")
          .upsert(
            {
              organization_id: session.context.organizationId,
              normalized_tax_code: parsed.normalizedValue,
              provider: result.provider,
              lookup_status: result.status,
              response_data: result.company,
              reference_id: result.referenceId,
              expires_at: expiresAt,
              created_by: session.context.userId,
              updated_at: now,
            },
            {
              onConflict: "organization_id,normalized_tax_code,provider",
            },
          );
        if (cacheWriteError) {
          // Cache failure must not block manual entry or a successful lookup.
        }
      }
    }

    return NextResponse.json({
      ...result,
      duplicate: duplicateResult.data
        ? {
            id: duplicateResult.data.id,
            code: duplicateResult.data.code,
            name: duplicateResult.data.name,
          }
        : null,
    });
  } catch (error) {
    const safe = toSafeError(error);
    return NextResponse.json(
      { error: safe.message, code: safe.code },
      { status: safe.status },
    );
  }
}
