// @vitest-environment node

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const supabaseUrl =
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const serviceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
const hasIntegrationEnvironment = Boolean(
  supabaseUrl && anonKey && serviceRoleKey,
);

function clientOptions() {
  return {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  } as const;
}

describe.skipIf(!hasIntegrationEnvironment)(
  "registration workspace onboarding",
  () => {
    const runId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const email = `auth-onboarding-${runId}@example.invalid`;
    const password = `Auth-${crypto.randomUUID()}-aA1!`;
    const workspaceSlug = `domain-${runId}-a`;
    let service: SupabaseClient;
    let userClient: SupabaseClient;
    let userId = "";
    let organizationId = "";

    beforeAll(async () => {
      service = createClient(
        supabaseUrl!,
        serviceRoleKey!,
        clientOptions(),
      );
      const created = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: "Auth Onboarding Test",
          onboarding_intent_version: 1,
          requested_workspace_name: "Auth Onboarding Test",
          requested_workspace_slug: workspaceSlug,
        },
      });
      if (created.error || !created.data.user) {
        throw new Error(
          `create onboarding auth user: ${created.error?.message ?? "missing user"}`,
        );
      }
      userId = created.data.user.id;

      userClient = createClient(supabaseUrl!, anonKey!, clientOptions());
      const signedIn = await userClient.auth.signInWithPassword({ email, password });
      if (signedIn.error) {
        throw new Error(`sign in onboarding user: ${signedIn.error.message}`);
      }
    }, 30_000);

    afterAll(async () => {
      if (!service || !userId) return;
      if (organizationId) {
        const purged = await service.rpc("purge_integration_test_tenant", {
          p_organization_id: organizationId,
        });
        if (purged.error) throw new Error(purged.error.message);
      }
      await service.from("onboarding_requests").delete().eq("auth_user_id", userId);
      await service.from("profiles").delete().eq("id", userId);
      const deleted = await service.auth.admin.deleteUser(userId);
      if (deleted.error) throw new Error(deleted.error.message);
    }, 30_000);

    it("creates the intent from auth metadata and provisions exactly once", async () => {
      const intent = await userClient
        .from("onboarding_requests")
        .select("id, status, requested_workspace_name")
        .eq("auth_user_id", userId)
        .single();
      expect(intent.error).toBeNull();
      expect(intent.data?.status).toBe("pending");

      const [first, second] = await Promise.all([
        userClient.rpc("provision_registration_workspace"),
        userClient.rpc("provision_registration_workspace"),
      ]);
      expect(first.error).toBeNull();
      expect(second.error).toBeNull();

      const firstResult = Array.isArray(first.data) ? first.data[0] : first.data;
      const secondResult = Array.isArray(second.data) ? second.data[0] : second.data;
      expect(firstResult?.provisioning_status).toBe("completed");
      expect(secondResult?.provisioning_status).toBe("completed");
      expect(secondResult?.organization_id).toBe(firstResult?.organization_id);
      organizationId = firstResult?.organization_id as string;

      const memberships = await service
        .from("memberships")
        .select("id, role_id")
        .eq("organization_id", organizationId)
        .eq("user_id", userId);
      expect(memberships.error).toBeNull();
      expect(memberships.data).toHaveLength(1);

      const ownerRole = await service
        .from("roles")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("key", "owner")
        .single();
      expect(ownerRole.error).toBeNull();
      expect(memberships.data?.[0]?.role_id).toBe(ownerRole.data?.id);

      const settings = await service
        .from("organization_settings")
        .select("onboarding_completed_at")
        .eq("organization_id", organizationId)
        .single();
      expect(settings.error).toBeNull();
      expect(settings.data?.onboarding_completed_at).toBeTruthy();
    }, 45_000);
  },
);
