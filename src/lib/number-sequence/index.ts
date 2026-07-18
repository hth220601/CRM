export type SequenceValue = bigint | string;

export interface FormatSequenceOptions {
  readonly prefix: string;
  readonly sequence: SequenceValue;
  readonly width?: number;
  readonly period?: string;
  readonly separator?: "-" | "/" | ".";
}

export interface ParseSequenceOptions {
  readonly prefix: string;
  readonly width?: number;
  readonly period?: string;
  readonly separator?: "-" | "/" | ".";
}

const PREFIX_PATTERN = /^[A-Z0-9]+(?:[-_][A-Z0-9]+)*$/;
const PERIOD_PATTERN = /^[A-Z0-9]+(?:[-_][A-Z0-9]+)*$/;

export function normalizeSequencePrefix(prefix: string): string {
  const normalized = prefix.trim().normalize("NFKC").toUpperCase();
  if (!PREFIX_PATTERN.test(normalized)) {
    throw new TypeError(
      "Sequence prefix may contain only letters, numbers, hyphens, and underscores.",
    );
  }
  return normalized;
}

function normalizePeriod(period: string | undefined): string | undefined {
  if (period === undefined) return undefined;
  const normalized = period.trim().normalize("NFKC").toUpperCase();
  if (!PERIOD_PATTERN.test(normalized)) {
    throw new TypeError(
      "Sequence period may contain only letters, numbers, hyphens, and underscores.",
    );
  }
  return normalized;
}

function normalizeWidth(width = 6): number {
  if (!Number.isSafeInteger(width) || width < 1 || width > 32) {
    throw new RangeError("Sequence width must be an integer between 1 and 32.");
  }
  return width;
}

export function parseSequenceValue(value: SequenceValue): bigint {
  if (typeof value === "bigint") {
    if (value < 0n) throw new RangeError("Sequence cannot be negative.");
    return value;
  }

  const normalized = value.trim();
  if (!/^\d+$/.test(normalized)) {
    throw new TypeError("Sequence must be an unsigned integer string.");
  }
  return BigInt(normalized);
}

export function nextSequence(
  current: SequenceValue,
  increment: bigint = 1n,
): bigint {
  if (increment <= 0n) {
    throw new RangeError("Sequence increment must be greater than zero.");
  }
  return parseSequenceValue(current) + increment;
}

export function formatSequence(options: FormatSequenceOptions): string {
  const prefix = normalizeSequencePrefix(options.prefix);
  const period = normalizePeriod(options.period);
  const width = normalizeWidth(options.width);
  const separator = options.separator ?? "-";
  const sequence = parseSequenceValue(options.sequence).toString().padStart(width, "0");

  return [prefix, period, sequence].filter(Boolean).join(separator);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseFormattedSequence(
  formatted: string,
  options: ParseSequenceOptions,
): bigint | null {
  const prefix = normalizeSequencePrefix(options.prefix);
  const period = normalizePeriod(options.period);
  const width = normalizeWidth(options.width);
  const separator = options.separator ?? "-";
  const leading = [prefix, period]
    .filter((value): value is string => Boolean(value))
    .map(escapeRegExp)
    .join(escapeRegExp(separator));
  const pattern = new RegExp(
    `^${leading}${escapeRegExp(separator)}(\\d{${width},})$`,
  );
  const match = pattern.exec(formatted.trim().toUpperCase());

  return match ? BigInt(match[1]) : null;
}

export function sequenceCounterKey(prefix: string, period?: string): string {
  const normalizedPrefix = normalizeSequencePrefix(prefix);
  const normalizedPeriod = normalizePeriod(period);
  return normalizedPeriod
    ? `${normalizedPrefix}:${normalizedPeriod}`
    : normalizedPrefix;
}
