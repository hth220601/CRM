import { describe, expect, it } from "vitest";

import {
  addMoney,
  calculateDiscount,
  calculateOrderTotals,
  calculateQuoteTotals,
  calculateVat,
  money,
  moneyToDecimal,
  multiplyMoney,
  percentageToBasisPoints,
} from "@/src/lib/money";

describe("money", () => {
  it("adds decimal currency amounts without IEEE-754 drift", () => {
    const result = addMoney(money("0.10", "USD"), money("0.20", "USD"));

    expect(result.minorUnits).toBe(30n);
    expect(moneyToDecimal(result)).toBe("0.30");
  });

  it("rejects precision loss unless an explicit rounding rule is supplied", () => {
    expect(() => money("100.5", "VND")).toThrow(/precision/i);
    expect(
      money("100.5", "VND", { rounding: "half-up" }).minorUnits,
    ).toBe(101n);
    expect(
      money("100.5", "VND", { rounding: "half-even" }).minorUnits,
    ).toBe(100n);
  });

  it("rounds multiplication only at the target currency scale", () => {
    expect(multiplyMoney(money("999", "VND"), "1.5").minorUnits).toBe(1_499n);
    expect(multiplyMoney(money("10.01", "USD"), "3").minorUnits).toBe(3_003n);
  });

  it("does not allow arithmetic across currencies", () => {
    expect(() =>
      addMoney(money("1.00", "USD"), money("1.00", "EUR")),
    ).toThrow(/same currency/i);
  });
});

describe("VAT and discounts", () => {
  it("converts human percentages to integer basis points", () => {
    expect(percentageToBasisPoints("8")).toBe(800n);
    expect(percentageToBasisPoints("10.25")).toBe(1_025n);
    expect(() => percentageToBasisPoints("10.001")).toThrow(/two decimal/i);
  });

  it("calculates percentage discounts and VAT using exact minor units", () => {
    const subtotal = money("1000000", "VND");
    const discount = calculateDiscount(subtotal, {
      type: "percentage",
      basisPoints: 1_000,
    });
    const net = money("900000", "VND");
    const vat = calculateVat(net, 800);

    expect(discount.minorUnits).toBe(100_000n);
    expect(vat.minorUnits).toBe(72_000n);
  });

  it("caps a fixed discount at the subtotal", () => {
    const discount = calculateDiscount(money("100", "VND"), {
      type: "fixed",
      amount: money("150", "VND"),
    });
    expect(discount.minorUnits).toBe(100n);
  });
});

describe("quote and order totals", () => {
  const lines = [
    {
      quantity: "2",
      unitPrice: money("100000", "VND"),
      discount: {
        type: "percentage" as const,
        basisPoints: 1_000,
      },
      vatBasisPoints: 800,
    },
    {
      quantity: "1",
      unitPrice: money("50000", "VND"),
      vatBasisPoints: 1_000,
    },
  ];

  it("calculates a quote from rounded line-level values", () => {
    const totals = calculateQuoteTotals(lines);

    expect(totals.lines[0]).toMatchObject({
      quantity: "2",
      subtotal: expect.objectContaining({ minorUnits: 200_000n }),
      discount: expect.objectContaining({ minorUnits: 20_000n }),
      net: expect.objectContaining({ minorUnits: 180_000n }),
      vat: expect.objectContaining({ minorUnits: 14_400n }),
      total: expect.objectContaining({ minorUnits: 194_400n }),
    });
    expect(totals.subtotal.minorUnits).toBe(250_000n);
    expect(totals.discount.minorUnits).toBe(20_000n);
    expect(totals.net.minorUnits).toBe(230_000n);
    expect(totals.vat.minorUnits).toBe(19_400n);
    expect(totals.total.minorUnits).toBe(249_400n);
  });

  it("uses the same audited calculation path for orders", () => {
    const quote = calculateQuoteTotals(lines);
    const order = calculateOrderTotals(lines);

    expect(order).toEqual(quote);
  });

  it("rejects negative prices, zero quantities, and mixed currencies", () => {
    expect(() =>
      calculateQuoteTotals([
        { quantity: "0", unitPrice: money("100", "VND") },
      ]),
    ).toThrow(/quantity/i);
    expect(() =>
      calculateQuoteTotals([
        { quantity: "1", unitPrice: money("-100", "VND") },
      ]),
    ).toThrow(/unit price/i);
    expect(() =>
      calculateQuoteTotals([
        { quantity: "1", unitPrice: money("100", "VND") },
        { quantity: "1", unitPrice: money("1.00", "USD") },
      ]),
    ).toThrow(/same currency|document line/i);
  });
});
