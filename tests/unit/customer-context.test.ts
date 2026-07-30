import { describe, expect, it } from "vitest";

import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import {
  getCustomerQuickActions,
  resolveCustomerContext,
} from "@/src/server/services/customers";

function contextWithPermissions(permissions: string[]) {
  return {
    permissions,
  } as unknown as ActiveTenantContext;
}

describe("Customer Context", () => {
  it("rejects a malformed customer id before accessing the database", async () => {
    await expect(
      resolveCustomerContext(
        contextWithPermissions(["customers.read"]),
        "not-a-uuid",
      ),
    ).resolves.toBeNull();
  });

  it("only exposes quick actions covered by both context and module permissions", () => {
    const actions = getCustomerQuickActions(
      contextWithPermissions([
        "customer.quick_action.use",
        "contacts.write",
        "activities.write",
      ]),
      "00000000-0000-4000-8000-000000000001",
    );
    expect(actions.map((action) => action.key)).toEqual([
      "contact",
      "task",
      "meeting",
      "call",
      "email",
      "care",
    ]);
    expect(actions[0]?.href).toContain(
      "customer=00000000-0000-4000-8000-000000000001",
    );
  });

  it("does not expose any quick action without the workspace permission", () => {
    expect(
      getCustomerQuickActions(
        contextWithPermissions([
          "contacts.write",
          "opportunities.write",
          "quotations.write",
        ]),
        "00000000-0000-4000-8000-000000000001",
      ),
    ).toEqual([]);
  });
});
