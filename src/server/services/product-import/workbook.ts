import ExcelJS from "exceljs";
import { MAX_IMPORT_ROWS } from "@/src/lib/constants";
import { normalizeImportHeader } from "@/src/lib/import";
import type {
  ProductImportTargetField,
  ProductSourceSheet,
} from "./types";

const aliases: Record<ProductImportTargetField, string[]> = {
  sku: ["sku", "mã sản phẩm", "ma san pham", "mã hàng", "product code"],
  name: ["tên sản phẩm", "ten san pham", "tên hàng", "product name", "name"],
  tradeName: ["tên thương mại", "trade name"],
  englishName: ["tên tiếng anh", "english name"],
  brandName: ["hãng", "thương hiệu", "brand", "manufacturer"],
  categoryName: ["nhóm hàng", "nhóm sản phẩm", "danh mục", "category"],
  productType: ["loại sản phẩm", "product type"],
  description: ["mô tả", "description"],
  packaging: ["quy cách", "quy cách đóng gói", "package specification", "packaging"],
  unitName: ["đvt", "đơn vị tính", "unit"],
  barcode: ["barcode", "mã vạch"],
  model: ["model", "mẫu"],
  partNumber: ["part number", "mã linh kiện"],
  origin: ["xuất xứ", "origin"],
  storageConditions: ["điều kiện bảo quản", "storage conditions"],
  shelfLifeDays: ["hạn sử dụng", "shelf life days"],
  leadTimeDays: ["lead time", "thời gian giao hàng"],
  costPrice: ["giá vốn", "cost price"],
  salePrice: ["giá bán", "sale price", "selling price"],
  currencyCode: ["tiền tệ", "currency", "currency code"],
  vatRate: ["vat", "thuế suất", "tax rate"],
  businessStatus: ["trạng thái kinh doanh", "status"],
  specifications: ["thông số kỹ thuật", "specifications"],
  salesNotes: ["ghi chú bán hàng", "sales notes"],
  tags: ["tags", "thẻ"],
};

const aliasLookup = new Map(
  Object.entries(aliases).flatMap(([target, names]) =>
    names.map((name) => [
      normalizeImportHeader(name),
      target as ProductImportTargetField,
    ] as const),
  ),
);

function cellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if ("formula" in value) return { formula: value.formula };
  if ("richText" in value) return value.richText.map((item) => item.text).join("");
  if ("text" in value) return value.text;
  if ("result" in value) return cellValue(value.result as ExcelJS.CellValue);
  return String(value);
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else cell += character;
    } else if (character === '"') quoted = true;
    else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += character;
  }
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

function fromMatrix(name: string, matrix: unknown[][]): ProductSourceSheet | null {
  const candidateRows = matrix.slice(0, 20);
  const headerOffset = candidateRows.findIndex((values) => {
    const mapped = values.map((value) =>
      aliasLookup.get(normalizeImportHeader(String(value ?? ""))),
    );
    return mapped.includes("sku") && mapped.includes("name");
  });
  if (headerOffset < 0) return null;
  const rawHeaders = matrix[headerOffset] ?? [];
  let last = rawHeaders.length - 1;
  while (last >= 0 && !String(rawHeaders[last] ?? "").trim()) last -= 1;
  const headers = rawHeaders.slice(0, last + 1).map((value) => String(value ?? "").trim());
  const used = new Set<ProductImportTargetField>();
  const suggestedMappings = headers.map((sourceColumn) => {
    const candidate = aliasLookup.get(normalizeImportHeader(sourceColumn)) ?? null;
    const targetField = candidate && !used.has(candidate) ? candidate : null;
    if (targetField) used.add(targetField);
    return { sourceColumn, targetField };
  });
  const rows = matrix
    .slice(headerOffset + 1, headerOffset + 1 + MAX_IMPORT_ROWS)
    .map((values, index) => ({
      rowNumber: headerOffset + index + 2,
      rawData: Object.fromEntries(
        headers.map((header, column) => [
          header || `Cột ${column + 1}`,
          values[column] ?? null,
        ]),
      ),
    }))
    .filter((row) =>
      Object.values(row.rawData).some((value) => value !== null && String(value).trim()),
    );
  if (!rows.length) return null;
  return { name, headers, rows, suggestedMappings };
}

export async function parseProductImportFile(file: File): Promise<ProductSourceSheet[]> {
  const bytes = await file.arrayBuffer();
  if (file.type === "text/csv" || file.name.toLowerCase().endsWith(".csv")) {
    const sheet = fromMatrix(
      "CSV",
      parseCsv(new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "")),
    );
    if (!sheet) throw new Error("CSV phải có cột SKU và Tên sản phẩm.");
    return [sheet];
  }
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(
      Uint8Array.from(new Uint8Array(bytes)).buffer as Parameters<
        typeof workbook.xlsx.load
      >[0],
    );
  } catch {
    throw new Error("Không thể đọc workbook. Tệp có thể bị hỏng hoặc có mật khẩu.");
  }
  if (workbook.worksheets.length > 50) throw new Error("Workbook có quá nhiều sheet.");
  const sheets = workbook.worksheets.flatMap((worksheet) => {
    const matrix: unknown[][] = [];
    for (let rowNumber = 1; rowNumber <= worksheet.actualRowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      matrix.push(
        Array.from({ length: row.cellCount }, (_, index) =>
          cellValue(row.getCell(index + 1).value),
        ),
      );
    }
    const sheet = fromMatrix(worksheet.name, matrix);
    return sheet ? [sheet] : [];
  });
  if (!sheets.length) {
    throw new Error("Không tìm thấy sheet có cột SKU và Tên sản phẩm.");
  }
  return sheets;
}
