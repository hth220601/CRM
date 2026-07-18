import {
  formatDecimal,
  parseDecimal,
  type DecimalInput,
  type RoundingMode,
  toSafeInteger,
} from "./decimal";
import {
  addMoney,
  currencyScale,
  minMoney,
  moneyFromMinorUnits,
  multiplyMoney,
  subtractMoney,
  sumMoney,
  zeroMoney,
  type Money,
} from "./money";

export type BasisPoints = number | bigint;

export type Discount =
  | {
      readonly type: "fixed";
      readonly amount: Money;
    }
  | {
      readonly type: "percentage";
      readonly basisPoints: BasisPoints;
    };

export interface DocumentLineInput {
  readonly quantity: DecimalInput;
  readonly unitPrice: Money;
  readonly discount?: Discount;
  readonly vatBasisPoints?: BasisPoints;
}

export interface LineTotals {
  readonly quantity: string;
  readonly subtotal: Money;
  readonly discount: Money;
  readonly net: Money;
  readonly vat: Money;
  readonly total: Money;
}

export interface DocumentTotals {
  readonly lines: readonly LineTotals[];
  readonly subtotal: Money;
  readonly discount: Money;
  readonly net: Money;
  readonly vat: Money;
  readonly total: Money;
}

export interface TotalsOptions {
  readonly currency?: string;
  readonly scale?: number;
  readonly rounding?: RoundingMode;
}

function validateRate(basisPoints: BasisPoints, label: string): bigint {
  const value = toSafeInteger(basisPoints, label);
  if (value < 0n || value > 10_000n) {
    throw new RangeError(`${label} must be between 0 and 10,000 basis points.`);
  }
  return value;
}

export function percentageToBasisPoints(percentage: DecimalInput): bigint {
  const decimal = parseDecimal(percentage);
  const scaled = decimal.coefficient * 100n;
  const divisor = 10n ** BigInt(decimal.scale);

  if (scaled % divisor !== 0n) {
    throw new RangeError("Percentage supports at most two decimal places.");
  }

  return validateRate(scaled / divisor, "Percentage");
}

export function percentageOfMoney(
  amount: Money,
  basisPoints: BasisPoints,
  rounding: RoundingMode = "half-up",
): Money {
  const rate = validateRate(basisPoints, "Rate");
  return multiplyMoney(amount, formatDecimal({ coefficient: rate, scale: 4 }), rounding);
}

export function calculateDiscount(
  subtotal: Money,
  discount: Discount | undefined,
  rounding: RoundingMode = "half-up",
): Money {
  if (subtotal.minorUnits < 0n) {
    throw new RangeError("Discount subtotal cannot be negative.");
  }
  if (!discount) return zeroMoney(subtotal.currency, subtotal.scale);

  if (discount.type === "percentage") {
    return percentageOfMoney(subtotal, discount.basisPoints, rounding);
  }

  if (discount.amount.minorUnits < 0n) {
    throw new RangeError("Fixed discount cannot be negative.");
  }
  return minMoney(discount.amount, subtotal);
}

export function calculateVat(
  taxableAmount: Money,
  vatBasisPoints: BasisPoints,
  rounding: RoundingMode = "half-up",
): Money {
  if (taxableAmount.minorUnits < 0n) {
    throw new RangeError("Taxable amount cannot be negative.");
  }
  return percentageOfMoney(taxableAmount, vatBasisPoints, rounding);
}

export function calculateLineTotals(
  line: DocumentLineInput,
  rounding: RoundingMode = "half-up",
): LineTotals {
  const parsedQuantity = parseDecimal(line.quantity);
  if (parsedQuantity.coefficient <= 0n) {
    throw new RangeError("Line quantity must be greater than zero.");
  }
  if (line.unitPrice.minorUnits < 0n) {
    throw new RangeError("Unit price cannot be negative.");
  }

  const subtotal = multiplyMoney(line.unitPrice, line.quantity, rounding);
  const discount = calculateDiscount(subtotal, line.discount, rounding);
  const net = subtractMoney(subtotal, discount);
  const vat = calculateVat(net, line.vatBasisPoints ?? 0, rounding);

  return Object.freeze({
    quantity: formatDecimal(parsedQuantity),
    subtotal,
    discount,
    net,
    vat,
    total: addMoney(net, vat),
  });
}

export function calculateDocumentTotals(
  items: readonly DocumentLineInput[],
  options: TotalsOptions = {},
): DocumentTotals {
  const lines = items.map((item) =>
    calculateLineTotals(item, options.rounding ?? "half-up"),
  );

  const fallback =
    items.length > 0
      ? zeroMoney(items[0].unitPrice.currency, items[0].unitPrice.scale)
      : zeroMoney(options.currency, options.scale);

  for (const item of items) {
    if (
      item.unitPrice.currency !== fallback.currency ||
      item.unitPrice.scale !== fallback.scale
    ) {
      throw new TypeError("Every document line must use the same currency and scale.");
    }
  }

  return Object.freeze({
    lines: Object.freeze(lines),
    subtotal: sumMoney(
      lines.map((line) => line.subtotal),
      fallback,
    ),
    discount: sumMoney(
      lines.map((line) => line.discount),
      fallback,
    ),
    net: sumMoney(
      lines.map((line) => line.net),
      fallback,
    ),
    vat: sumMoney(
      lines.map((line) => line.vat),
      fallback,
    ),
    total: sumMoney(
      lines.map((line) => line.total),
      fallback,
    ),
  });
}

export function calculateQuoteTotals(
  items: readonly DocumentLineInput[],
  options?: TotalsOptions,
): DocumentTotals {
  return calculateDocumentTotals(items, options);
}

export function calculateOrderTotals(
  items: readonly DocumentLineInput[],
  options?: TotalsOptions,
): DocumentTotals {
  return calculateDocumentTotals(items, options);
}

export function moneyFromDatabaseMinorUnits(
  minorUnits: string,
  currency = "VND",
  scale = currencyScale(currency),
): Money {
  if (!/^-?\d+$/.test(minorUnits)) {
    throw new TypeError("Database minor units must be an integer string.");
  }
  return moneyFromMinorUnits(BigInt(minorUnits), currency, scale);
}
