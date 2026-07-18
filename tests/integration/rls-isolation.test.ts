// @vitest-environment node

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const supabaseUrl =
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasIntegrationEnvironment = Boolean(
  supabaseUrl && anonKey && serviceRoleKey,
);

type Fixture = {
  userId: string;
  organizationId: string;
  roleId: string;
  membershipId: string;
  customerId: string;
  email: string;
};

function clientOptions() {
  return {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  } as const;
}

function failureMessage(label: string, error: unknown): Error {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return new Error(`${label}: ${error.message}`);
  }
  return new Error(`${label}: ${String(error)}`);
}

describe.skipIf(!hasIntegrationEnvironment)(
  "Supabase RLS tenant isolation",
  () => {
    const runId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const password = `Rls-${crypto.randomUUID()}-aA1!`;
    const fixtures: Fixture[] = [];
    let service: SupabaseClient;
    let tenantA: SupabaseClient;
    let tenantB: SupabaseClient;

    async function provisionTenant(label: "a" | "b") {
      const email = `rls-${runId}-${label}@example.invalid`;
      const createdUser = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: `RLS Tenant ${label.toUpperCase()}` },
      });
      if (createdUser.error || !createdUser.data.user) {
        throw failureMessage(
          `create auth user ${label}`,
          createdUser.error ?? "missing user",
        );
      }

      const userId = createdUser.data.user.id;
      const slug = `rls-${runId}-${label}`.toLowerCase();
      const organization = await service
        .from("organizations")
        .insert({
          slug,
          name: `RLS Tenant ${label.toUpperCase()}`,
          status: "active",
          created_by: userId,
        })
        .select("id")
        .single();
      if (organization.error || !organization.data) {
        throw failureMessage(
          `create organization ${label}`,
          organization.error ?? "missing organization",
        );
      }

      const role = await service
        .from("roles")
        .insert({
          organization_id: organization.data.id,
          key: "owner",
          name: "Organization Owner",
          is_system: true,
          created_by: userId,
        })
        .select("id")
        .single();
      if (role.error || !role.data) {
        throw failureMessage(
          `create owner role ${label}`,
          role.error ?? "missing role",
        );
      }

      const permissions = await service
        .from("permissions")
        .select("id,key")
        .in("key", [
          "ai.use",
          "audit.read",
          "customers.delete",
          "customers.read",
          "customers.write",
          "organization.read",
        ]);
      if (permissions.error || permissions.data?.length !== 6) {
        throw failureMessage(
          `load permissions ${label}`,
          permissions.error ?? "expected six seeded permissions",
        );
      }

      const rolePermissions = await service.from("role_permissions").insert(
        permissions.data.map((permission) => ({
          organization_id: organization.data.id,
          role_id: role.data.id,
          permission_id: permission.id,
          created_by: userId,
        })),
      );
      if (rolePermissions.error) {
        throw failureMessage(
          `grant owner permissions ${label}`,
          rolePermissions.error,
        );
      }

      const membership = await service
        .from("memberships")
        .insert({
          organization_id: organization.data.id,
          user_id: userId,
          role_id: role.data.id,
          data_scope: "all",
          status: "active",
          joined_at: new Date().toISOString(),
          created_by: userId,
        })
        .select("id")
        .single();
      if (membership.error || !membership.data) {
        throw failureMessage(
          `create membership ${label}`,
          membership.error ?? "missing membership",
        );
      }

      const professionalPlan = await service
        .from("plans")
        .select("id")
        .eq("key", "professional")
        .single();
      if (professionalPlan.error || !professionalPlan.data) {
        throw failureMessage(
          `load professional plan ${label}`,
          professionalPlan.error ?? "missing professional plan",
        );
      }

      const subscription = await service.from("subscriptions").insert({
        organization_id: organization.data.id,
        plan_id: professionalPlan.data.id,
        provider: "internal",
        status: "active",
        current_period_start: new Date().toISOString(),
        current_period_end: new Date(
          Date.now() + 24 * 60 * 60 * 1000,
        ).toISOString(),
        created_by: userId,
      });
      if (subscription.error) {
        throw failureMessage(
          `create subscription ${label}`,
          subscription.error,
        );
      }

      const featureFlag = await service.from("feature_flags").insert({
        organization_id: organization.data.id,
        key: "ai",
        enabled: label === "a",
        created_by: userId,
      });
      if (featureFlag.error) {
        throw failureMessage(`create AI flag ${label}`, featureFlag.error);
      }

      const userClient = createClient(supabaseUrl!, anonKey!, clientOptions());
      const signedIn = await userClient.auth.signInWithPassword({
        email,
        password,
      });
      if (signedIn.error) {
        throw failureMessage(`sign in ${label}`, signedIn.error);
      }

      const customer = await userClient.rpc("create_customer", {
        p_organization_id: organization.data.id,
        p_customer: {
          code: `RLS-${label.toUpperCase()}-${runId}`,
          name: `Customer ${label.toUpperCase()}`,
        },
      });
      if (customer.error || !customer.data) {
        throw failureMessage(
          `create customer ${label}`,
          customer.error ?? "missing customer",
        );
      }

      const customerRow = Array.isArray(customer.data)
        ? customer.data[0]
        : customer.data;
      const fixture: Fixture = {
        userId,
        organizationId: organization.data.id,
        roleId: role.data.id,
        membershipId: membership.data.id,
        customerId: customerRow.id as string,
        email,
      };
      fixtures.push(fixture);
      return { fixture, userClient };
    }

    beforeAll(async () => {
      service = createClient(
        supabaseUrl!,
        serviceRoleKey!,
        clientOptions(),
      );
      const a = await provisionTenant("a");
      const b = await provisionTenant("b");
      tenantA = a.userClient;
      tenantB = b.userClient;
    }, 30_000);

    afterAll(async () => {
      if (!service) return;

      const organizationIds = fixtures.map(
        (fixture) => fixture.organizationId,
      );
      const userIds = fixtures.map((fixture) => fixture.userId);

      if (organizationIds.length > 0) {
        await service
          .from("customers")
          .delete()
          .in("organization_id", organizationIds);
        await service
          .from("feature_flags")
          .delete()
          .in("organization_id", organizationIds);
        await service
          .from("subscriptions")
          .delete()
          .in("organization_id", organizationIds);
        await service
          .from("memberships")
          .delete()
          .in("organization_id", organizationIds);
        await service
          .from("role_permissions")
          .delete()
          .in("organization_id", organizationIds);
        await service
          .from("roles")
          .delete()
          .in("organization_id", organizationIds);
        await service
          .from("audit_logs")
          .delete()
          .in("organization_id", organizationIds);
        await service
          .from("organizations")
          .delete()
          .in("id", organizationIds);
      }

      if (userIds.length > 0) {
        await service.from("profiles").delete().in("id", userIds);
        await Promise.allSettled(
          userIds.map((userId) => service.auth.admin.deleteUser(userId)),
        );
      }
    }, 30_000);

    it("shows each owner only their own organization and scoped records", async () => {
      const [a, b] = fixtures;

      const aOrganizations = await tenantA
        .from("organizations")
        .select("id")
        .order("id");
      expect(aOrganizations.error).toBeNull();
      expect(aOrganizations.data?.map((row) => row.id)).toEqual([
        a.organizationId,
      ]);

      const bOrganizations = await tenantB
        .from("organizations")
        .select("id")
        .order("id");
      expect(bOrganizations.error).toBeNull();
      expect(bOrganizations.data?.map((row) => row.id)).toEqual([
        b.organizationId,
      ]);

      const aCustomers = await tenantA
        .from("customers")
        .select("id,organization_id")
        .order("id");
      expect(aCustomers.error).toBeNull();
      expect(aCustomers.data).toEqual([
        { id: a.customerId, organization_id: a.organizationId },
      ]);

      const bCustomers = await tenantB
        .from("customers")
        .select("id,organization_id")
        .order("id");
      expect(bCustomers.error).toBeNull();
      expect(bCustomers.data).toEqual([
        { id: b.customerId, organization_id: b.organizationId },
      ]);
    });

    it("returns no cross-tenant rows, including audit records", async () => {
      const [a, b] = fixtures;

      const hiddenCustomer = await tenantA
        .from("customers")
        .select("id")
        .eq("id", b.customerId);
      expect(hiddenCustomer.error).toBeNull();
      expect(hiddenCustomer.data).toEqual([]);

      const auditRows = await tenantA
        .from("audit_logs")
        .select("organization_id");
      expect(auditRows.error).toBeNull();
      expect(auditRows.data?.length).toBeGreaterThan(0);
      expect(
        auditRows.data?.every(
          (row) => row.organization_id === a.organizationId,
        ),
      ).toBe(true);
    });

    it("rejects cross-tenant insert and transactional RPC calls", async () => {
      const [a, b] = fixtures;

      const directInsert = await tenantA.from("customers").insert({
        organization_id: b.organizationId,
        code: `CROSS-${runId}`,
        name: "Must not be inserted",
        created_by: a.userId,
      });
      expect(directInsert.error).not.toBeNull();

      const rpcInsert = await tenantA.rpc("create_customer", {
        p_organization_id: b.organizationId,
        p_customer: {
          code: `CROSS-RPC-${runId}`,
          name: "Must not be inserted through RPC",
        },
      });
      expect(rpcInsert.error).not.toBeNull();

      const serviceCheck = await service
        .from("customers")
        .select("id")
        .eq("organization_id", b.organizationId)
        .in("code", [`CROSS-${runId}`, `CROSS-RPC-${runId}`]);
      expect(serviceCheck.error).toBeNull();
      expect(serviceCheck.data).toEqual([]);
    });

    it("cannot update or delete another tenant's row", async () => {
      const [, b] = fixtures;

      const update = await tenantA
        .from("customers")
        .update({ name: "Cross-tenant tamper" })
        .eq("id", b.customerId)
        .select("id");
      expect(update.error).toBeNull();
      expect(update.data).toEqual([]);

      const remove = await tenantA
        .from("customers")
        .delete()
        .eq("id", b.customerId)
        .select("id");
      expect(remove.error).toBeNull();
      expect(remove.data).toEqual([]);

      const unchanged = await service
        .from("customers")
        .select("name")
        .eq("id", b.customerId)
        .single();
      expect(unchanged.error).toBeNull();
      expect(unchanged.data?.name).toBe("Customer B");
    });

    it("checks AI entitlement without exposing billing or another tenant", async () => {
      const [a, b] = fixtures;

      const hiddenSubscription = await tenantA
        .from("subscriptions")
        .select("id")
        .eq("organization_id", a.organizationId);
      expect(hiddenSubscription.error).toBeNull();
      expect(hiddenSubscription.data).toEqual([]);

      const ownEnabled = await tenantA.rpc("is_feature_enabled", {
        p_organization_id: a.organizationId,
        p_feature_key: "ai",
      });
      expect(ownEnabled.error).toBeNull();
      expect(ownEnabled.data).toBe(true);

      const otherTenant = await tenantA.rpc("is_feature_enabled", {
        p_organization_id: b.organizationId,
        p_feature_key: "ai",
      });
      expect(otherTenant.error).toBeNull();
      expect(otherTenant.data).toBe(false);

      const disabled = await tenantB.rpc("is_feature_enabled", {
        p_organization_id: b.organizationId,
        p_feature_key: "ai",
      });
      expect(disabled.error).toBeNull();
      expect(disabled.data).toBe(false);

      const unsupported = await tenantA.rpc("is_feature_enabled", {
        p_organization_id: a.organizationId,
        p_feature_key: "unknown",
      });
      expect(unsupported.error).toBeNull();
      expect(unsupported.data).toBe(false);
    });
  },
);
