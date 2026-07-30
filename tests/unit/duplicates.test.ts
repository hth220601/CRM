import { describe, expect, it } from "vitest";

import {
  customerDuplicateKeys,
  duplicateTextSimilarity,
  normalizeCustomerName,
  normalizeEmail,
  normalizePhone,
  normalizeTaxCode,
  normalizeWebsite,
  scoreCustomerDuplicate,
} from "@/src/lib/duplicates";

describe("duplicate normalization", () => {
  it("folds Vietnamese diacritics and punctuation consistently", () => {
    expect(normalizeCustomerName("  CÔNG TY ĐẠI Á—Việt Nam  ")).toBe(
      "cong ty dai a viet nam",
    );
  });

  it("normalizes identifiers without losing deterministic matching", () => {
    expect(normalizeEmail(" Sales@Example.COM ")).toBe("sales@example.com");
    expect(normalizePhone("+84 912 345 678")).toBe("0912345678");
    expect(normalizePhone("0084-912-345-678")).toBe("0912345678");
    expect(normalizeTaxCode(" 0101-234-567 ")).toBe("0101234567");
    expect(normalizeWebsite("HTTPS://www.Example.com/path?q=1")).toBe(
      "example.com",
    );
  });

  it("builds namespaced blocking keys", () => {
    expect(
      customerDuplicateKeys({
        name: "Công ty Đại Á",
        taxCode: "0101-234-567",
        email: "Sales@Example.com",
      }),
    ).toEqual([
      "tax:0101234567",
      "email:sales@example.com",
      "name:cong ty dai a",
    ]);
  });

  it("scores near-equivalent normalized names", () => {
    expect(
      duplicateTextSimilarity("Công ty TNHH Thiết bị Việt", "Cong ty TNHH Thiet bi Viet"),
    ).toBe(100);
    expect(
      duplicateTextSimilarity("Công ty Thiết bị Việt", "Thiết bị Việt Nam"),
    ).toBeGreaterThan(50);
  });
});

describe("duplicate scoring", () => {
  it("marks matching tax code and name as exact", () => {
    const result = scoreCustomerDuplicate(
      {
        name: "Công ty TNHH Đại Á",
        taxCode: "0101234567",
        phone: "+84 912 345 678",
      },
      {
        name: "CONG TY TNHH DAI A",
        taxCode: "010-123-4567",
        phone: "0912345678",
      },
    );

    expect(result.confidence).toBe("exact");
    expect(result.score).toBe(100);
    expect(result.matchedFields).toEqual(
      expect.arrayContaining(["taxCode", "phone", "name"]),
    );
  });

  it("requires review when strong non-tax identifiers agree", () => {
    const result = scoreCustomerDuplicate(
      {
        name: "Nova Distribution",
        email: "hello@nova.test",
        phone: "0900000000",
      },
      {
        name: "Nova Distribution Vietnam",
        email: "HELLO@NOVA.TEST",
        phone: "0900000000",
      },
    );

    expect(["likely", "exact"]).toContain(result.confidence);
    expect(result.score).toBeGreaterThanOrEqual(65);
  });

  it("caps confidence when two present tax codes conflict", () => {
    const result = scoreCustomerDuplicate(
      {
        name: "Same Company",
        taxCode: "0101234567",
        email: "same@example.test",
      },
      {
        name: "Same Company",
        taxCode: "9999999999",
        email: "same@example.test",
      },
    );

    expect(result.conflictingFields).toContain("taxCode");
    expect(result.score).toBeLessThanOrEqual(44);
    expect(result.confidence).not.toBe("exact");
    expect(result.confidence).not.toBe("likely");
  });

  it("flags the same primary tax code with different branch suffixes", () => {
    const result = scoreCustomerDuplicate(
      {
        name: "Công ty Bio Việt Nam - Chi nhánh Hà Nội",
        taxCode: "0101234567-001",
      },
      {
        name: "Công ty Bio Việt Nam - Chi nhánh Đà Nẵng",
        taxCode: "0101234567-002",
      },
    );

    expect(result.matchedFields).toContain("primaryTaxCode");
    expect(result.conflictingFields).not.toContain("taxCode");
    expect(result.score).toBeGreaterThanOrEqual(45);
    expect(result.confidence).not.toBe("none");
  });

  it("uses short, trading and address names as supporting signals", () => {
    const result = scoreCustomerDuplicate(
      {
        name: "Bio Việt Nam Holdings",
        shortName: "BIO VN",
        tradingName: "Bio Vietnam",
        address: "12 Nguyễn Huệ, Quận 1",
      },
      {
        name: "Bio Viet Nam Holding",
        shortName: "BIO VN",
        tradingName: "Bio Vietnam",
        address: "12 Nguyen Hue, Quan 1",
      },
    );

    expect(result.matchedFields).toEqual(
      expect.arrayContaining(["shortName", "tradingName", "address"]),
    );
    expect(result.score).toBeGreaterThanOrEqual(65);
  });
});
