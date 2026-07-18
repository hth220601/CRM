import { describe, expect, it } from "vitest";
import {
  calculateCommercialLine,
  calculateQuotationTotals,
  decimalString,
  parseDecimal,
} from "@/src/lib/commercial/money";

describe("commercial fixed-scale decimals", () => {
  it("parses and formats four-decimal database precision without float drift", () => {
    expect(parseDecimal("0.0001")).toBe(1n);
    expect(parseDecimal("123.4500")).toBe(1_234_500n);
    expect(decimalString(parseDecimal("123.4500"))).toBe("123.45");
    expect(() => parseDecimal("1.00001")).toThrow(/thập phân/i);
  });

  it("rounds multiplication, percentage discount, and VAT at line precision", () => {
    expect(
      calculateCommercialLine({
        quantity: "3",
        unitPrice: "10.005",
        discountType: "percentage",
        discountValue: "10",
        vatRate: "8",
      }),
    ).toEqual({
      baseAmount: "30.015",
      discountAmount: "3.0015",
      netAmount: "27.0135",
      taxAmount: "2.1611",
      grossAmount: "29.1746",
    });
  });

  it("supports exact amount discounts", () => {
    expect(
      calculateCommercialLine({
        quantity: "2",
        unitPrice: "100",
        discountType: "amount",
        discountValue: "12.3456",
        vatRate: "10",
      }),
    ).toMatchObject({
      baseAmount: "200",
      discountAmount: "12.3456",
      netAmount: "187.6544",
      taxAmount: "18.7654",
      grossAmount: "206.4198",
    });
  });

  it("sums quote totals from rounded line values plus shipping", () => {
    const totals = calculateQuotationTotals(
      [
        {
          quantity: "2",
          unitPrice: "100",
          discountType: "percentage",
          discountValue: "10",
          vatRate: "8",
        },
        {
          quantity: "1",
          unitPrice: "50",
          discountType: null,
          discountValue: "0",
          vatRate: "10",
        },
      ],
      "5",
    );
    expect(totals).toMatchObject({
      subtotal: "250",
      discountTotal: "20",
      taxTotal: "19.4",
      grandTotal: "254.4",
    });
  });

  it("rejects percentage discounts over 100 and amount discounts over base", () => {
    expect(() =>
      calculateCommercialLine({
        quantity: "1",
        unitPrice: "100",
        discountType: "percentage",
        discountValue: "100.0001",
      }),
    ).toThrow(/100/);
    expect(() =>
      calculateCommercialLine({
        quantity: "1",
        unitPrice: "100",
        discountType: "amount",
        discountValue: "100.0001",
      }),
    ).toThrow(/vượt quá/i);
  });
});
