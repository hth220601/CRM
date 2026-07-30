import { describe, expect, it } from "vitest";
import {
  parseImportDecimal,
  parseImportTaxRate,
  validateProductMappings,
} from "@/src/server/services/product-import";

describe("product import validation", () => {
  it("parses unambiguous Vietnamese and international prices without float math", () => {
    expect(parseImportDecimal("1.500.000", "vi-VN")).toBe("1500000");
    expect(parseImportDecimal("1,500,000", "en-US")).toBe("1500000");
    expect(parseImportDecimal("1500000", "vi-VN")).toBe("1500000");
    expect(parseImportDecimal("1.500,50", "vi-VN")).toBe("1500.50");
    expect(parseImportDecimal("1,500.50", "en-US")).toBe("1500.50");
  });

  it("rejects ambiguous decimal separators instead of guessing", () => {
    expect(parseImportDecimal("1500.50", "vi-VN")).toBeNull();
    expect(parseImportDecimal("1500,50", "en-US")).toBeNull();
    expect(parseImportDecimal("-10", "vi-VN")).toBe("-10");
  });

  it("normalizes supported tax-rate representations", () => {
    expect(parseImportTaxRate("10")).toBe("10");
    expect(parseImportTaxRate("10%")).toBe("10");
    expect(parseImportTaxRate("0.1")).toBe("10");
    expect(parseImportTaxRate("101%")).toBeNull();
  });

  it("requires one SKU and name mapping", () => {
    expect(() =>
      validateProductMappings(
        ["Mã hàng", "Tên hàng"],
        [
          { sourceColumn: "Mã hàng", targetField: "sku" },
          { sourceColumn: "Tên hàng", targetField: "name" },
        ],
      ),
    ).not.toThrow();
    expect(() =>
      validateProductMappings(
        ["Mã hàng"],
        [{ sourceColumn: "Mã hàng", targetField: "sku" }],
      ),
    ).toThrow(/name/);
  });
});
