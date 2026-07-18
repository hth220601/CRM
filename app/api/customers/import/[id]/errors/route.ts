import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { sanitizeSpreadsheetCell } from "@/src/lib/import";
import { hasPermission } from "@/src/lib/permissions";
import {
  consumeRateLimit,
  hashSensitiveKey,
} from "@/src/lib/security/request";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getCustomerImport } from "@/src/server/services/customer-import";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (!hasPermission(session.context.permissions, "customers.import")) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem lỗi import." },
      { status: 403 },
    );
  }
  const { id } = await params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  ) {
    return NextResponse.json({ error: "Import không hợp lệ." }, { status: 400 });
  }

  try {
    await consumeRateLimit({
      bucket: "export",
      key: await hashSensitiveKey(
        `${session.context.organizationId}:${session.context.userId}:import-errors`,
      ),
      limit: 10,
      windowSeconds: 60,
    });
    const record = await getCustomerImport(session.context, id);
    if (!record) {
      return NextResponse.json({ error: "Không tìm thấy import." }, { status: 404 });
    }
    const rows = record.rows.filter((row) =>
      ["invalid", "duplicate"].includes(row.status),
    );
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "BioCRM";
    const worksheet = workbook.addWorksheet("Dòng lỗi", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    const headers = [
      "Dòng",
      "Trạng thái",
      ...record.sourceColumns,
      "Lỗi",
      "Cảnh báo",
      "Mã hồ sơ trùng",
    ];
    worksheet.addRow(headers);
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE55768" },
    };
    for (const row of rows) {
      worksheet.addRow([
        row.rowNumber,
        row.status,
        ...record.sourceColumns.map((column) =>
          sanitizeSpreadsheetCell(row.rawData[column] ?? ""),
        ),
        row.errors.map((issue) => issue.message).join("; "),
        row.warnings.map((issue) => issue.message).join("; "),
        row.matchedEntityId ?? "",
      ]);
    }
    worksheet.columns.forEach((column, index) => {
      column.width = index < 2 ? 14 : index >= headers.length - 3 ? 42 : 24;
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
        "Content-Disposition": `attachment; filename="customer-import-errors-${id}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Chưa thể tạo file lỗi.",
      },
      { status: 500 },
    );
  }
}
