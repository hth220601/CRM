const SCALE_DIGITS = 4;
const SCALE = 10_000n;

function roundDivide(numerator: bigint, denominator: bigint) {
  if (denominator <= 0n) throw new Error("Denominator must be positive.");
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const quotient = absolute / denominator;
  const remainder = absolute % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

export function parseDecimal(value: string | number): bigint {
  const normalized = String(value).trim();
  const match = /^([+-]?)(\d+)(?:\.(\d{0,4}))?$/.exec(normalized);
  if (!match) throw new Error("Giá trị thập phân không hợp lệ.");
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = BigInt(match[2]);
  const fraction = BigInt((match[3] ?? "").padEnd(SCALE_DIGITS, "0"));
  return sign * (whole * SCALE + fraction);
}

export function decimalString(value: bigint) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / SCALE;
  const fraction = (absolute % SCALE)
    .toString()
    .padStart(SCALE_DIGITS, "0")
    .replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

export interface CommercialLineInput {
  quantity: string;
  unitPrice: string;
  discountType?: "percentage" | "amount" | null;
  discountValue?: string;
  vatRate?: string;
}

export interface CommercialLineTotal {
  baseAmount: string;
  discountAmount: string;
  netAmount: string;
  taxAmount: string;
  grossAmount: string;
}

export function calculateCommercialLine(
  input: CommercialLineInput,
): CommercialLineTotal {
  const quantity = parseDecimal(input.quantity);
  const unitPrice = parseDecimal(input.unitPrice);
  const discountValue = parseDecimal(input.discountValue || "0");
  const vatRate = parseDecimal(input.vatRate || "0");
  if (quantity <= 0n || unitPrice < 0n || discountValue < 0n) {
    throw new Error("Số lượng và giá trị thương mại không hợp lệ.");
  }
  if (vatRate < 0n || vatRate > 100n * SCALE) {
    throw new Error("Thuế suất phải nằm trong khoảng 0-100.");
  }

  const baseAmount = roundDivide(quantity * unitPrice, SCALE);
  const discountAmount =
    input.discountType === "percentage"
      ? roundDivide(baseAmount * discountValue, 100n * SCALE)
      : input.discountType === "amount"
        ? discountValue
        : 0n;
  if (
    input.discountType === "percentage" &&
    discountValue > 100n * SCALE
  ) {
    throw new Error("Chiết khấu phần trăm không được vượt quá 100.");
  }
  if (discountAmount > baseAmount) {
    throw new Error("Chiết khấu không được vượt quá thành tiền.");
  }
  const netAmount = baseAmount - discountAmount;
  const taxAmount = roundDivide(netAmount * vatRate, 100n * SCALE);
  const grossAmount = netAmount + taxAmount;

  return {
    baseAmount: decimalString(baseAmount),
    discountAmount: decimalString(discountAmount),
    netAmount: decimalString(netAmount),
    taxAmount: decimalString(taxAmount),
    grossAmount: decimalString(grossAmount),
  };
}

export function sumDecimal(values: Array<string | number>) {
  return decimalString(
    values.reduce<bigint>((sum, value) => sum + parseDecimal(value), 0n),
  );
}

export function calculateQuotationTotals(
  lines: CommercialLineInput[],
  shippingAmount: string,
) {
  const lineTotals = lines.map(calculateCommercialLine);
  const subtotal = sumDecimal(lineTotals.map((line) => line.baseAmount));
  const discountTotal = sumDecimal(
    lineTotals.map((line) => line.discountAmount),
  );
  const taxTotal = sumDecimal(lineTotals.map((line) => line.taxAmount));
  const grandTotal = sumDecimal([
    ...lineTotals.map((line) => line.grossAmount),
    shippingAmount || "0",
  ]);
  return { lineTotals, subtotal, discountTotal, taxTotal, grandTotal };
}
