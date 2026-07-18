import { describe, expect, it } from "vitest";

import {
  formatSequence,
  nextSequence,
  normalizeSequencePrefix,
  parseFormattedSequence,
  sequenceCounterKey,
} from "@/src/lib/number-sequence";

describe("number sequences", () => {
  it("formats deterministic tenant-configurable business numbers", () => {
    expect(
      formatSequence({
        prefix: "kh",
        period: "2026",
        sequence: 42n,
        width: 6,
      }),
    ).toBe("KH-2026-000042");
  });

  it("does not truncate a sequence that grows past its configured width", () => {
    expect(
      formatSequence({ prefix: "ORD", sequence: 1_000_000n, width: 6 }),
    ).toBe("ORD-1000000");
  });

  it("increments bigint counters without unsafe-number coercion", () => {
    expect(nextSequence("900719925474099312345")).toBe(900719925474099312346n);
    expect(() => nextSequence("10", 0n)).toThrow(/greater than zero/i);
  });

  it("parses only numbers matching the expected prefix, period, and width", () => {
    const options = { prefix: "QT", period: "2026", width: 5 } as const;
    expect(parseFormattedSequence("QT-2026-00123", options)).toBe(123n);
    expect(parseFormattedSequence("QT-2025-00123", options)).toBeNull();
    expect(parseFormattedSequence("QT-2026-123", options)).toBeNull();
  });

  it("creates isolated counter keys and rejects unsafe prefixes", () => {
    expect(sequenceCounterKey("ord", "2026")).toBe("ORD:2026");
    expect(normalizeSequencePrefix(" q-t ")).toBe("Q-T");
    expect(() => normalizeSequencePrefix("../orders")).toThrow(/prefix/i);
  });
});
