export type DecimalInput = string | bigint;

export type RoundingMode = "down" | "half-even" | "half-up";

export interface ParsedDecimal {
  readonly coefficient: bigint;
  readonly scale: number;
}

const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const POWERS_OF_TEN: bigint[] = [1n];

export function powerOfTen(exponent: number): bigint {
  if (!Number.isSafeInteger(exponent) || exponent < 0 || exponent > 100) {
    throw new RangeError("Decimal exponent must be an integer between 0 and 100.");
  }

  for (let index = POWERS_OF_TEN.length; index <= exponent; index += 1) {
    POWERS_OF_TEN.push(POWERS_OF_TEN[index - 1] * 10n);
  }

  return POWERS_OF_TEN[exponent];
}

export function parseDecimal(value: DecimalInput): ParsedDecimal {
  if (typeof value === "bigint") {
    return { coefficient: value, scale: 0 };
  }

  const input = value.trim();
  if (input.length > 128) {
    throw new RangeError("Decimal values cannot exceed 128 characters.");
  }
  if (!DECIMAL_PATTERN.test(input)) {
    throw new TypeError(
      "Decimal values must use plain base-10 notation without grouping or exponents.",
    );
  }

  const negative = input.startsWith("-");
  const unsigned = input.replace(/^[+-]/, "");
  const [integerPart = "0", fractionalPart = ""] = unsigned.split(".");
  if (fractionalPart.length > 100) {
    throw new RangeError("Decimal scale cannot exceed 100 places.");
  }
  const digits = `${integerPart || "0"}${fractionalPart}`;
  let coefficient = BigInt(digits || "0");
  let scale = fractionalPart.length;

  if (negative) coefficient = -coefficient;

  while (scale > 0 && coefficient % 10n === 0n) {
    coefficient /= 10n;
    scale -= 1;
  }

  return { coefficient, scale };
}

export function formatDecimal(decimal: ParsedDecimal): string {
  const negative = decimal.coefficient < 0n;
  const digits = (negative ? -decimal.coefficient : decimal.coefficient).toString();

  if (decimal.scale === 0) {
    return `${negative ? "-" : ""}${digits}`;
  }

  const padded = digits.padStart(decimal.scale + 1, "0");
  const splitAt = padded.length - decimal.scale;
  return `${negative ? "-" : ""}${padded.slice(0, splitAt)}.${padded.slice(splitAt)}`;
}

export function divideAndRound(
  numerator: bigint,
  denominator: bigint,
  mode: RoundingMode = "half-up",
): bigint {
  if (denominator === 0n) throw new RangeError("Cannot divide by zero.");

  const negative = (numerator < 0n) !== (denominator < 0n);
  const absoluteNumerator = numerator < 0n ? -numerator : numerator;
  const absoluteDenominator = denominator < 0n ? -denominator : denominator;
  let quotient = absoluteNumerator / absoluteDenominator;
  const remainder = absoluteNumerator % absoluteDenominator;

  if (mode !== "down" && remainder !== 0n) {
    const doubledRemainder = remainder * 2n;
    const isPastHalf = doubledRemainder > absoluteDenominator;
    const isExactlyHalf = doubledRemainder === absoluteDenominator;
    const shouldRoundHalf =
      mode === "half-up" || (mode === "half-even" && quotient % 2n !== 0n);

    if (isPastHalf || (isExactlyHalf && shouldRoundHalf)) quotient += 1n;
  }

  return negative ? -quotient : quotient;
}

export function rescaleDecimal(
  decimal: ParsedDecimal,
  targetScale: number,
  rounding: RoundingMode | "reject" = "reject",
): bigint {
  if (!Number.isSafeInteger(targetScale) || targetScale < 0 || targetScale > 20) {
    throw new RangeError("Money scale must be an integer between 0 and 20.");
  }

  if (decimal.scale === targetScale) return decimal.coefficient;

  if (decimal.scale < targetScale) {
    return decimal.coefficient * powerOfTen(targetScale - decimal.scale);
  }

  const divisor = powerOfTen(decimal.scale - targetScale);
  if (rounding === "reject") {
    if (decimal.coefficient % divisor !== 0n) {
      throw new RangeError("Decimal value has more precision than the target scale.");
    }
    return decimal.coefficient / divisor;
  }

  return divideAndRound(decimal.coefficient, divisor, rounding);
}

export function toSafeInteger(value: number | bigint, label: string): bigint {
  if (typeof value === "bigint") return value;
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${label} must be a safe integer.`);
  }
  return BigInt(value);
}
