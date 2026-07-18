// @vitest-environment node

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function migration(name: string) {
  return readFileSync(
    join(process.cwd(), "supabase", "migrations", name),
    "utf8",
  );
}

describe("trusted server security contracts", () => {
  it("removes direct attachment and commercial-header inserts", () => {
    const sql = migration(
      "202607180034_trusted_attachment_workflow.sql",
    );
    expect(sql).toContain(
      "revoke insert, update, delete on table public.attachments from authenticated",
    );
    expect(sql).toContain(
      "revoke insert on table public.quotations from authenticated",
    );
    expect(sql).toContain(
      "grant execute on function public.reserve_attachment_upload",
    );
    expect(sql).toContain("to service_role");
  });

  it("restricts rate-limit mutation to the service role", () => {
    const sql = migration("202607180036_trusted_rate_limits.sql");
    expect(sql).toContain("trusted backend role is required");
    expect(sql).toContain(
      "from public, anon, authenticated",
    );
    expect(sql).toContain("to service_role");
    expect(sql).toContain("limit 500");
  });

  it("leases webhook claims and guards event ordering", () => {
    const sql = migration(
      "202607180035_billing_webhook_ordering.sql",
    );
    expect(sql).toContain("lease_until");
    expect(sql).toContain("interval '5 minutes'");
    expect(sql).toContain("subscriptions_event_order_guard");
    expect(sql).toContain("last_provider_event_created_at");
  });
});
