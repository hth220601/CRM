import { TZDate, tz } from "@date-fns/tz";
import { format } from "date-fns";
import { vi } from "date-fns/locale";

export const DEFAULT_TIME_ZONE = "Asia/Ho_Chi_Minh";
export const DEFAULT_DATE_PATTERN = "dd/MM/yyyy";

export interface DateOnlyParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export interface UtcDateRange {
  readonly start: Date;
  readonly endExclusive: Date;
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;
const INSTANT_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/i;

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  if (!Number.isSafeInteger(year) || year < 1 || year > 9_999) {
    throw new RangeError("Year must be between 1 and 9,999.");
  }
  if (!Number.isSafeInteger(month) || month < 1 || month > 12) {
    throw new RangeError("Month must be between 1 and 12.");
  }
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function parseDateOnly(value: string): DateOnlyParts {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) throw new TypeError("Date must use the strict YYYY-MM-DD format.");

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (day < 1 || day > daysInMonth(year, month)) {
    throw new RangeError("Date is outside the valid calendar range.");
  }

  return Object.freeze({ year, month, day });
}

export function isValidDateOnly(value: string): boolean {
  try {
    parseDateOnly(value);
    return true;
  } catch {
    return false;
  }
}

export function formatDateOnly(parts: DateOnlyParts): string {
  if (parts.day < 1 || parts.day > daysInMonth(parts.year, parts.month)) {
    throw new RangeError("Date is outside the valid calendar range.");
  }
  return `${parts.year.toString().padStart(4, "0")}-${parts.month
    .toString()
    .padStart(2, "0")}-${parts.day.toString().padStart(2, "0")}`;
}

function utcDateFromParts(parts: DateOnlyParts): Date {
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  return date;
}

export function addDaysToDateOnly(value: string, amount: number): string {
  if (!Number.isSafeInteger(amount)) {
    throw new TypeError("Day offset must be a safe integer.");
  }
  const date = utcDateFromParts(parseDateOnly(value));
  date.setUTCDate(date.getUTCDate() + amount);
  return formatDateOnly({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  });
}

export function assertValidTimeZone(timeZone: string): string {
  const normalized = timeZone.trim();
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: normalized }).format(0);
  } catch {
    throw new RangeError(`Invalid IANA time zone: ${timeZone}`);
  }
  return normalized;
}

function assertValidInstant(value: Date | string | number): Date {
  if (typeof value === "string" && !INSTANT_PATTERN.test(value)) {
    throw new TypeError(
      "Instant strings must be ISO 8601 date-times with Z or an explicit UTC offset.",
    );
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new RangeError("Invalid date-time instant.");
  }
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError("Invalid date-time instant.");
  return date;
}

export function formatInTimeZone(
  value: Date | string | number,
  pattern = DEFAULT_DATE_PATTERN,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  const zone = assertValidTimeZone(timeZone);
  return format(assertValidInstant(value), pattern, {
    in: tz(zone),
    locale: vi,
  });
}

export function dateOnlyInTimeZone(
  value: Date | string | number,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  return formatInTimeZone(value, "yyyy-MM-dd", timeZone);
}

export function zonedLocalDateTimeToUtc(
  localDateTime: string,
  timeZone = DEFAULT_TIME_ZONE,
): Date {
  const zone = assertValidTimeZone(timeZone);
  const match = LOCAL_DATE_TIME_PATTERN.exec(localDateTime);
  if (!match) {
    throw new TypeError(
      "Local date-time must use YYYY-MM-DDTHH:mm[:ss[.SSS]] format.",
    );
  }

  const dateOnly = parseDateOnly(`${match[1]}-${match[2]}-${match[3]}`);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");
  const millisecond = Number((match[7] ?? "0").padEnd(3, "0"));
  if (hour > 23 || minute > 59 || second > 59) {
    throw new RangeError("Local time is outside the valid clock range.");
  }

  const zoned = new TZDate(
    dateOnly.year,
    dateOnly.month - 1,
    dateOnly.day,
    hour,
    minute,
    second,
    millisecond,
    zone,
  );

  if (
    zoned.getFullYear() !== dateOnly.year ||
    zoned.getMonth() !== dateOnly.month - 1 ||
    zoned.getDate() !== dateOnly.day ||
    zoned.getHours() !== hour ||
    zoned.getMinutes() !== minute ||
    zoned.getSeconds() !== second
  ) {
    throw new RangeError(
      "Local date-time does not exist in the selected time zone.",
    );
  }

  return new Date(zoned.getTime());
}

export function utcRangeForLocalDay(
  dateOnly: string,
  timeZone = DEFAULT_TIME_ZONE,
): UtcDateRange {
  const zone = assertValidTimeZone(timeZone);
  const startParts = parseDateOnly(dateOnly);
  const endParts = parseDateOnly(addDaysToDateOnly(dateOnly, 1));
  const start = new TZDate(
    startParts.year,
    startParts.month - 1,
    startParts.day,
    zone,
  );
  const end = new TZDate(
    endParts.year,
    endParts.month - 1,
    endParts.day,
    zone,
  );

  return Object.freeze({
    start: new Date(start.getTime()),
    endExclusive: new Date(end.getTime()),
  });
}

export function isOverdue(
  dueAt: Date | string | number,
  now: Date | string | number,
): boolean {
  return assertValidInstant(dueAt).getTime() < assertValidInstant(now).getTime();
}
