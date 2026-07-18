import ExcelJS from "exceljs";
import JSZip from "jszip";
import {
  CUSTOMER_IMPORT_COLUMNS,
  normalizeImportHeader,
  validateImportHeaders,
} from "@/src/lib/import";
import { MAX_IMPORT_ROWS } from "@/src/lib/constants";
import type {
  CustomerImportTargetField,
  ParsedImportFile,
} from "./types";

const EXTENDED_HEADER_ALIASES: Readonly<
  Array<{
    targetField: CustomerImportTargetField;
    aliases: readonly string[];
  }>
> = [
  {
    targetField: "shortName",
    aliases: ["Tên viết tắt", "short_name", "short name"],
  },
  {
    targetField: "customerType",
    aliases: ["Loại khách hàng", "customer_type", "customer type"],
  },
  { targetField: "industry", aliases: ["Ngành nghề", "industry"] },
  { targetField: "source", aliases: ["Nguồn", "source"] },
  { targetField: "status", aliases: ["Trạng thái", "status"] },
  {
    targetField: "estimatedRevenue",
    aliases: ["Doanh thu dự kiến", "estimated_revenue", "estimated revenue"],
  },
  {
    targetField: "employeeCount",
    aliases: ["Số nhân viên", "employee_count", "employee count"],
  },
  {
    targetField: "billingAddress",
    aliases: ["Địa chỉ hóa đơn", "billing_address", "billing address"],
  },
  {
    targetField: "shippingAddress",
    aliases: ["Địa chỉ giao hàng", "shipping_address", "shipping address"],
  },
  { targetField: "country", aliases: ["Quốc gia", "country", "country_code"] },
  {
    targetField: "province",
    aliases: ["Tỉnh/Thành phố", "Tỉnh thành phố", "province"],
  },
  {
    targetField: "district",
    aliases: ["Quận/Huyện", "Quận huyện", "district"],
  },
  { targetField: "ward", aliases: ["Phường/Xã", "Phường xã", "ward"] },
  {
    targetField: "postalCode",
    aliases: ["Mã bưu chính", "postal_code", "postal code"],
  },
  { targetField: "tags", aliases: ["Tags", "Thẻ", "tags"] },
  { targetField: "notes", aliases: ["Ghi chú", "notes"] },
  {
    targetField: "ownerMembershipId",
    aliases: [
      "Mã người phụ trách",
      "owner_membership_id",
      "owner membership id",
    ],
  },
];

const EXTENDED_HEADER_LOOKUP = new Map(
  EXTENDED_HEADER_ALIASES.flatMap((definition) =>
    definition.aliases.map(
      (alias) =>
        [
          normalizeImportHeader(alias),
          definition.targetField,
        ] as const,
    ),
  ),
);

function serializableCellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if ("formula" in value) {
    return { formula: value.formula };
  }
  if ("richText" in value) {
    return value.richText.map((part) => part.text).join("");
  }
  if ("text" in value) return value.text;
  if ("result" in value) return serializableCellValue(value.result as ExcelJS.CellValue);
  return String(value);
}

function headerText(value: ExcelJS.CellValue) {
  const serializable = serializableCellValue(value);
  return typeof serializable === "string" || typeof serializable === "number"
    ? String(serializable).trim()
    : "";
}

