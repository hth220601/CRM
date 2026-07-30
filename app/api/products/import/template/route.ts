import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { hasPermission } from "@/src/lib/permissions";

export async function GET() {
  const session = await resolveTenantSession();
  if (session.status !== "ready" || !hasPermission(session.context.permissions, "product.import")) {
    return NextResponse.json({ error: "Không có quyền tải file mẫu." }, { status: 403 });
  }
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "BioCRM";
  const guide = workbook.addWorksheet("Hướng dẫn");
  guide.columns = [{ header: "Cột", key: "column", width: 28 }, { header: "Bắt buộc", key: "required", width: 12 }, { header: "Định dạng / lưu ý", key: "note", width: 70 }];
  [
    ["SKU", "Có", "Duy nhất trong workspace; chữ hoa, không khoảng trắng."],
    ["Tên sản phẩm", "Có", "Tối đa 240 ký tự."],
    ["Giá vốn / Giá bán", "Không", "Chọn đúng locale ở bước dry-run; không dùng giá âm."],
    ["VAT", "Không", "Chấp nhận 10, 10% hoặc 0.1."],
    ["Hạn sử dụng", "Không", "Số ngày không âm."],
    ["Hãng / Nhóm hàng", "Không", "Có thể tự tạo nếu vai trò có quyền."],
  ].forEach(([column, required, note]) => guide.addRow({ column, required, note }));
  guide.getRow(1).font = { bold: true };
  const sheet = workbook.addWorksheet("Sản phẩm");
  sheet.columns = [
    "SKU", "Tên sản phẩm", "Tên thương mại", "Hãng", "Nhóm hàng", "ĐVT",
    "Giá vốn", "Giá bán", "Tiền tệ", "VAT", "Barcode", "Part number",
    "Quy cách", "Lead time", "Trạng thái kinh doanh", "Ghi chú bán hàng",
  ].map((header) => ({ header, key: header, width: 22 }));
  sheet.addRow({
    SKU: "SP-MAU-001", "Tên sản phẩm": "Sản phẩm minh họa", "Tên thương mại": "Demo Product",
    Hãng: "Hãng minh họa", "Nhóm hàng": "Nhóm minh họa", "ĐVT": "Cái",
    "Giá vốn": 100000, "Giá bán": 125000, "Tiền tệ": "VND", VAT: "10%",
    Barcode: "8930000000001", "Part number": "PART-DEMO-01", "Quy cách": "Hộp 1 cái",
    "Lead time": 7, "Trạng thái kinh doanh": "active", "Ghi chú bán hàng": "Dữ liệu hư cấu, hãy xóa trước khi nhập thật.",
  });
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="biocrm-product-import-template.xlsx"',
      "Cache-Control": "private, no-store",
    },
  });
}
