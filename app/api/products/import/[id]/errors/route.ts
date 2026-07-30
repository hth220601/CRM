import { NextRequest, NextResponse } from "next/server";
import { hasPermission } from "@/src/lib/permissions";
import { neutralizeSpreadsheetFormula } from "@/src/lib/security/content";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getProductImport } from "@/src/server/services/product-import";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const csv = (value: unknown) => {
  const safe = neutralizeSpreadsheetFormula(
    typeof value === "string" ? value : JSON.stringify(value ?? ""),
  );
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await resolveTenantSession();
  if (
    session.status !== "ready" ||
    !hasPermission(session.context.permissions, "import_error_file.download")
  ) {
    return NextResponse.json({ error: "Không có quyền tải file lỗi." }, { status: 403 });
  }
  const { id } = await params;
  const record = await getProductImport(session.context, id);
  if (!record) return NextResponse.json({ error: "Không tìm thấy lô import." }, { status: 404 });
  const supabase = await createServerSupabaseClient();
  if (supabase) {
    await supabase.rpc("audit_import_error_download", {
      p_organization_id: session.context.organizationId,
      p_import_id: id,
    });
  }
  const lines = [
    ["Dòng gốc", "Dữ liệu gốc", "Trường lỗi", "Mã lỗi", "Nội dung lỗi", "Gợi ý xử lý"].map(csv).join(","),
    ...record.rows.flatMap((row) =>
      [...row.errors, ...row.warnings].map((issue) =>
        [
          row.rowNumber,
          row.rawData,
          issue.column ?? "",
          issue.code,
          issue.message,
          issue.severity === "error" ? "Sửa dữ liệu và nhập lại." : "Kiểm tra trước khi xác nhận.",
        ].map(csv).join(","),
      ),
    ),
  ];
  const body = `\uFEFF${lines.join("\r\n")}`;
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="product-import-${id.slice(0, 8)}-errors.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
