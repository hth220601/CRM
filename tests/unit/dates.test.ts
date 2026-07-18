import { describe, expect, it } from "vitest";

import {
  addDaysToDateOnly,
  dateOnlyInTimeZone,
  formatInTimeZone,
  isOverdue,
  isValidDateOnly,
  parseDateOnly,
  utcRangeForLocalDay,
  zonedLocalDateTimeToUtc,
} from "@/src/lib/dates";

describe("date-only values", () => {
  it("strictly validates leap years and impossible calendar dates", () => {
    expect(parseDateOnly("2024-02-29")).toEqual({
      year: 2024,
      month: 2,
      day: 29,
    });
    expect(isValidDateOnly("2026-02-29")).toBe(false);
    expect(isValidDateOnly("17/07/2026")).toBe(false);
  });

  it("adds days without depending on the machine time zone", () => {
    expect(addDaysToDateOnly("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDaysToDateOnly("2024-12-31", 1)).toBe("2025-01-01");
    expect(addDaysToDateOnly("2025-01-01", -1)).toBe("2024-12-31");
  });
});

describe("time-zone helpers", () => {
  it("formats UTC instants in Vietnamese business time", () => {
    const instant = new Date("2026-07-17T17:30:00.000Z");
    expect(formatInTimeZone(instant, "dd/MM/yyyy HH:mm")).toBe(
      "18/07/2026 00:30",
    );
    expect(dateOnlyInTimeZone(instant)).toBe("2026-07-18");
  });

  it("converts a local Ho Chi Minh time to its UTC instant", () => {
    expect(
      zonedLocalDateTimeToUtc("2026-07-17T09:30:15").toISOString(),
    ).toBe("2026-07-17T02:30:15.000Z");
  });

  it("returns an end-exclusive UTC range for a local calendar day", () => {
    const range = utcRangeForLocalDay("2026-07-18");
    expect(range.start.toISOString()).toBe("2026-07-17T17:00:00.000Z");
    expect(range.endExclusive.toISOString()).toBe("2026-07-18T17:00:00.000Z");
  });

  it("handles DST days instead of assuming that every day is 24 hours", () => {
    const range = utcRangeForLocalDay("2026-03-08", "America/New_York");
    expect(range.endExclusive.getTime() - range.start.getTime()).toBe(
      23 * 60 * 60 * 1_000,
    );
    expect(() =>
      zonedLocalDateTimeToUtc("2026-03-08T02:30", "America/New_York"),
    ).toThrow(/does not exist/i);
  });

  it("compares instants rather than formatted local strings", () => {
    expect(
      isOverdue("2026-07-17T02:00:00Z", "2026-07-17T02:00:01Z"),
    ).toBe(true);
    expect(
      isOverdue("2026-07-17T02:00:00Z", "2026-07-17T02:00:00Z"),
    ).toBe(false);
    expect(() =>
      isOverdue("2026-07-17T09:00:00", "2026-07-17T10:00:00Z"),
    ).toThrow(/explicit UTC offset/i);
  });

  it("rejects invalid IANA time zones", () => {
    expect(() =>
      formatInTimeZone(new Date(), "dd/MM/yyyy", "Mars/Olympus_Mons"),
    ).toThrow(/time zone/i);
  });
});
