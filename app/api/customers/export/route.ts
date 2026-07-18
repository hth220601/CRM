import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { recordAuditEvent } from "@/src/lib/audit/record";
import { isFeatureEnabled } from "@/src/lib/entitlements";
import { hasPermission } from "@/src/lib/permissions";
import {
  hashSensitiveKey,
  consumeRateLimit,
} from "@/src/lib/security/request";
import { sanitizeSpreadsheetCell } from "@/src/lib/import";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import {
  getCustomersForExport,
  type CustomerListFilters,
} from "@/src/server/queries/customers";

function safeUuid(value: string | null) {
  return value &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
    ? value
    : undefined;
}

function csvCell(value: unknown) {
  const text = String(sanitizeSpreadsheetCell(value ?? ""));
  return `"${text.replace(/"/g, '""')}"`;
}

function safeFilePart(value: string) {
  return (
    value
      .normalize("NFKD")
      .replace(/\p{M}+/gu, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "workspace"
  );
}

export async function GET(request: NextRequest) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (!hasPermission(session.context.permissions, "customers.export")) {
    return NextResponse.json(
      { error: "Bạn không có quyền xuất khách hàng." },
      { status: 403 },
    );
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase chưa được cấu hình." },
      { status: 503 },
    );
  }
  let exportsEnabled = false;
  try {
    exportsEnabled = await isFeatureEnabled(
      supabase,
      session.context.organizationId,
      "exports",
    );
  } catch {
    return NextResponse.json(
      { error: "Chưa thể kiểm tra quyền lợi gói dịch vụ." },
      { status: 503 },
    );
  }
  if (!exportsEnabled) {
    return NextResponse.json(
      { error: "Gói hiện tại chưa bao gồm chức năng xuất dữ liệu." },
      { status: 403 },
    );
  }

  const reason = request.nextUrl.searchParams.get("reason")?.trim();
  if (!reason || reason.length < 3) {
    return NextResponse.json(
      { error: "Cần nêu lý do xuất dữ liệu." },
      { status: 400 },
    );
  }
  const format =
    request.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const filters: Omit<CustomerListFilters, "page" | "pageSize"> = {
    search: request.nextUrl.searchParams.get("q") || undefined,
    status: request.nextUrl.searchParams.get("status") || undefined,
    customerTypeId: safeUuid(request.nextUrl.searchParams.get("type")),
    sourceId: safeUuid(request.nextUrl.searchParams.get("source")),
    ownerMembershipId: safeUuid(request.nextUrl.searchParams.get("owner")),
    teamId: safeUuid(request.nextUrl.searchParams.get("team")),
    tagId: safeUuid(request.nextUrl.searchParams.get("tag")),
    province: request.nextUrl.searchParams.get("province") || undefined,
    deleted: request.nextUrl.searchParams.get("deleted") === "true",
    sort: request.nextUrl.searchParams.get("sort") || undefined,
    direction: request.nextUrl.searchParams.get("direction") || undefined,
  };

  try {
    await consumeRateLimit({
      bucket: "export",
      key: await hashSensitiveKey(
        `${session.context.organizationId}:${session.context.userId}:customers`,
      ),
      limit: 10,
      windowSeconds: 60,
    });
    const rows = await getCustomersForExport(session.context, filters);
    const date = new Date().toISOString().slice(0, 10);
    const fileBase = `customers-${safeFilePart(session.context.organizationSlug)}-${date}`;
    const table = rows.map((customer) => [
      customer.code,
      customer.name,
      customer.shortName,
      customer.customerTypeName,
      customer.sourceName,
      customer.taxId,
      customer.phone,
      customer.email,
      customer.website,
      customer.industry,
      customer.province,
      customer.status,
      customer.ownerName,
      customer.teamName,
      customer.tags.map((tag) => tag.name).join("; "),
      customer.totalRevenue,
      customer.totalReceivable,
      customer.lastInteractionAt,
      customer.createdAt,
    ]);
    const headers = [
      "Mã khách hàng",
      "Tên khách hàng",
      "Tên viết tắt",
      "Loại khách hàng",
      "Nguồn",
      "Mã số thuế",
      "Điện thoại",
      "Email",
      "Website",
      "Ngành",
      "Tỉnh / thành phố",
      "Trạng thái",
      "Người phụ trách",
      "Đội phụ trách",
      "Thẻ",
      "Tổng doanh số",
      "Tổng công nợ",
      "Tương tác gần nhất",
      "Ngày tạo",
    ];

    await recordAuditEvent({
      organizationId: session.context.organizationId,
      action: "customer_export",
      entityType: "customer",
      reason,
      metadata: {
        format,
        row_count: rows.length,
        filtered: Object.values(filters).some(Boolean),
      },
    });

    if (format === "csv") {
      const csv = [
        headers.map(csvCell).join(","),
        ...table.map((row) => row.map(csvCell).join(",")),
      ].join("\r\n");
      return new NextResponse(`\uFEFF${csv}`, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${fileBase}.csv"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "BioCRM";
    workbook.created = new Date();
    const worksheet = workbook.addWorksheet("Khách hàng", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    worksheet.addRow(headers);
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF5B6CFF" },
    };
    for (const row of table) {
      worksheet.addRow(row.map((value) => sanitizeSpreadsheetCell(value ?? "")));
    }
    worksheet.columns.forEach((column, index) => {
      column.width = index === 1 ? 36 : index === 7 ? 30 : 20;
    });
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, worksheet.rowCount), column: headers.length },
    };
    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileBase}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Chưa thể xuất dữ liệu khách hàng.",
      },
      { status: 500 },
    );
  }
}