function parseCsv(text: string): string[][] {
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
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
      continue;
    }
    if (character === '"') {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

function fromMatrix(
  fileName: string,
  sheetName: string,
  matrix: unknown[][],
): ParsedImportFile {
  const headerValues = matrix[0] ?? [];
  let lastHeaderIndex = headerValues.length - 1;
  while (
    lastHeaderIndex >= 0 &&
    String(headerValues[lastHeaderIndex] ?? "").trim() === ""
  ) {
    lastHeaderIndex -= 1;
  }
  const headers = headerValues
    .slice(0, lastHeaderIndex + 1)
    .map((value) => String(value ?? "").trim());
  if (headers.length === 0 || headers.every((header) => !header)) {
    throw new Error("Tệp import không có hàng tiêu đề.");
  }

  const headerValidation = validateImportHeaders(
    headers,
    CUSTOMER_IMPORT_COLUMNS,
  );
  const usedTargets = new Set<CustomerImportTargetField>(
    headerValidation.mapping.filter(Boolean) as CustomerImportTargetField[],
  );
  const rows = matrix
    .slice(1, MAX_IMPORT_ROWS + 1)
    .map((values, index) => ({
      rowNumber: index + 2,
      rawData: Object.fromEntries(
        headers.map((header, columnIndex) => [
          header || `Cột ${columnIndex + 1}`,
          values[columnIndex] ?? null,
        ]),
      ),
    }))
    .filter(({ rawData }) =>
      Object.values(rawData).some(
        (value) => value !== null && String(value).trim() !== "",
      ),
    );
  if (matrix.length - 1 > MAX_IMPORT_ROWS) {
    throw new Error(`Tệp vượt quá giới hạn ${MAX_IMPORT_ROWS} dòng dữ liệu.`);
  }
  if (rows.length === 0) throw new Error("Tệp import không có dữ liệu.");

  return {
    fileName,
    sheetName,
    headers,
    rows,
    suggestedMappings: headers.map((sourceColumn, index) => {
      const coreTarget =
        (headerValidation.mapping[index] as CustomerImportTargetField | null) ??
        null;
      const extendedTarget = EXTENDED_HEADER_LOOKUP.get(
        normalizeImportHeader(sourceColumn),
      );
      const targetField =
        coreTarget ??
        (extendedTarget && !usedTargets.has(extendedTarget)
          ? extendedTarget
          : null);
      if (targetField) usedTargets.add(targetField);
      return { sourceColumn, targetField };
    }),
    headerIssues: [...headerValidation.issues],
  };
}

function xmlText(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_match, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    );
}

function attribute(value: string, name: string) {
  const match = new RegExp(`${name}=(["'])(.*?)\\1`, "i").exec(value);
  return match?.[2] ? xmlText(match[2]) : "";
}

function columnIndex(reference: string) {
  const letters = /^[A-Z]+/i.exec(reference)?.[0]?.toUpperCase() ?? "";
  let result = 0;
  for (const letter of letters) {
    result = result * 26 + letter.charCodeAt(0) - 64;
  }
  return Math.max(0, result - 1);
}

function textNodes(value: string) {
  return [...value.matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/gi)]
    .map((match) => xmlText(match[1]))
    .join("");
}

