import {
  divideAndRound,
  formatDecimal,
  parseDecimal,
  powerOfTen,
  rescaleDecimal,
  type DecimalInput,
  type RoundingMode,
} from "./decimal";

export interface Money {
  readonly minorUnits: bigint;
  readonly currency: string;
  readonly scale: number;
}

export interface MoneyOptions {
  readonly scale?: number;
  readonly rounding?: RoundingMode | "reject";
}

const CURRENCY_SCALES: Readonly<Record<string, number>> = Object.freeze({
  CNY: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
  KRW: 0,
  USD: 2,
  VND: 0,
});

export function normalizeCurrency(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new TypeError("Currency must be a three-letter ISO 4217 code.");
  }
  return normalized;
}

export function currencyScale(currency: string): number {
  return CURRENCY_SCALES[normalizeCurrency(currency)] ?? 2;
}

export function money(
  value: DecimalInput,
  currency = "VND",
  options: MoneyOptions = {},
): Money {
  const normalizedCurrency = normalizeCurrency(currency);
  const scale = options.scale ?? currencyScale(normalizedCurrency);
  const minorUnits = rescaleDecimal(
    parseDecimal(value),
    scale,
    options.rounding ?? "reject",
  );
  return moneyFromMinorUnits(minorUnits, normalizedCurrency, scale);
}

export function moneyFromMinorUnits(
  minorUnits: bigint,
  currency = "VND",
  scale = currencyScale(currency),
): Money {
  if (typeof minorUnits !== "bigint") {
    throw new TypeError("Money minor units must be a bigint.");
  }
  if (!Number.isSafeInteger(scale) || scale < 0 || scale > 20) {
    throw new RangeError("Money scale must be an integer between 0 and 20.");
  }

  return Object.freeze({
    minorUnits,
    currency: normalizeCurrency(currency),
    scale,
  });
}

export function zeroMoney(currency = "VND", scale = currencyScale(currency)): Money {
  return moneyFromMinorUnits(0n, currency, scale);
}

function assertCompatible(left: Money, right: Money): void {
  if (left.currency !== right.currency || left.scale !== right.scale) {
    throw new TypeError("Money values must have the same currency and scale.");
  }
}

export function addMoney(first: Money, ...rest: readonly Money[]): Money {
  let minorUnits = first.minorUnits;
  for (const value of rest) {
    assertCompatible(first, value);
    minorUnits += value.minorUnits;
  }
  return moneyFromMinorUnits(minorUnits, first.currency, first.scale);
}

export function sumMoney(
  values: readonly Money[],
  fallback: Money = zeroMoney(),
): Money {
  if (values.length === 0) return fallback;
  return addMoney(values[0], ...values.slice(1));
}

export function subtractMoney(left: Money, right: Money): Money {
  assertCompatible(left, right);
  return moneyFromMinorUnits(
    left.minorUnits - right.minorUnits,
    left.currency,
    left.scale,
  );
}

export function negateMoney(value: Money): Money {
  return moneyFromMinorUnits(-value.minorUnits, value.currency, value.scale);
}

export function compareMoney(left: Money, right: Money): -1 | 0 | 1 {
  assertCompatible(left, right);
  if (left.minorUnits === right.minorUnits) return 0;
  return left.minorUnits < right.minorUnits ? -1 : 1;
}

export function minMoney(left: Money, right: Money): Money {
  return compareMoney(left, right) <= 0 ? left : right;
}

export function multiplyMoney(
  value: Money,
  factor: DecimalInput,
  rounding: RoundingMode = "half-up",
): Money {
  const decimal = parseDecimal(factor);
  const minorUnits = divideAndRound(
    value.minorUnits * decimal.coefficient,
    powerOfTen(decimal.scale),
    rounding,
  );
  return moneyFromMinorUnits(minorUnits, value.currency, value.scale);
}

export function moneyToDecimal(value: Money): string {
  return formatDecimal({
    coefficient: value.minorUnits,
    scale: value.scale,
  });
}

export function moneyToJSON(value: Money): {
  amount: string;
  currency: string;
  scale: number;
} {
  return {
    amount: moneyToDecimal(value),
    currency: value.currency,
    scale: value.scale,
  };
}
