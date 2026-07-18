import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("commercial mutation security contracts", () => {
  it("allows delivery-derived order state only inside the atomic delivery RPC", async () => {
    const [workflowSql, lockdownSql] = await Promise.all([
      readFile(
        "supabase/migrations/202607180027_commercial_atomic_workflows.sql",
        "utf8",
      ),
      readFile(
        "supabase/migrations/202607180029_commercial_mutation_lockdown.sql",
        "utf8",
      ),
    ]);

    expect(workflowSql).toContain(
      "set_config('app.allow_order_delivery_transition', 'on', true)",
    );
    expect(lockdownSql).toContain(
      "new.status in ('partially_delivered', 'delivered')",
    );
    expect(lockdownSql).toContain(
      "and not delivery_status_is_trusted",
    );
    expect(lockdownSql).toContain(
      "order delivery status requires the delivery RPC",
    );
  });

  it("allows payment status projection only during atomic payment posting", async () => {
    const lockdownSql = await readFile(
      "supabase/migrations/202607180029_commercial_mutation_lockdown.sql",
      "utf8",
    );

    expect(lockdownSql).toContain(
      "current_setting('app.allow_payment_post', true)",
    );
    expect(lockdownSql).toContain(
      "new.payment_status is distinct from old.payment_status",
    );
    expect(lockdownSql).toContain(
      "order payment status requires the payment posting RPC",
    );
  });

  it("removes authenticated mutation privileges from commercial detail and history tables", async () => {
    const lockdownSql = await readFile(
      "supabase/migrations/202607180029_commercial_mutation_lockdown.sql",
      "utf8",
    );

    expect(lockdownSql).toMatch(
      /revoke insert, update, delete on table[\s\S]+public\.approval_decisions,[\s\S]+public\.order_status_history,[\s\S]+public\.payments,[\s\S]+from authenticated;/,
    );
  });

  it("keeps generic order actions away from system-managed projections and delivery outcomes", async () => {
    const action = await readFile("src/server/actions/orders.ts", "utf8");
    const targetBlock = action.match(
      /const genericTransitionTargets = new Set\(\[([\s\S]*?)\]\);/,
    )?.[1];

    expect(targetBlock).toBeDefined();
    expect(targetBlock).not.toContain("partially_delivered");
    expect(targetBlock).not.toContain('"delivered"');
    expect(action).not.toContain("payment_status:");
    expect(action).not.toContain("delivery_status:");
  });
});
