import {
  foldVietnameseText,
  normalizeEmail,
  normalizePhone,
  normalizeTaxCode,
  normalizeWebsite,
} from "../duplicates";

export type ImportIssueSeverity = "error" | "warning";

export type ImportIssueCode =
  | "duplicate_header"
  | "duplicate_in_file"
  | "formula_not_allowed"
  | "invalid_email"
  | "invalid_phone"
  | "invalid_tax_code"
  | "invalid_type"
  | "invalid_website"
  | "invalid_price"
  | "invalid_tax_rate"
  | "invalid_status"
  | "duplicate_sku"
  | "existing_sku"
  | "unknown_brand"
  | "unknown_category"
  | "unknown_unit"
  | "price_below_cost"
  | "max_length"
  | "missing_required_header"
  | "missing_required_value"
  | "row_limit_exceeded"
  | "unknown_header";

export interface ImportIssue {
  readonly code: ImportIssueCode;
  readonly message: string;
  readonly severity: ImportIssueSeverity;
  readonly row?: number;
  readonly column?: string;
}

export interface ImportColumnDefinition<Key extends string = string> {
  readonly key: Key;
  readonly label: string;
  readonly aliases?: readonly string[];
  readonly required?: boolean;
}

export interface HeaderValidationResult<Key extends string = string> {
  readonly valid: boolean;
  readonly mapping: readonly (Key | null)[];
  readonly issues: readonly ImportIssue[];
}

export interface CustomerImportData {
  readonly customerCode?: string;
  readonly customerName: string;
  readonly taxCode?: string;
  readonly email?: string;
  readonly phone?: string;
  readonly website?: string;
}

export interface RowValidationResult {
  readonly valid: boolean;
  readonly data?: CustomerImportData;
  readonly issues: readonly ImportIssue[];
}

export interface CustomerImportValidationResult {
  readonly valid: boolean;
  readonly validRows: readonly CustomerImportData[];
  readonly rejectedRowNumbers: readonly number[];
  readonly issues: readonly ImportIssue[];
}

export interface ImportValidationOptions {
  readonly firstDataRowNumber?: number;
  readonly maxRows?: number;
}

type CustomerColumn = keyof CustomerImportData;

export const CUSTOMER_IMPORT_COLUMNS: readonly ImportColumnDefinition<CustomerColumn>[] =
  Object.freeze([
    {
      key: "customerCode",
      label: "Mã khách hàng",
      aliases: ["customer code", "customer_code", "ma khach hang"],
    },
    {
      key: "customerName",
      label: "Tên khách hàng",
      aliases: ["customer name", "customer_name", "ten khach hang"],
      required: true,
    },
    {
      key: "taxCode",
      label: "Mã số thuế",
      aliases: ["tax code", "tax_code", "ma so thue", "mst"],
    },
    {
      key: "email",
      label: "Email",
      aliases: ["e-mail", "email address"],
    },
    {
      key: "phone",
      label: "Điện thoại",
      aliases: ["phone", "phone number", "dien thoai", "so dien thoai"],
    },
    {
      key: "website",
      label: "Website",
      aliases: ["web", "url"],
    },
  ]);

export function normalizeImportHeader(value: string): string {
  return foldVietnameseText(value)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function columnLookup<Key extends string>(
  definitions: readonly ImportColumnDefinition<Key>[],
): ReadonlyMap<string, Key> {
  const lookup = new Map<string, Key>();
  for (const definition of definitions) {
    const aliases = [definition.key, definition.label, ...(definition.aliases ?? [])];
    for (const alias of aliases) {
      const normalized = normalizeImportHeader(alias);
      const existing = lookup.get(normalized);
      if (existing && existing !== definition.key) {
        throw new Error(`Import header alias "${alias}" maps to multiple columns.`);
      }
      lookup.set(normalized, definition.key);
    }
  }
  return lookup;
}

export function validateImportHeaders<Key extends string>(
  headers: readonly string[],
  definitions: readonly ImportColumnDefinition<Key>[],
): HeaderValidationResult<Key> {
  const lookup = columnLookup(definitions);
  const seen = new Set<Key>();
  const issues: ImportIssue[] = [];
  const mapping = headers.map((header, index): Key | null => {
    const key = lookup.get(normalizeImportHeader(header));
    if (!key) {
      issues.push({
        code: "unknown_header",
        message: `Cột "${header}" không được nhận diện và sẽ bị bỏ qua.`,
        severity: "warning",
        column: `#${index + 1}`,
      });
      return null;
    }
    if (seen.has(key)) {
      issues.push({
        code: "duplicate_header",
        message: `Cột "${header}" bị lặp lại.`,
        severity: "error",
        column: key,
      });
      return null;
    }
    seen.add(key);
    return key;
  });

  for (const definition of definitions) {
    if (definition.required && !seen.has(definition.key)) {
      issues.push({
        code: "missing_required_header",
        message: `Thiếu cột bắt buộc "${definition.label}".`,
        severity: "error",
        column: definition.key,
      });
    }
  }

  return Object.freeze({
    valid: !issues.some((issue) => issue.severity === "error"),
    mapping: Object.freeze(mapping),
    issues: Object.freeze(issues),
  });
}

export function isPotentialSpreadsheetFormula(value: string): boolean {
  const candidate = value.replace(/^[\u0000-\u0020\u007f-\u009f]+/, "");
  return /^[=+\-@]/.test(candidate) && !candidate.startsWith("'");
}

export function neutralizeSpreadsheetFormula(value: string): string {
  return isPotentialSpreadsheetFormula(value) ? `'${value}` : value;
}

export function sanitizeSpreadsheetCell<T>(value: T): T | string {
  return typeof value === "string" ? neutralizeSpreadsheetFormula(value) : value;
}

function isFormulaCell(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "formula" in value &&
    typeof (value as { formula?: unknown }).formula === "string"
  );
}