async function parseRawOoxml(
  bytes: Buffer<ArrayBufferLike>,
  fileName: string,
): Promise<ParsedImportFile> {
  const zip = await JSZip.loadAsync(bytes);
  const workbookXml = await zip.file("xl/workbook.xml")?.async("string");
  const relsXml = await zip
    .file("xl/_rels/workbook.xml.rels")
    ?.async("string");
  if (!workbookXml || !relsXml) {
    throw new Error("Cấu trúc workbook không hợp lệ.");
  }

  const relationships = new Map<string, string>();
  for (const match of relsXml.matchAll(
    /<(?:\w+:)?Relationship\b([^>]*?)(?:\/>|>[\s\S]*?<\/(?:\w+:)?Relationship>)/gi,
  )) {
    const id = attribute(match[1], "Id");
    let target = attribute(match[1], "Target").replace(/^\/+/, "");
    if (target && !target.startsWith("xl/")) target = `xl/${target}`;
    if (id && target) relationships.set(id, target);
  }

  const sharedStrings: string[] = [];
  const sharedXml = await zip.file("xl/sharedStrings.xml")?.async("string");
  if (sharedXml) {
    for (const match of sharedXml.matchAll(
      /<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/gi,
    )) {
      sharedStrings.push(textNodes(match[1]));
    }
  }

  const sheets: Array<{
    name: string;
    rows: Map<number, unknown[]>;
  }> = [];
  for (const match of workbookXml.matchAll(
    /<(?:\w+:)?sheet\b([^>]*?)(?:\/>|>[\s\S]*?<\/(?:\w+:)?sheet>)/gi,
  )) {
    const name = attribute(match[1], "name") || "Worksheet";
    const relationshipId =
      attribute(match[1], "r:id") || attribute(match[1], "id");
    const target = relationships.get(relationshipId);
    const worksheetXml = target
      ? await zip.file(target)?.async("string")
      : undefined;
    if (!worksheetXml) continue;

    const rows = new Map<number, unknown[]>();
    for (const rowMatch of worksheetXml.matchAll(
      /<(?:\w+:)?row\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/gi,
    )) {
      const rowNumber = Number(attribute(rowMatch[1], "r"));
      if (!Number.isSafeInteger(rowNumber) || rowNumber < 1) continue;
      const values: unknown[] = [];
      for (const cellMatch of rowMatch[2].matchAll(
        /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/gi,
      )) {
        const reference = attribute(cellMatch[1], "r");
        const index = columnIndex(reference);
        const type = attribute(cellMatch[1], "t");
        const body = cellMatch[2] ?? "";
        const formula = /<(?:\w+:)?f\b[^>]*>([\s\S]*?)<\/(?:\w+:)?f>/i.exec(
          body,
        )?.[1];
        if (formula !== undefined) {
          values[index] = { formula: xmlText(formula) };
          continue;
        }
        const rawValue = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/i.exec(
          body,
        )?.[1];
        if (type === "inlineStr") {
          values[index] = textNodes(body);
        } else if (rawValue === undefined) {
          values[index] = null;
        } else if (type === "s") {
          values[index] = sharedStrings[Number(rawValue)] ?? "";
        } else if (type === "str" || type === "e") {
          values[index] = xmlText(rawValue);
        } else if (type === "b") {
          values[index] = rawValue === "1";
        } else {
          const number = Number(rawValue);
          values[index] = Number.isFinite(number)
            ? number
            : xmlText(rawValue);
        }
      }
      rows.set(rowNumber, values);
    }
    sheets.push({ name, rows });
  }

  for (const sheet of sheets) {
    const rowNumbers = [...sheet.rows.keys()].sort((left, right) => left - right);
    const headerRowNumber = rowNumbers
      .filter((rowNumber) => rowNumber <= 20)
      .find((rowNumber) => {
        const headers = (sheet.rows.get(rowNumber) ?? []).map((value) =>
          String(value ?? "").trim(),
        );
        const validation = validateImportHeaders(
          headers,
          CUSTOMER_IMPORT_COLUMNS,
        );
        return (
          validation.mapping.some((key) => key === "customerName") &&
          validation.mapping.filter(Boolean).length >= 2
        );
      });
    if (!headerRowNumber) continue;
    const headers = (sheet.rows.get(headerRowNumber) ?? []).map((value) =>
      String(value ?? "").trim(),
    );
    let dataStartRow = headerRowNumber + 1;
    const technicalValue = String(
      sheet.rows.get(dataStartRow)?.[0] ?? "",
    ).trim();
    if (["name", "customer_name", "customerName"].includes(technicalValue)) {
      dataStartRow += 1;
    }
    const dataRowNumbers = rowNumbers.filter(
      (rowNumber) => rowNumber >= dataStartRow,
    );
    const matrix = [
      headers,
      ...dataRowNumbers.map((rowNumber) => sheet.rows.get(rowNumber) ?? []),
    ];
    const parsed = fromMatrix(fileName, sheet.name, matrix);
    const populatedRowNumbers = dataRowNumbers.filter((rowNumber) =>
      (sheet.rows.get(rowNumber) ?? []).some(
        (value) => value !== null && String(value ?? "").trim() !== "",
      ),
    );
    return {
      ...parsed,
      rows: parsed.rows.map((row, index) => ({
        ...row,
        rowNumber: populatedRowNumbers[index] ?? row.rowNumber,
      })),
    };
  }
  throw new Error(
    "Không tìm thấy worksheet dữ liệu với cột Tên khách hàng.",
  );
}

