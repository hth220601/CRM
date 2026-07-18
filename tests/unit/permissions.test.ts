import { describe, expect, it } from "vitest";

import {
  canAccessRecord,
  hasAnyPermission,
  hasEveryPermission,
  hasPermission,
  isRecordWithinScope,
  isScopeAtLeast,
  mostPermissiveScope,
  type AuthorizationContext,
} from "@/src/lib/permissions";

const baseContext: AuthorizationContext = {
  organizationId: "org-a",
  userId: "user-1",
  teamIds: ["team-1"],
  permissions: ["customers.read"],
  dataScope: "own",
};

describe("permission helpers", () => {
  it("supports exact, namespace wildcard, and platform wildcard grants", () => {
    expect(hasPermission(["customers.read"], "customers.read")).toBe(true);
    expect(hasPermission(["customers.*"], "customers.export")).toBe(true);
    expect(hasPermission(["*"], "platform.tenants.suspend")).toBe(true);
    expect(hasPermission(["customers.read"], "customers.delete")).toBe(false);
  });

  it("checks all and any requirements without consuming one-shot iterables", () => {
    const permissions = new Set(["customers.read", "contacts.read"]);
    expect(
      hasEveryPermission(permissions, ["customers.read", "contacts.read"]),
    ).toBe(true);
    expect(
      hasAnyPermission(permissions, ["orders.approve", "contacts.read"]),
    ).toBe(true);
  });

  it("orders data scopes explicitly", () => {
    expect(isScopeAtLeast("organization", "team")).toBe(true);
    expect(isScopeAtLeast("own", "team")).toBe(false);
    expect(mostPermissiveScope(["own", "organization", "team"])).toBe(
      "organization",
    );
  });
});

describe("record data scope", () => {
  it("allows an owner under own scope", () => {
    expect(
      canAccessRecord(baseContext, "customers.read", {
        organizationId: "org-a",
        ownerId: "user-1",
        teamId: "team-9",
      }),
    ).toBe(true);
  });

  it("allows team records under team scope but not unrelated records", () => {
    const teamContext = { ...baseContext, dataScope: "team" as const };
    expect(
      isRecordWithinScope(teamContext, {
        organizationId: "org-a",
        ownerId: "user-2",
        teamId: "team-1",
      }),
    ).toBe(true);
    expect(
      isRecordWithinScope(teamContext, {
        organizationId: "org-a",
        ownerId: "user-2",
        teamId: "team-2",
      }),
    ).toBe(false);
  });

  it("allows all same-tenant records under organization scope", () => {
    expect(
      isRecordWithinScope(
        { ...baseContext, dataScope: "organization" },
        { organizationId: "org-a", ownerId: null, teamId: null },
      ),
    ).toBe(true);
  });

  it("never crosses tenant boundaries, even with wildcard permission", () => {
    expect(
      canAccessRecord(
        {
          ...baseContext,
          permissions: ["*"],
          dataScope: "organization",
        },
        "customers.read",
        {
          organizationId: "org-b",
          ownerId: "user-1",
          teamId: "team-1",
        },
      ),
    ).toBe(false);
  });

  it("requires the server-side permission in addition to record scope", () => {
    expect(
      canAccessRecord(baseContext, "customers.delete", {
        organizationId: "org-a",
        ownerId: "user-1",
      }),
    ).toBe(false);
  });
});
