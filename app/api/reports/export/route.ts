import { NextRequest, NextResponse } from "next/server";
import { recordAuditEvent } from "@/src/lib/audit/record";
import { isFeatureEnabled } from "@/src/lib/entitlements";
import { hasPermission } from "@/src/lib/permissions";
import { consumeRateLimit, hashSensitiveKey } from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getReportDataForExport, type ReportFilterInput } from "@/src/server/queries/reports";
import {
  createReportCsv,
  createReportPdf,
  createReportWorkbook,
} from "@/src/server/services/reports/export";

function safeFilePart(value: string) {
  return value.normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "workspace";
}

function filters(request: NextRequest): ReportFilterInput {
  const value = (key: string) => request.nextUrl.searchParams.get(key) || undefined;
  return {
    range: value("range"), from: value("from"), to: value("to"), dimension: value("dimension"),
    ownerId: value("ownerId"), teamId: value("teamId"), customerId: value("customerId"),
    productId: value("productId"), brandId: value("brandId"), categoryId: value("categoryId"),
    province: value("province"), inactiveDays: value("inactiveDays"),
  };
}

export async function GET(request: NextRequest) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  if (!hasPermission(session.context.permissions, "reports.export")) return NextResponse.json({ error: "Bạn không có quyền xuất báo cáo." }, { status: 403 });
  const reason = request.nextUrl.searchParams.get("reason")?.trim();
  if (!reason || reason.length < 3 || reason.length > 240) return NextResponse.json({ error: "Cần nêu lý do xuất dữ liệu từ 3 đến 240 ký tự." }, { status: 400 });
  const requestedFormat = request.nextUrl.searchParams.get("format");
  const format = requestedFormat === "csv" || requestedFormat === "pdf" ? requestedFormat : "xlsx";
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: "Supabase chưa được cấu hình." }, { status: 503 });

  try {
    const [exportsEnabled, reportsEnabled] = await Promise.all([
      isFeatureEnabled(supabase, session.context.organizationId, "exports"),
      isFeatureEnabled(supabase, session.context.organizationId, "advanced_reports"),
    ]);
    if (!exportsEnabled) return NextResponse.json({ error: "Gói hiện tại chưa bao gồm chức năng xuất dữ liệu." }, { status: 403 });
    if (!reportsEnabled) return NextResponse.json({ error: "Gói hiện tại chưa bao gồm báo cáo nâng cao." }, { status: 403 });
    await consumeRateLimit({
      bucket: "export",
      key: await hashSensitiveKey(`${session.context.organizationId}:${session.context.userId}:reports`),
      limit: 8,
      windowSeconds: 60,
    });
    const data = await getReportDataForExport(session.context, filters(request));
    if (!data.enabled) return NextResponse.json({ error: "Báo cáo nâng cao chưa được bật." }, { status: 403 });
    const generatedAt = new Date();
    const context = {
      organizationName: session.context.organizationName,
      generatedBy: session.context.displayName || session.context.email,
      generatedAt,
    };
    await recordAuditEvent({
      organizationId: session.context.organizationId,
      action: "report_export",
      entityType: "report",
      reason,
      metadata: {
        format,
        from: data.filters.from,
        to: data.filters.to,
        dimension: data.filters.dimension,
        row_count: data.dimensionRows.length,
        filters: Object.fromEntries(Object.entries(data.filters).filter(([, value]) => value !== undefined)),
      },
    });
    const fileBase = `sales-report-${safeFilePart(session.context.organizationSlug)}-${generatedAt.toISOString().slice(0, 10)}`;
    const commonHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
    if (format === "csv") {
      return new NextResponse(createReportCsv(data), {
        headers: { ...commonHeaders, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${fileBase}.csv"` },
      });
    }
    if (format === "pdf") {
      const pdf = await createReportPdf(data, context);
      return new NextResponse(new Uint8Array(pdf), {
        headers: { ...commonHeaders, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${fileBase}.pdf"` },
      });
    }
    const workbook = await createReportWorkbook(data, context);
    return new NextResponse(new Uint8Array(workbook), {
      headers: { ...commonHeaders, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${fileBase}.xlsx"` },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không thể xuất báo cáo.";
    const status = /quá nhanh|too fast/i.test(message) ? 429 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
