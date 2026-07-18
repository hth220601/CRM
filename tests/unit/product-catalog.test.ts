import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  productEquivalentSchema,
  productPriceItemSchema,
} from "@/src/lib/validation/product-catalog";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const RELATED_ID = "22222222-2222-4222-8222-222222222222";
const PRICE_LIST_ID = "33333333-3333-4333-8333-333333333333";

describe("product catalog validation", () => {
  it("accepts a fixed-scale price-list item", () => {
    const parsed = productPriceItemSchema.safeParse({
      productId: PRODUCT_ID,
      itemId: "",
      priceListId: PRICE_LIST_ID,
      unitPrice: "125000.2500",
      minimumQuantity: "10.5",
      reason: "Giá áp dụng quý III",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.itemId).toBeUndefined();
      expect(parsed.data.unitPrice).toBe("125000.2500");
    }
  });

  it("rejects negative prices, zero quantity, and excessive precision", () => {
    for (const input of [
      { unitPrice: "-1", minimumQuantity: "1" },
      { unitPrice: "1", minimumQuantity: "0" },
      { unitPrice: "1.00001", minimumQuantity: "1" },
    ]) {
      expect(
        productPriceItemSchema.safeParse({
          productId: PRODUCT_ID,
          priceListId: PRICE_LIST_ID,
          ...input,
        }).success,
      ).toBe(false);
    }
  });

  it("accepts an internal equivalent or an external competitor", () => {
    expect(
      productEquivalentSchema.safeParse({
        productId: PRODUCT_ID,
        equivalentProductId: RELATED_ID,
        relationshipType: "equivalent",
        confidence: "90",
      }).success,
    ).toBe(true);
    expect(
      productEquivalentSchema.safeParse({
        productId: PRODUCT_ID,
        competitorProductName: "Competitor X100",
        competitorBrand: "Lab Co",
        relationshipType: "competitor",
      }).success,
    ).toBe(true);
  });

  it("rejects self-links and empty equivalent relationships", () => {
    expect(
      productEquivalentSchema.safeParse({
        productId: PRODUCT_ID,
        equivalentProductId: PRODUCT_ID,
        relationshipType: "equivalent",
      }).success,
    ).toBe(false);
    expect(
      productEquivalentSchema.safeParse({
        productId: PRODUCT_ID,
        relationshipType: "competitor",
      }).success,
    ).toBe(false);
  });
});

describe("product catalog database contract", () => {
  it("routes catalog writes through tenant-scoped RPCs and locks history", async () => {
    const migration = await readFile(
      "supabase/migrations/202607180033_product_catalog_workflows.sql",
      "utf8",
    );

    expect(migration).toContain(
      "create or replace function public.upsert_product_price_item",
    );
    expect(migration).toContain(
      "create or replace function public.add_product_equivalent",
    );
    expect(migration).toMatch(
      /where i\.organization_id = p_organization_id[\s\S]+and i\.product_id = p_product_id/,
    );
    expect(migration).toContain(
      "revoke insert, update, delete on public.product_price_history from authenticated",
    );
    expect(migration).toContain(
      "after insert or update of sale_price, currency_code on public.products",
    );
    expect(migration).toContain(
      "create or replace function app_private.sync_product_document_attachment",
    );
    expect(migration).toContain(
      "revoke insert, update, delete on public.product_documents from authenticated",
    );
  });
});
