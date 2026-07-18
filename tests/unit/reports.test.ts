import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { resolveTargetPeriod } from "@/src/lib/reports/period";
import {
  canExportReport,
  resolveReportFilters,
} from "@/src/server/queries/reports";

const context = {
  timezone: "Asia/Ho_Chi_Minh",
  dataScope: "organization",
  teamIds: [],
} as unknown as ActiveTenantContext;

describe("sales target periods", () => {
  it("resolves full calendar month boundaries including leap years", () => {
    expect(resolveTargetPeriod("month", "2024-02")).toEqual({
      start: "2024-02-01",
      end: "2024-02-29",
    });
  });

  it("resolves quarter and year boundaries", () => {
    expect(resolveTargetPeriod("quarter", "2026-Q3")).toEqual({
      start: "2026-07-01",
      end: "2026-09-30",
    });
    expect(resolveTargetPeriod("year", "2026")).toEqual({
      start: "2026-01-01",
      end: "2026-12-31",
    });
  });

  it("rejects malformed period keys", () => {
    expect(() => resolveTargetPeriod("month", "2026-13")).toThrow();
    expect(() => resolveTargetPeriod("quarter", "2026-Q5")).toThrow();
    expect(() => resolveTargetPeriod("year", "26")).toThrow();
  });
});

describe("report filters", () => {
  it("accepts supported dimensions and tenant-safe UUIDs", () => {
    const ownerId = "123e4567-e89b-42d3-a456-426614174000";
    const filters = resolveReportFilters(
      {
        range: "custom",
        from: "2026-01-01",
        to: "2026-03-31",
        dimension: "product",
        ownerId,
        inactiveDays: "120",
      },
      context,
    );
    expect(filters).toMatchObject({
      from: "2026-01-01",
      to: "2026-03-31",
      dimension: "product",
      ownerId,
      inactiveDays: 120,
    });
  });

  it("drops invalid identifiers and clamps expensive inputs", () => {
    const filters = resolveReportFilters(
      {
        dimension: "sql_expression",
        ownerId: "not-a-uuid",
        inactiveDays: "99999",
      },
      context,
    );
    expect(filters.dimension).toBe("month");
    expect(filters.ownerId).toBeUndefined();
    expect(filters.inactiveDays).toBe(730);
  });
});

describe("report export authorization", () => {
  it("requires both the permission and the exports entitlement", () => {
    expect(canExportReport(["reports.export"], true)).toBe(true);
    expect(canExportReport(["reports.read"], true)).toBe(false);
    expect(canExportReport(["reports.export"], false)).toBe(false);
    expect(canExportReport(["*"], true)).toBe(true);
  });
});

describe("advanced report SQL contracts", () => {
  it("attributes in-period payments independently of order creation dates and uses tenant time boundaries", async () => {
    const sql = await readFile(
      "supabase/migrations/202607180010_advanced_reports.sql",
      "utf8",
    );
    expect(sql).toContain("p.received_at >= v_from_timestamp");
    expect(sql).toContain("p.received_at < v_to_exclusive_timestamp");
    expect(sql).toContain(
      "exists (select 1 from customer_scope cs where cs.id = p.customer_id)",
    );
    expect(sql).toContain(
      "p_from::timestamp at time zone v_timezone",
    );
  });

  it("keeps chart cash series independent of order dates and buckets in tenant time", async () => {
    const sql = await readFile(
      "supabase/migrations/202607180032_report_timezone_consistency.sql",
      "utf8",
    );
    const paymentFact = sql.split("from public.payments p")[1]?.split("union all")[0] ?? "";
    expect(sql).toContain(
      "(p.received_at at time zone v_timezone)::date",
    );
    expect(paymentFact).toContain("p.received_at >= v_from_timestamp");
    expect(paymentFact).toContain("p.received_at < v_to_exclusive_timestamp");
    expect(sql).toContain("p.amount * p.exchange_rate");
    expect(paymentFact).not.toContain("public.orders");
    expect(paymentFact).not.toContain("order_date");
  });
});
