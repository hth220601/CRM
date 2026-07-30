import { describe, expect, it } from "vitest";

import {
  normalizeTaxCode,
  parseTaxCode,
  taxCodeValidationMessage,
} from "@/src/lib/tax-code";

describe("TaxCodeNormalizer", () => {
  it("normalizes a primary Vietnamese tax code", () => {
    expect(parseTaxCode("0101234567")).toMatchObject({
      displayValue: "0101234567",
      normalizedValue: "0101234567",
      primaryTaxCode: "0101234567",
      branchSuffix: null,
      type: "primary",
      isValid: true,
    });
  });

  it("trims spaces and normalizes internal separators", () => {
    expect(parseTaxCode("  0101 234 567  ")).toMatchObject({
      displayValue: "0101234567",
      normalizedValue: "0101234567",
      isValid: true,
    });
    expect(normalizeTaxCode("0101-234-567")).toBe("0101234567");
  });

  it("preserves a valid branch relationship", () => {
    expect(parseTaxCode("0101234567—001")).toMatchObject({
      displayValue: "0101234567-001",
      normalizedValue: "0101234567001",
      primaryTaxCode: "0101234567",
      branchSuffix: "001",
      type: "branch",
      isValid: true,
    });
  });

  it("rejects invalid lengths and characters", () => {
    expect(parseTaxCode("01012ABC67")).toMatchObject({
      type: "invalid",
      isValid: false,
    });
    expect(taxCodeValidationMessage("12345")).toContain("10 chữ số");
  });

  it("treats null and blank values as empty", () => {
    expect(parseTaxCode(null)).toMatchObject({
      displayValue: "",
      normalizedValue: "",
      primaryTaxCode: null,
      branchSuffix: null,
      type: "empty",
      isValid: true,
    });
    expect(normalizeTaxCode("   ")).toBe("");
    expect(taxCodeValidationMessage(undefined)).toBeNull();
  });
});
