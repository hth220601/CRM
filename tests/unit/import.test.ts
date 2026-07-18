import { describe, expect, it } from "vitest";

import {
  CUSTOMER_IMPORT_COLUMNS,
  isPotentialSpreadsheetFormula,
  neutralizeSpreadsheetFormula,
  sanitizeSpreadsheetCell,
  validateCustomerImportRow,
  validateCustomerImportRows,
  validateCustomerImportTable,
  validateImportHeaders,
} from "@/src/lib/import";

describe("spreadsheet formula injection", () => {
  it.each([
    "=2+2",
    "+cmd|' /C calc'!A0",
    "-2+3",
    "@SUM(A1:A2)",
    "\t=HYPERLINK(\"https://evil.test\")",
  ])("detects a dangerous cell: %s", (value) => {
    expect(isPotentialSpreadsheetFormula(value)).toBe(true);
    expect(neutralizeSpreadsheetFormula(value)).toBe(`'${value}`);
  });

  it("is idempotent and leaves non-string values unchanged", () => {
    expect(neutralizeSpreadsheetFormula("'=2+2")).toBe("'=2+2");
    expect(sanitizeSpreadsheetCell(42)).toBe(42);
  });
});

describe("customer import headers", () => {
  it("maps Vietnamese and English aliases while warning on unknown columns", () => {
    const result = validateImportHeaders(
      ["Tên khách hàng", "tax_code", "Trường tùy ý"],
      CUSTOMER_IMPORT_COLUMNS,
    );

    expect(result.valid).toBe(true);
    expect(result.mapping).toEqual(["customerName", "taxCode", null]);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "unknown_header", severity: "warning" }),
    );
  });

  it("rejects missing and duplicate required headers", () => {
    const missing = validateImportHeaders(["Email"], CUSTOMER_IMPORT_COLUMNS);
    const duplicate = validateImportHeaders(
      ["Tên khách hàng", "customer_name"],
      CUSTOMER_IMPORT_COLUMNS,
    );

    expect(missing.valid).toBe(false);
    expect(missing.issues).toContainEqual(
      expect.objectContaining({ code: "missing_required_header" }),
    );
    expect(duplicate.valid).toBe(false);
    expect(duplicate.issues).toContainEqual(
      expect.objectContaining({ code: "duplicate_header" }),
    );
  });
});

describe("customer import rows", () => {
  it("normalizes a valid customer row", () => {
    const result = validateCustomerImportRow({
      customerCode: " KH-001 ",
      customerName: " Công ty Đại Á ",
      taxCode: "0101-234-567",
      email: "Sales@Example.COM",
      phone: "+84 912 345 678",
      website: "https://www.example.com/about",
    });

    expect(result.valid).toBe(true);
    expect(result.data).toEqual({
      customerCode: "KH-001",
      customerName: "Công ty Đại Á",
      taxCode: "0101234567",
      email: "sales@example.com",
      phone: "0912345678",
      website: "example.com",
    });
  });

  it("rejects invalid fields and formula-shaped input", () => {
    const result = validateCustomerImportRow(
      {
        customerName: "=HYPERLINK(\"https://evil.test\")",
        email: "not-an-email",
        phone: "123",
      },
      7,
    );

    expect(result.valid).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "formula_not_allowed", row: 7 }),
        expect.objectContaining({ code: "invalid_email", row: 7 }),
        expect.objectContaining({ code: "invalid_phone", row: 7 }),
      ]),
    );
  });

  it("rejects native Excel formula cells even when they have cached results", () => {
    const result = validateCustomerImportRow({
      customerName: { formula: 'HYPERLINK("https://evil.test")', result: "Click" },
    });

    expect(result.valid).toBe(false);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "formula_not_allowed" }),
    );
  });

  it("detects duplicate strong identifiers within the same batch", () => {
    const result = validateCustomerImportRows([
      {
        customerName: "Customer A",
        email: "same@example.test",
      },
      {
        customerName: "Customer B",
        email: "SAME@EXAMPLE.TEST",
      },
    ]);

    expect(result.valid).toBe(false);
    expect(result.validRows).toHaveLength(1);
    expect(result.rejectedRowNumbers).toEqual([3]);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "duplicate_in_file", row: 3 }),
    );
  });

  it("maps a tabular worksheet and enforces row limits", () => {
    const valid = validateCustomerImportTable(
      ["Tên khách hàng", "Email"],
      [["Customer A", "a@example.test"]],
    );
    const tooMany = validateCustomerImportRows(
      [{ customerName: "A" }, { customerName: "B" }],
      { maxRows: 1 },
    );

    expect(valid.validRows[0]).toMatchObject({
      customerName: "Customer A",
      email: "a@example.test",
    });
    expect(tooMany.valid).toBe(false);
    expect(tooMany.rejectedRowNumbers).toEqual([3]);
    expect(tooMany.issues).toContainEqual(
      expect.objectContaining({ code: "row_limit_exceeded" }),
    );
  });
});