function cellToString(
  value: unknown,
  row: number,
  column: CustomerColumn,
  issues: ImportIssue[],
): string {
  if (value === null || value === undefined) return "";
  if (isFormulaCell(value)) {
    issues.push({
      code: "formula_not_allowed",
      message: "Không chấp nhận công thức trong tệp import.",
      severity: "error",
      row,
      column,
    });
    return "";
  }
  if (typeof value === "string") {
    const isInternationalPhone =
      column === "phone" && /^\s*\+\d[\d\s().-]*$/.test(value);
    if (isPotentialSpreadsheetFormula(value) && !isInternationalPhone) {
      issues.push({
        code: "formula_not_allowed",
        message: "Giá trị có thể được thực thi như công thức spreadsheet.",
        severity: "error",
        row,
        column,
      });
    }
    return value.trim();
  }
  if (
    typeof value === "bigint" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return String(value);
  }

  issues.push({
    code: "invalid_type",
    message: "Kiểu dữ liệu của ô không được hỗ trợ.",
    severity: "error",
    row,
    column,
  });
  return "";
}

function addMaxLengthIssue(
  value: string,
  maximum: number,
  row: number,
  column: CustomerColumn,
  issues: ImportIssue[],
): void {
  if (value.length <= maximum) return;
  issues.push({
    code: "max_length",
    message: `Giá trị vượt quá ${maximum} ký tự.`,
    severity: "error",
    row,
    column,
  });
}

export function validateCustomerImportRow(
  input: Readonly<Partial<Record<CustomerColumn, unknown>>>,
  row = 2,
): RowValidationResult {
  if (!Number.isSafeInteger(row) || row < 1) {
    throw new RangeError("Import row number must be a positive integer.");
  }

  const issues: ImportIssue[] = [];
  const customerCode = cellToString(input.customerCode, row, "customerCode", issues);
  const customerName = cellToString(input.customerName, row, "customerName", issues);
  const rawTaxCode = cellToString(input.taxCode, row, "taxCode", issues);
  const rawEmail = cellToString(input.email, row, "email", issues);
  const rawPhone = cellToString(input.phone, row, "phone", issues);
  const rawWebsite = cellToString(input.website, row, "website", issues);

  addMaxLengthIssue(customerCode, 50, row, "customerCode", issues);
  addMaxLengthIssue(customerName, 255, row, "customerName", issues);
  addMaxLengthIssue(rawTaxCode, 32, row, "taxCode", issues);
  addMaxLengthIssue(rawEmail, 320, row, "email", issues);
  addMaxLengthIssue(rawPhone, 32, row, "phone", issues);
  addMaxLengthIssue(rawWebsite, 2_048, row, "website", issues);

  if (!customerName) {
    issues.push({
      code: "missing_required_value",
      message: "Tên khách hàng là bắt buộc.",
      severity: "error",
      row,
      column: "customerName",
    });
  }

  const taxCode = rawTaxCode ? normalizeTaxCode(rawTaxCode) : "";
  if (taxCode && !/^[A-Z0-9]{5,32}$/.test(taxCode)) {
    issues.push({
      code: "invalid_tax_code",
      message: "Mã số thuế không hợp lệ.",
      severity: "error",
      row,
      column: "taxCode",
    });
  }

  const email = rawEmail ? normalizeEmail(rawEmail) : "";
  if (
    email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email)
  ) {
    issues.push({
      code: "invalid_email",
      message: "Địa chỉ email không hợp lệ.",
      severity: "error",
      row,
      column: "email",
    });
  }

  const phone = rawPhone ? normalizePhone(rawPhone) : "";
  if (phone && !/^\d{8,15}$/.test(phone)) {
    issues.push({
      code: "invalid_phone",
      message: "Số điện thoại phải có từ 8 đến 15 chữ số.",
      severity: "error",
      row,
      column: "phone",
    });
  }

  const website = rawWebsite ? normalizeWebsite(rawWebsite) : "";
  if (rawWebsite) {
    try {
      const url = new URL(
        /^[a-z][a-z\d+.-]*:\/\//i.test(rawWebsite)
          ? rawWebsite
          : `https://${rawWebsite}`,
      );
      if (!["http:", "https:"].includes(url.protocol) || !url.hostname) throw new Error();
    } catch {
      issues.push({
        code: "invalid_website",
        message: "Địa chỉ website không hợp lệ.",
        severity: "error",
        row,
        column: "website",
      });
    }
  }

  if (issues.some((issue) => issue.severity === "error")) {
    return Object.freeze({ valid: false, issues: Object.freeze(issues) });
  }

  const data: CustomerImportData = Object.freeze({
    ...(customerCode ? { customerCode } : {}),
    customerName,
    ...(taxCode ? { taxCode } : {}),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(website ? { website } : {}),
  });

  return Object.freeze({
    valid: true,
    data,
    issues: Object.freeze(issues),
  });
}