export async function parseCustomerImportFile(
  file: File,
): Promise<ParsedImportFile> {
  const bytes = await file.arrayBuffer();
  if (file.type === "text/csv" || file.name.toLowerCase().endsWith(".csv")) {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    const matrix = parseCsv(text.replace(/^\uFEFF/, ""));
    return fromMatrix(file.name, "CSV", matrix);
  }

  let workbook = new ExcelJS.Workbook();
  let workbookBytes: Buffer<ArrayBufferLike> = Buffer.from(bytes);
  try {
    await workbook.xlsx.load(
      Uint8Array.from(workbookBytes).buffer as Parameters<
        typeof workbook.xlsx.load
      >[0],
    );
  } catch {
    // Some spreadsheet producers emit the main OOXML namespace with an `x:`
    // prefix. Excel accepts it, while ExcelJS expects unprefixed worksheet
    // elements. Normalize only that namespace and retry.
    const zip = await JSZip.loadAsync(workbookBytes);
    for (const name of Object.keys(zip.files)) {
      if (name.startsWith("xl/tables/")) {
        zip.remove(name);
        continue;
      }
      if (!name.endsWith(".xml") && !name.endsWith(".rels")) continue;
      const entry = zip.file(name);
      if (!entry) continue;
      const xml = await entry.async("string");
      zip.file(
        name,
        xml
          .replace(/^\uFEFF/, "")
          .replace(/<(\/?)x:/g, "<$1")
          .replace(
            /xmlns:x="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/g,
            'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
          )
          .replace(/<tableParts\b[^>]*>[\s\S]*?<\/tableParts>/g, ""),
      );
    }
    workbookBytes = await zip.generateAsync({ type: "nodebuffer" });
    workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      Uint8Array.from(workbookBytes).buffer as Parameters<
        typeof workbook.xlsx.load
      >[0],
    );
  }

  let worksheet: ExcelJS.Worksheet | undefined;
  let headerRowNumber = 0;
  for (const candidateSheet of workbook.worksheets) {
    for (
      let rowNumber = 1;
      rowNumber <= Math.min(candidateSheet.actualRowCount, 20);
      rowNumber += 1
    ) {
      const row = candidateSheet.getRow(rowNumber);
      const values = Array.from({ length: row.cellCount }, (_, index) =>
        headerText(row.getCell(index + 1).value),
      );
      const validation = validateImportHeaders(
        values,
        CUSTOMER_IMPORT_COLUMNS,
      );
      if (
        validation.mapping.some((key) => key === "customerName") &&
        validation.mapping.filter(Boolean).length >= 2
      ) {
        worksheet = candidateSheet;
        headerRowNumber = rowNumber;
        break;
      }
    }
    if (worksheet) break;
  }
  if (!worksheet || headerRowNumber === 0) {
    throw new Error(
      "Không tìm thấy hàng tiêu đề có cột Tên khách hàng trong tệp Excel.",
    );
  }

  const headerRow = worksheet.getRow(headerRowNumber);
  const headers = Array.from({ length: headerRow.cellCount }, (_, index) =>
    headerText(headerRow.getCell(index + 1).value),
  );
  let dataStartRow = headerRowNumber + 1;
  const technicalHeader = worksheet.getRow(dataStartRow);
  const firstTechnicalValue = headerText(technicalHeader.getCell(1).value);
  if (["name", "customer_name", "customerName"].includes(firstTechnicalValue)) {
    dataStartRow += 1;
  }

  const matrix: unknown[][] = [headers];
  for (
    let rowNumber = dataStartRow;
    rowNumber <= worksheet.actualRowCount;
    rowNumber += 1
  ) {
    const row = worksheet.getRow(rowNumber);
    matrix.push(
      Array.from({ length: headers.length }, (_, index) =>
        serializableCellValue(row.getCell(index + 1).value),
      ),
    );
  }
  if (matrix.length - 1 > MAX_IMPORT_ROWS) {
    throw new Error(`Tệp vượt quá giới hạn ${MAX_IMPORT_ROWS} dòng dữ liệu.`);
  }
  try {
    const parsed = fromMatrix(file.name, worksheet.name, matrix);
    return {
      ...parsed,
      rows: parsed.rows.map((row, index) => ({
        ...row,
        rowNumber: dataStartRow + index,
      })),
    };
  } catch {
    return parseRawOoxml(Buffer.from(bytes), file.name);
  }
}
