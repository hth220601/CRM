import { describe, expect, it } from "vitest";

import {
  normalizeSearchQuery,
  normalizeSearchText,
} from "@/src/lib/search-normalizer";

describe("SearchNormalizer", () => {
  it("folds Vietnamese accents, punctuation and whitespace", () => {
    expect(normalizeSearchText("  Bệnh viện Chợ—Rẫy  ")).toBe(
      "benh vien cho-ray",
    );
    expect(normalizeSearchText("Bio–Rad")).toBe("bio-rad");
  });

  it("produces identifier-specific forms without changing display data", () => {
    expect(normalizeSearchQuery(" +84 901 234 567 ")).toMatchObject({
      phone: "0901234567",
      taxCode: "84901234567",
    });
    expect(normalizeSearchQuery("Sales@Example.COM")).toMatchObject({
      email: "sales@example.com",
      text: "sales@example.com",
    });
  });

  it("tokenizes a normalized query", () => {
    expect(normalizeSearchQuery("  bv   Chợ Rẫy ").tokens).toEqual([
      "bv",
      "cho",
      "ray",
    ]);
  });
});