function rowDuplicateKeys(row: CustomerImportData): readonly string[] {
  return [
    row.taxCode ? `tax:${row.taxCode}` : "",
    row.email ? `email:${row.email}` : "",
    row.phone ? `phone:${row.phone}` : "",
  ].filter(Boolean);
}

export function validateCustomerImportRows(
  rows: readonly Readonly<Partial<Record<CustomerColumn, unknown>>>[],
  options: ImportValidationOptions = {},
): CustomerImportValidationResult {
  const maximum = options.maxRows ?? 10_000;
  const firstRow = options.firstDataRowNumber ?? 2;
  if (!Number.isSafeInteger(maximum) || maximum < 1) {
    throw new RangeError("Maximum import rows must be a positive integer.");
  }

  const issues: ImportIssue[] = [];
  const validRows: CustomerImportData[] = [];
  const rejectedRows = new Set<number>();
  const seenKeys = new Map<string, number>();

  if (rows.length > maximum) {
    issues.push({
      code: "row_limit_exceeded",
      message: `Tệp import có ${rows.length} dòng, vượt giới hạn ${maximum}.`,
      severity: "error",
    });
    for (let index = maximum; index < rows.length; index += 1) {
      rejectedRows.add(firstRow + index);
    }
  }

  rows.slice(0, maximum).forEach((input, index) => {
    const rowNumber = firstRow + index;
    const result = validateCustomerImportRow(input, rowNumber);
    issues.push(...result.issues);
    if (!result.valid || !result.data) {
      rejectedRows.add(rowNumber);
      return;
    }

    const duplicate = rowDuplicateKeys(result.data)
      .map((key) => ({ key, firstRow: seenKeys.get(key) }))
      .find((entry) => entry.firstRow !== undefined);

    if (duplicate) {
      issues.push({
        code: "duplicate_in_file",
        message: `Dòng trùng dữ liệu định danh với dòng ${duplicate.firstRow}.`,
        severity: "error",
        row: rowNumber,
      });
      rejectedRows.add(rowNumber);
      return;
    }

    for (const key of rowDuplicateKeys(result.data)) seenKeys.set(key, rowNumber);
    validRows.push(result.data);
  });

  return Object.freeze({
    valid: !issues.some((issue) => issue.severity === "error"),
    validRows: Object.freeze(validRows),
    rejectedRowNumbers: Object.freeze(Array.from(rejectedRows)),
    issues: Object.freeze(issues),
  });
}

export function validateCustomerImportTable(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
  options: ImportValidationOptions = {},
): CustomerImportValidationResult {
  const headerResult = validateImportHeaders(headers, CUSTOMER_IMPORT_COLUMNS);
  if (!headerResult.valid) {
    return Object.freeze({
      valid: false,
      validRows: Object.freeze([]),
      rejectedRowNumbers: Object.freeze([]),
      issues: headerResult.issues,
    });
  }

  const mappedRows = rows.map((row) => {
    const record: Partial<Record<CustomerColumn, unknown>> = {};
    headerResult.mapping.forEach((key, index) => {
      if (key) record[key] = row[index];
    });
    return record;
  });
  const result = validateCustomerImportRows(mappedRows, options);

  return Object.freeze({
    ...result,
    valid:
      result.valid &&
      !headerResult.issues.some((issue) => issue.severity === "error"),
    issues: Object.freeze([...headerResult.issues, ...result.issues]),
  });
}
