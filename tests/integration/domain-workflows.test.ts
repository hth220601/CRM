// @vitest-environment node

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const supabaseUrl =
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasIntegrationEnvironment = Boolean(
  supabaseUrl && anonKey && serviceRoleKey,
);

type RpcRecord = Record<string, unknown>;

type TenantFixture = {
  userId: string;
  email: string;
  organizationId: string;
  roleId: string;
  membershipId: string;
  pipelineId: string;
  leadStageId: string;
  qualifiedStageId: string;
  unitId: string;
  productId: string;
  customerIds: [string, string];
  client: SupabaseClient;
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

function messageOf(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return String(error);
}

function fail(label: string, error: unknown): never {
  throw new Error(`${label}: ${messageOf(error)}`);
}

function rpcRecord(data: unknown, label: string): RpcRecord {
  const record = Array.isArray(data) ? data[0] : data;
  if (!record || typeof record !== "object") {
    fail(label, "RPC returned no record");
  }
  return record as RpcRecord;
}

function idFrom(record: RpcRecord, key = "id") {
  const value = record[key];
  if (typeof value !== "string") fail(`read ${key}`, "expected UUID string");
  return value;
}

describe.skipIf(!hasIntegrationEnvironment).sequential(
  "Supabase production domain workflows",
  () => {
    const runId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const password = `Domain-${crypto.randomUUID()}-aA1!`;
    const fixtures: TenantFixture[] = [];
    const createdUsers: Array<{ id: string; email: string }> = [];
    const createdOrganizationIds: string[] = [];
    let service: SupabaseClient;
    let tenantA: TenantFixture;
    let tenantB: TenantFixture;

    async function insertOne(
      table: string,
      values: Record<string, unknown>,
      label: string,
    ) {
      let result = await service
        .from(table)
        .insert(values)
        .select("*")
        .single();
      if (result.error?.message.includes("JWT issued at future")) {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        result = await service
          .from(table)
          .insert(values)
          .select("*")
          .single();
      }
      if (result.error || !result.data) {
        fail(label, result.error ?? "insert returned no row");
      }
      return result.data as RpcRecord;
    }

    async function provisionTenant(label: "a" | "b") {
      const email = `domain-${runId}-${label}@example.invalid`;
      const createdUser = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          display_name: `Domain Tenant ${label.toUpperCase()}`,
        },
      });
      if (createdUser.error || !createdUser.data.user) {
        fail(
          `create auth user ${label}`,
          createdUser.error ?? "missing user",
        );
      }
      const userId = createdUser.data.user.id;
      createdUsers.push({ id: userId, email });

      const organization = await insertOne(
        "organizations",
        {
          slug: `domain-${runId}-${label}`.toLowerCase(),
          name: `Domain Tenant ${label.toUpperCase()}`,
          status: "active",
          created_by: userId,
        },
        `create organization ${label}`,
      );
      const organizationId = idFrom(organization);
      createdOrganizationIds.push(organizationId);

      await insertOne(
        "organization_settings",
        {
          organization_id: organizationId,
          workspace_name: `Domain Tenant ${label.toUpperCase()}`,
          legal_name: `Domain Tenant ${label.toUpperCase()} LLC`,
          created_by: userId,
        },
        `create organization settings ${label}`,
      );

      const role = await insertOne(
        "roles",
        {
          organization_id: organizationId,
          key: "owner",
          name: "Organization Owner",
          is_system: true,
          created_by: userId,
        },
        `create role ${label}`,
      );
      const roleId = idFrom(role);

      const permissions = await service.from("permissions").select("id");
      if (permissions.error || !permissions.data?.length) {
        fail(
          `load permissions ${label}`,
          permissions.error ?? "no seeded permissions",
        );
      }
      const rolePermissions = await service.from("role_permissions").insert(
        permissions.data.map((permission) => ({
          organization_id: organizationId,
          role_id: roleId,
          permission_id: permission.id,
          created_by: userId,
        })),
      );
      if (rolePermissions.error) {
        fail(`grant permissions ${label}`, rolePermissions.error);
      }

      const membership = await insertOne(
        "memberships",
        {
          organization_id: organizationId,
          user_id: userId,
          role_id: roleId,
          data_scope: "all",
          status: "active",
          joined_at: new Date().toISOString(),
          created_by: userId,
        },
        `create membership ${label}`,
      );
      const membershipId = idFrom(membership);

      const plan = await service
        .from("plans")
        .select("id")
        .eq("key", "professional")
        .single();
      if (plan.error || !plan.data) {
        fail(
          `load professional plan ${label}`,
          plan.error ?? "missing professional plan",
        );
      }
      await insertOne(
        "subscriptions",
        {
          organization_id: organizationId,
          plan_id: plan.data.id,
          provider: "internal",
          status: "active",
          current_period_start: new Date().toISOString(),
          current_period_end: new Date(
            Date.now() + 30 * 86_400_000,
          ).toISOString(),
          created_by: userId,
        },
        `create subscription ${label}`,
      );

      const pipeline = await insertOne(
        "pipelines",
        {
          organization_id: organizationId,
          key: "default",
          name: "Integration pipeline",
          is_default: true,
          created_by: userId,
        },
        `create pipeline ${label}`,
      );
      const pipelineId = idFrom(pipeline);

      const stages = await service
        .from("pipeline_stages")
        .insert([
          {
            organization_id: organizationId,
            pipeline_id: pipelineId,
            key: "lead",
            name: "Lead",
            probability: 10,
            stage_type: "open",
            sort_order: 10,
            created_by: userId,
          },
          {
            organization_id: organizationId,
            pipeline_id: pipelineId,
            key: "qualified",
            name: "Qualified",
            probability: 35,
            stage_type: "open",
            sort_order: 20,
            created_by: userId,
          },
        ])
        .select("id,key");
      if (stages.error || stages.data?.length !== 2) {
        fail(
          `create pipeline stages ${label}`,
          stages.error ?? "expected two stages",
        );
      }
      const leadStageId = stages.data.find((stage) => stage.key === "lead")?.id;
      const qualifiedStageId = stages.data.find(
        (stage) => stage.key === "qualified",
      )?.id;
      if (!leadStageId || !qualifiedStageId) {
        fail(`resolve pipeline stages ${label}`, "stage IDs are missing");
      }

      const unit = await insertOne(
        "units_of_measure",
        {
          organization_id: organizationId,
          code: "EA",
          name: "Each",
        },
        `create unit ${label}`,
      );
      const unitId = idFrom(unit);

      const sequences = await service.from("number_sequences").insert(
        ["customer", "opportunity", "quotation", "order"].map(
          (entityType) => ({
            organization_id: organizationId,
            entity_type: entityType,
            prefix: entityType.slice(0, 3).toUpperCase(),
            date_pattern: "YYYY",
            created_by: userId,
          }),
        ),
      );
      if (sequences.error) {
        fail(`create number sequences ${label}`, sequences.error);
      }

      const product = await insertOne(
        "products",
        {
          organization_id: organizationId,
          sku: `SKU-${runId}-${label}`,
          name: `Integration product ${label.toUpperCase()}`,
          unit_of_measure_id: unitId,
          sale_price: 100_000,
          currency_code: "VND",
          vat_rate: 10,
          business_status: "active",
          created_by: userId,
          updated_by: userId,
        },
        `create product ${label}`,
      );
      const productId = idFrom(product);

      const client = createClient(supabaseUrl!, anonKey!, clientOptions());
      const signIn = await client.auth.signInWithPassword({ email, password });
      if (signIn.error) fail(`sign in ${label}`, signIn.error);

      const createdCustomers: string[] = [];
      for (const customerNumber of [1, 2]) {
        const customer = await client.rpc("create_customer", {
          p_organization_id: organizationId,
          p_customer: {
            code: `DOM-${label.toUpperCase()}-${customerNumber}-${runId}`,
            name: `Domain customer ${label.toUpperCase()} ${customerNumber}`,
            tax_id: `01012345${String(customerNumber).padStart(2, "0")}`,
          },
        });
        if (customer.error || !customer.data) {
          fail(
            `create customer ${label}-${customerNumber}`,
            customer.error ?? "RPC returned no customer",
          );
        }
        createdCustomers.push(idFrom(rpcRecord(customer.data, "customer")));
      }

      const fixture: TenantFixture = {
        userId,
        email,
        organizationId,
        roleId,
        membershipId,
        pipelineId,
        leadStageId,
        qualifiedStageId,
        unitId,
        productId,
        customerIds: [createdCustomers[0], createdCustomers[1]],
        client,
      };
      fixtures.push(fixture);
      return fixture;
    }

    async function cleanupOrganization(organizationId: string) {
      const result = await service.rpc("purge_integration_test_tenant", {
        p_organization_id: organizationId,
      });
      if (result.error) fail("purge integration tenant", result.error);
    }

    beforeAll(async () => {
      service = createClient(
        supabaseUrl!,
        serviceRoleKey!,
        clientOptions(),
      );
      tenantA = await provisionTenant("a");
      tenantB = await provisionTenant("b");
    }, 45_000);

    afterAll(async () => {
      if (!service) return;

      const cleanupResults = await Promise.allSettled(
        createdOrganizationIds.map((organizationId) =>
          cleanupOrganization(organizationId),
        ),
      );
      const cleanupFailures = cleanupResults.flatMap((result) =>
        result.status === "rejected" ? [messageOf(result.reason)] : [],
      );

      for (const user of createdUsers) {
        const deletedProfile = await service
          .from("profiles")
          .delete()
          .eq("id", user.id);
        if (deletedProfile.error) {
          cleanupFailures.push(
            `profile ${user.email}: ${deletedProfile.error.message}`,
          );
        }
        const deletedUser = await service.auth.admin.deleteUser(user.id);
        if (deletedUser.error) {
          cleanupFailures.push(
            `auth user ${user.email}: ${deletedUser.error.message}`,
          );
        }
      }

      if (cleanupFailures.length > 0) {
        throw new Error(cleanupFailures.join("\n"));
      }
    }, 45_000);

    it("enforces tenant tax-code policy and exact duplicate race protection", async () => {
      const missingTaxCode = await tenantA.client.rpc("create_customer", {
        p_organization_id: tenantA.organizationId,
        p_customer: {
          code: `NO-TAX-${runId}`,
          name: "Business customer without tax code",
        },
      });
      expect(missingTaxCode.error?.message).toContain(
        "Vui lòng nhập mã số thuế",
      );

      const individualType = await tenantA.client
        .from("customer_types")
        .select("id")
        .eq("organization_id", tenantA.organizationId)
        .eq("key", "individual")
        .single();
      expect(individualType.error).toBeNull();

      const individual = await tenantA.client.rpc("create_customer", {
        p_organization_id: tenantA.organizationId,
        p_customer: {
          code: `INDIVIDUAL-${runId}`,
          name: "Individual customer without tax code",
          customer_type_id: individualType.data!.id,
        },
      });
      expect(individual.error).toBeNull();
      const individualId = idFrom(rpcRecord(individual.data, "individual"));

      const duplicate = await tenantA.client.rpc("create_customer", {
        p_organization_id: tenantA.organizationId,
        p_customer: {
          code: `DUPLICATE-${runId}`,
          name: "Exact duplicate tax code",
          tax_id: "0101234501",
        },
      });
      expect(duplicate.error).not.toBeNull();

      const approvedDuplicate = await tenantA.client.rpc(
        "create_customer_with_duplicate_override",
        {
          p_organization_id: tenantA.organizationId,
          p_customer: {
            code: `APPROVED-DUPLICATE-${runId}`,
            name: "Approved exact duplicate",
            tax_id: "0101234501",
          },
          p_tag_ids: [],
          p_duplicate_reference_id: tenantA.customerIds[0],
          p_reason: "Separate legal profile approved by integration test",
        },
      );
      expect(approvedDuplicate.error).toBeNull();
      const approvedDuplicateId = idFrom(
        rpcRecord(approvedDuplicate.data, "approved duplicate"),
      );
      const overrideMetadata = await tenantA.client
        .from("customers")
        .select(
          "duplicate_reference_id,duplicate_override_reason,duplicate_override_by,duplicate_override_at",
        )
        .eq("organization_id", tenantA.organizationId)
        .eq("id", approvedDuplicateId)
        .single();
      expect(overrideMetadata.error).toBeNull();
      expect(overrideMetadata.data).toMatchObject({
        duplicate_reference_id: tenantA.customerIds[0],
        duplicate_override_by: tenantA.userId,
      });
      expect(overrideMetadata.data?.duplicate_override_at).toEqual(
        expect.any(String),
      );

      const raceTaxCode = "0107777777";
      const raceResults = await Promise.all([
        tenantA.client.rpc("create_customer", {
          p_organization_id: tenantA.organizationId,
          p_customer: {
            code: `RACE-A-${runId}`,
            name: "Race customer A",
            tax_id: raceTaxCode,
          },
        }),
        tenantA.client.rpc("create_customer", {
          p_organization_id: tenantA.organizationId,
          p_customer: {
            code: `RACE-B-${runId}`,
            name: "Race customer B",
            tax_id: raceTaxCode,
          },
        }),
      ]);
      expect(raceResults.filter((result) => !result.error)).toHaveLength(1);
      expect(raceResults.filter((result) => result.error)).toHaveLength(1);

      const raceWinner = raceResults.find((result) => !result.error)!;
      const raceWinnerId = idFrom(rpcRecord(raceWinner.data, "race winner"));
      const cleanup = await tenantA.client
        .from("customers")
        .update({
          deleted_at: new Date().toISOString(),
          updated_by: tenantA.userId,
        })
        .in("id", [individualId, raceWinnerId, approvedDuplicateId]);
      expect(cleanup.error).toBeNull();

      const sameTaxAcrossTenants = await tenantB.client
        .from("customers")
        .select("id")
        .eq("normalized_tax_code", "0101234501");
      expect(sameTaxAcrossTenants.error).toBeNull();
      expect(sameTaxAcrossTenants.data).toHaveLength(1);
    });

    it("searches customers without Vietnamese accents and tolerates a light typo", async () => {
      const created = await tenantA.client.rpc("create_customer", {
        p_organization_id: tenantA.organizationId,
        p_customer: {
          code: `CHO-RAY-${runId}`,
          name: "Bệnh viện Chợ Rẫy",
          short_name: "BV Chợ Rẫy",
          tax_id: "0108888888",
          phone: "090 123 45 67",
        },
      });
      expect(created.error).toBeNull();
      const customerId = idFrom(rpcRecord(created.data, "search customer"));

      for (const query of ["cho ray", "benh vien cho rai", "bv cho ray", "0901234567"]) {
        const result = await tenantA.client.rpc("search_customers", {
          p_organization_id: tenantA.organizationId,
          p_query: query,
          p_limit: 20,
        });
        expect(result.error).toBeNull();
        expect(
          result.data?.some((row: { id: string }) => row.id === customerId),
        ).toBe(true);
      }

      const globalResult = await tenantA.client.rpc("global_search_v2", {
        p_organization_id: tenantA.organizationId,
        p_query: "cho ray",
        p_limit: 20,
      });
      expect(globalResult.error).toBeNull();
      expect(
        globalResult.data?.some(
          (row: { entity_id: string; entity_type: string }) =>
            row.entity_type === "customer" && row.entity_id === customerId,
        ),
      ).toBe(true);

      const crossTenant = await tenantB.client.rpc("search_customers", {
        p_organization_id: tenantB.organizationId,
        p_query: "cho ray",
        p_limit: 20,
      });
      expect(crossTenant.error).toBeNull();
      expect(
        crossTenant.data?.some(
          (row: { id: string }) => row.id === customerId,
        ),
      ).toBe(false);
      const crossGlobal = await tenantB.client.rpc("global_search_v2", {
        p_organization_id: tenantB.organizationId,
        p_query: "cho ray",
        p_limit: 20,
      });
      expect(crossGlobal.error).toBeNull();
      expect(
        crossGlobal.data?.some(
          (row: { entity_id: string }) => row.entity_id === customerId,
        ),
      ).toBe(false);

      const cleanup = await tenantA.client
        .from("customers")
        .update({
          deleted_at: new Date().toISOString(),
          updated_by: tenantA.userId,
        })
        .eq("id", customerId);
      expect(cleanup.error).toBeNull();
    });

    it("creates contact and opportunity, then moves stage transactionally", async () => {
      const contact = await tenantA.client
        .from("contacts")
        .insert({
          organization_id: tenantA.organizationId,
          customer_id: tenantA.customerIds[0],
          owner_membership_id: tenantA.membershipId,
          full_name: "Integration contact",
          email: `contact-${runId}@example.invalid`,
          is_primary: true,
          status: "active",
          created_by: tenantA.userId,
          updated_by: tenantA.userId,
        })
        .select("id")
        .single();
      expect(contact.error).toBeNull();
      expect(contact.data?.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      const quickActionAudit = await tenantA.client.rpc(
        "record_customer_quick_action",
        {
          p_organization_id: tenantA.organizationId,
          p_customer_id: tenantA.customerIds[0],
          p_entity_type: "contact",
          p_entity_id: contact.data!.id,
        },
      );
      expect(quickActionAudit.error).toBeNull();
      const auditRow = await tenantA.client
        .from("audit_logs")
        .select("action,entity_type,entity_id,metadata")
        .eq("organization_id", tenantA.organizationId)
        .eq("action", "quick_create")
        .eq("entity_id", contact.data!.id)
        .single();
      expect(auditRow.error).toBeNull();
      expect(auditRow.data).toMatchObject({
        action: "quick_create",
        entity_type: "contact",
        entity_id: contact.data!.id,
        metadata: { source: "customer_workspace" },
      });

      const nextNumber = await tenantA.client.rpc("next_document_number", {
        p_organization_id: tenantA.organizationId,
        p_entity_type: "opportunity",
      });
      expect(nextNumber.error).toBeNull();
      expect(nextNumber.data).toEqual(expect.any(String));

      const opportunity = await tenantA.client
        .from("opportunities")
        .insert({
          organization_id: tenantA.organizationId,
          code: nextNumber.data,
          name: "Integration opportunity",
          customer_id: tenantA.customerIds[0],
          primary_contact_id: contact.data!.id,
          pipeline_id: tenantA.pipelineId,
          stage_id: tenantA.leadStageId,
          owner_membership_id: tenantA.membershipId,
          expected_value: 500_000,
          currency_code: "VND",
          probability: 10,
          created_by: tenantA.userId,
          updated_by: tenantA.userId,
        })
        .select("id")
        .single();
      expect(opportunity.error).toBeNull();

      const transition = await tenantA.client.rpc(
        "transition_opportunity_stage",
        {
          p_organization_id: tenantA.organizationId,
          p_opportunity_id: opportunity.data!.id,
          p_stage_id: tenantA.qualifiedStageId,
          p_reason: "Integration stage transition",
        },
      );
      expect(transition.error).toBeNull();
      expect(rpcRecord(transition.data, "stage transition").stage_id).toBe(
        tenantA.qualifiedStageId,
      );

      const history = await tenantA.client
        .from("opportunity_stage_history")
        .select("from_stage_id,to_stage_id,reason")
        .eq("opportunity_id", opportunity.data!.id)
        .eq("to_stage_id", tenantA.qualifiedStageId)
        .single();
      expect(history.error).toBeNull();
      expect(history.data).toMatchObject({
        from_stage_id: tenantA.leadStageId,
        to_stage_id: tenantA.qualifiedStageId,
        reason: "Integration stage transition",
      });

      const stageNotification = await tenantA.client
        .from("notifications")
        .select("type,recipient_user_id,related_entity_id")
        .eq("type", "opportunity_stage_changed")
        .eq("related_entity_id", opportunity.data!.id)
        .single();
      expect(stageNotification.error).toBeNull();
      expect(stageNotification.data).toMatchObject({
        type: "opportunity_stage_changed",
        recipient_user_id: tenantA.userId,
        related_entity_id: opportunity.data!.id,
      });

      const crossTenantTransition = await tenantB.client.rpc(
        "transition_opportunity_stage",
        {
          p_organization_id: tenantA.organizationId,
          p_opportunity_id: opportunity.data!.id,
          p_stage_id: tenantA.leadStageId,
          p_reason: "Cross-tenant attempt",
        },
      );
      expect(crossTenantTransition.error).not.toBeNull();
    });

    it("runs quotation approval, order conversion and allocated payment RPCs", async () => {
      const contact = await tenantA.client
        .from("contacts")
        .select("id")
        .eq("customer_id", tenantA.customerIds[0])
        .limit(1)
        .single();
      const opportunity = await tenantA.client
        .from("opportunities")
        .select("id")
        .eq("customer_id", tenantA.customerIds[0])
        .limit(1)
        .single();
      expect(contact.error).toBeNull();
      expect(opportunity.error).toBeNull();

      const approvalRule = await insertOne(
        "approval_rules",
        {
          organization_id: tenantA.organizationId,
          name: "Integration approval",
          applies_to: "quotation",
          minimum_total: 0,
          currency_code: "VND",
          priority: 100,
          is_active: true,
          created_by: tenantA.userId,
          updated_by: tenantA.userId,
        },
        "create approval rule",
      );
      await insertOne(
        "approval_rule_steps",
        {
          organization_id: tenantA.organizationId,
          approval_rule_id: idFrom(approvalRule),
          step_number: 1,
          approver_membership_id: tenantA.membershipId,
          required_approvals: 1,
        },
        "create approval step",
      );

      const quotation = await tenantA.client.rpc("create_quotation", {
        p_organization_id: tenantA.organizationId,
        p_customer_id: tenantA.customerIds[0],
        p_contact_id: contact.data!.id,
        p_opportunity_id: opportunity.data!.id,
        p_items: [
          {
            product_id: tenantA.productId,
            quantity: 2,
            unit_price: 100_000,
            discount_type: "percentage",
            discount_value: 0,
            vat_rate: 10,
          },
        ],
        p_valid_until: new Date(Date.now() + 30 * 86_400_000)
          .toISOString()
          .slice(0, 10),
        p_currency_code: "VND",
        p_shipping_amount: 0,
        p_payment_terms: "Thanh toán trong 30 ngày",
        p_delivery_terms: "Giao tại kho khách hàng",
        p_notes: "Integration quotation",
      });
      expect(quotation.error).toBeNull();
      const quotationRow = rpcRecord(quotation.data, "create quotation");
      const quotationId = idFrom(quotationRow, "quotation_id");
      const grandTotal = Number(quotationRow.grand_total);
      expect(grandTotal).toBeGreaterThan(0);

      const submit = await tenantA.client.rpc("submit_quotation", {
        p_organization_id: tenantA.organizationId,
        p_quotation_id: quotationId,
        p_reason: "Integration approval request",
      });
      expect(submit.error).toBeNull();
      expect(rpcRecord(submit.data, "submit quotation").status).toBe(
        "pending_approval",
      );

      const request = await tenantA.client
        .from("approval_requests")
        .select("id,status")
        .eq("quotation_id", quotationId)
        .single();
      expect(request.error).toBeNull();
      expect(request.data?.status).toBe("pending");

      const directDecision = await tenantA.client
        .from("approval_decisions")
        .insert({
          organization_id: tenantA.organizationId,
          approval_request_id: request.data!.id,
          step_number: 1,
          approver_membership_id: tenantA.membershipId,
          decision: "approved",
          comment: "Direct history mutation must be rejected",
        });
      expect(directDecision.error).not.toBeNull();

      const approve = await tenantA.client.rpc("approve_quotation", {
        p_organization_id: tenantA.organizationId,
        p_approval_request_id: request.data!.id,
        p_comment: "Approved by integration test",
      });
      expect(approve.error).toBeNull();
      expect(rpcRecord(approve.data, "approve quotation").status).toBe(
        "approved",
      );

      const convert = await tenantA.client.rpc(
        "convert_quotation_to_order",
        {
          p_organization_id: tenantA.organizationId,
          p_quotation_id: quotationId,
          p_expected_delivery_date: new Date(Date.now() + 14 * 86_400_000)
            .toISOString()
            .slice(0, 10),
        },
      );
      expect(convert.error).toBeNull();
      expect(convert.data).toEqual(expect.any(String));
      const orderId = convert.data as string;

      const order = await tenantA.client
        .from("orders")
        .select("id,source_quotation_id,grand_total")
        .eq("id", orderId)
        .single();
      expect(order.error).toBeNull();
      expect(order.data).toMatchObject({
        id: orderId,
        source_quotation_id: quotationId,
      });

      const [directPaymentStatus, directDeliveryStatus] = await Promise.all([
        tenantA.client
          .from("orders")
          .update({ payment_status: "paid" })
          .eq("id", orderId),
        tenantA.client
          .from("orders")
          .update({ delivery_status: "delivered" })
          .eq("id", orderId),
      ]);
      expect(directPaymentStatus.error).not.toBeNull();
      expect(directDeliveryStatus.error).not.toBeNull();

      const directReceivable = await tenantA.client.from("receivables").insert({
        organization_id: tenantA.organizationId,
        order_id: orderId,
        customer_id: tenantA.customerIds[0],
        due_date: new Date().toISOString().slice(0, 10),
        original_amount: grandTotal,
        outstanding_amount: grandTotal,
        currency_code: "VND",
        status: "open",
        created_by: tenantA.userId,
        updated_by: tenantA.userId,
      });
      expect(directReceivable.error).not.toBeNull();

      const receivable = await insertOne(
        "receivables",
        {
          organization_id: tenantA.organizationId,
          order_id: orderId,
          customer_id: tenantA.customerIds[0],
          due_date: new Date().toISOString().slice(0, 10),
          original_amount: grandTotal,
          outstanding_amount: grandTotal,
          currency_code: "VND",
          status: "open",
          created_by: tenantA.userId,
          updated_by: tenantA.userId,
        },
        "create receivable",
      );

      const payment = await tenantA.client.rpc("post_payment", {
        p_organization_id: tenantA.organizationId,
        p_customer_id: tenantA.customerIds[0],
        p_amount: grandTotal,
        p_currency_code: "VND",
        p_received_at: new Date().toISOString(),
        p_payment_method: "bank_transfer",
        p_reference_number: `REF-${runId}`,
        p_allocations: [
          { receivable_id: idFrom(receivable), amount: grandTotal },
        ],
        p_notes: "Integration payment",
      });
      expect(payment.error).toBeNull();
      expect(payment.data).toEqual(expect.any(String));

      const [paymentRecord, settledReceivable] = await Promise.all([
        tenantA.client
          .from("payments")
          .select("status,amount,unallocated_amount")
          .eq("id", payment.data)
          .single(),
        tenantA.client
          .from("receivables")
          .select("status,outstanding_amount")
          .eq("id", idFrom(receivable))
          .single(),
      ]);
      expect(paymentRecord.error).toBeNull();
      expect(paymentRecord.data?.status).toBe("posted");
      expect(Number(paymentRecord.data?.unallocated_amount)).toBe(0);
      expect(settledReceivable.error).toBeNull();
      expect(settledReceivable.data?.status).toBe("paid");
      expect(Number(settledReceivable.data?.outstanding_amount)).toBe(0);

      const crossTenantQuote = await tenantB.client.rpc("create_quotation", {
        p_organization_id: tenantA.organizationId,
        p_customer_id: tenantA.customerIds[0],
        p_items: [{ product_id: tenantA.productId, quantity: 1 }],
      });
      expect(crossTenantQuote.error).not.toBeNull();

      const crossTenantPayment = await tenantB.client.rpc("post_payment", {
        p_organization_id: tenantA.organizationId,
        p_customer_id: tenantA.customerIds[0],
        p_amount: 1,
        p_currency_code: "VND",
        p_received_at: new Date().toISOString(),
        p_payment_method: "cash",
        p_reference_number: `CROSS-${runId}`,
        p_allocations: [],
      });
      expect(crossTenantPayment.error).not.toBeNull();
    });

    it("commits a staged customer import and merges the result with an audit reason", async () => {
      const importRecord = await insertOne(
        "imports",
        {
          organization_id: tenantA.organizationId,
          entity_type: "customer",
          file_name: `integration-${runId}.csv`,
          status: "dry_run_complete",
          total_rows: 1,
          valid_rows: 1,
          invalid_rows: 0,
          duplicate_rows: 0,
          dry_run_summary: { ready: 1 },
          started_by: tenantA.userId,
        },
        "create import",
      );
      const importId = idFrom(importRecord);
      await insertOne(
        "import_rows",
        {
          organization_id: tenantA.organizationId,
          import_id: importId,
          row_number: 1,
          raw_data: {
            code: `IMP-${runId}`,
            name: "Imported integration customer",
          },
          normalized_data: {
            code: `IMP-${runId}`,
            name: "Imported integration customer",
            email: `imported-${runId}@example.invalid`,
            tax_id: "0101234503",
          },
          status: "valid",
          errors: [],
          warnings: [],
        },
        "create import row",
      );

      const commit = await tenantA.client.rpc("commit_customer_import", {
        p_organization_id: tenantA.organizationId,
        p_import_id: importId,
      });
      expect(commit.error).toBeNull();
      expect(rpcRecord(commit.data, "commit import")).toMatchObject({
        imported_rows: 1,
        failed_rows: 0,
      });

      const importedLink = await tenantA.client
        .from("import_record_links")
        .select("entity_id")
        .eq("import_id", importId)
        .single();
      expect(importedLink.error).toBeNull();
      expect(importedLink.data?.entity_id).toEqual(expect.any(String));

      const merge = await tenantA.client.rpc("merge_customers", {
        p_organization_id: tenantA.organizationId,
        p_survivor_customer_id: tenantA.customerIds[0],
        p_merged_customer_id: importedLink.data!.entity_id,
        p_field_values: { name: "Domain customer A consolidated" },
        p_reason: "Integration duplicate consolidation",
      });
      expect(merge.error).toBeNull();
      expect(merge.data).toEqual(expect.any(String));

      const [operation, mergedCustomer, survivor] = await Promise.all([
        service
          .from("customer_merge_operations")
          .select("status,reason")
          .eq("id", merge.data)
          .single(),
        service
          .from("customers")
          .select("status,deleted_at")
          .eq("id", importedLink.data!.entity_id)
          .single(),
        tenantA.client
          .from("customers")
          .select("name")
          .eq("id", tenantA.customerIds[0])
          .single(),
      ]);
      expect(operation.error).toBeNull();
      expect(operation.data).toMatchObject({
        status: "completed",
        reason: "Integration duplicate consolidation",
      });
      expect(mergedCustomer.error).toBeNull();
      expect(mergedCustomer.data?.status).toBe("merged");
      expect(mergedCustomer.data?.deleted_at).not.toBeNull();
      expect(survivor.error).toBeNull();
      expect(survivor.data?.name).toBe("Domain customer A consolidated");
    });

    it("imports products by tenant SKU and restores create/update rows on rollback", async () => {
      const importBatch = await insertOne(
        "imports",
        {
          organization_id: tenantA.organizationId,
          entity_type: "product",
          file_name: "integration-products.xlsx",
          file_hash: `integration-${runId}`,
          sheet_name: "Sản phẩm",
          status: "dry_run_complete",
          import_strategy: "update_existing",
          total_rows: 2,
          valid_rows: 1,
          duplicate_rows: 1,
          dry_run_summary: { locale: "vi-VN", strategy: "update_existing" },
          started_by: tenantA.userId,
        },
        "create product import",
      );
      const importId = idFrom(importBatch);
      const newSku = `IMPORTED-${runId}`.toUpperCase();
      const originalProduct = await service
        .from("products")
        .select("name")
        .eq("id", tenantA.productId)
        .single();
      expect(originalProduct.error).toBeNull();
      const insertedRows = await service.from("import_rows").insert([
        {
          organization_id: tenantA.organizationId,
          import_id: importId,
          row_number: 2,
          raw_data: { SKU: newSku, Name: "New imported product" },
          normalized_data: {
            sku: newSku,
            name: "New imported product",
            cost_price: "120000",
            sale_price: "150000",
            currency_code: "VND",
            vat_rate: "10",
            business_status: "active",
          },
          status: "valid",
          errors: [],
          warnings: [],
        },
        {
          organization_id: tenantA.organizationId,
          import_id: importId,
          row_number: 3,
          raw_data: { SKU: `SKU-${runId}-a`, Name: "Updated by import" },
          normalized_data: {
            sku: `SKU-${runId}-a`.toUpperCase(),
            name: "Updated by import",
            sale_price: "175000",
            currency_code: "VND",
            vat_rate: "8",
            business_status: "active",
          },
          status: "duplicate",
          matched_entity_id: tenantA.productId,
          errors: [],
          warnings: [],
        },
      ]);
      expect(insertedRows.error).toBeNull();

      const committed = await tenantA.client.rpc("commit_product_import", {
        p_organization_id: tenantA.organizationId,
        p_import_id: importId,
      });
      expect(committed.error).toBeNull();
      expect(rpcRecord(committed.data, "commit product import")).toMatchObject({
        created_rows: 1,
        updated_rows: 1,
        failed_rows: 0,
      });

      const [createdProduct, updatedProduct, hiddenBatch] = await Promise.all([
        tenantA.client.from("products").select("id,name").eq("sku", newSku).single(),
        tenantA.client.from("products").select("name,sale_price").eq("id", tenantA.productId).single(),
        tenantB.client.from("imports").select("id").eq("id", importId),
      ]);
      expect(createdProduct.error).toBeNull();
      expect(updatedProduct.data).toMatchObject({ name: "Updated by import" });
      expect(hiddenBatch.data).toEqual([]);
      const importedCost = await tenantA.client.from("product_costs")
        .select("amount,source").eq("product_id", createdProduct.data!.id).single();
      expect(importedCost.error).toBeNull();
      expect(Number(importedCost.data?.amount)).toBe(120000);

      const rollback = await tenantA.client.rpc("rollback_product_import", {
        p_organization_id: tenantA.organizationId,
        p_import_id: importId,
        p_reason: "Integration rollback verification",
      });
      expect(rollback.error).toBeNull();
      expect(rpcRecord(rollback.data, "rollback product import")).toMatchObject({
        rolled_back_rows: 2,
        blocked_rows: 0,
      });
      const [rolledCreated, restoredExisting, rolledCost] = await Promise.all([
        service.from("products").select("deleted_at").eq("id", createdProduct.data!.id).single(),
        service.from("products").select("name").eq("id", tenantA.productId).single(),
        service.from("product_costs").select("id").eq("product_id", createdProduct.data!.id),
      ]);
      expect(rolledCreated.data?.deleted_at).not.toBeNull();
      expect(restoredExisting.data?.name).toBe(originalProduct.data?.name);
      expect(rolledCost.data).toEqual([]);
    });

    it("creates tenant-scoped customer comments and validates mentioned members", async () => {
      const created = await tenantA.client.rpc(
        "create_customer_comment_with_mentions",
        {
          p_organization_id: tenantA.organizationId,
          p_customer_id: tenantA.customerIds[0],
          p_content: "Integration mention verification",
          p_mentioned_user_ids: [tenantA.userId],
        },
      );
      expect(created.error).toBeNull();
      expect(created.data).toEqual(expect.any(String));
      const mention = await tenantA.client.from("mentions")
        .select("mentioned_user_id").eq("comment_id", created.data).single();
      expect(mention.error).toBeNull();
      expect(mention.data?.mentioned_user_id).toBe(tenantA.userId);

      const crossTenantMention = await tenantA.client.rpc(
        "create_customer_comment_with_mentions",
        {
          p_organization_id: tenantA.organizationId,
          p_customer_id: tenantA.customerIds[0],
          p_content: "Must reject cross tenant mention",
          p_mentioned_user_ids: [tenantB.userId],
        },
      );
      expect(crossTenantMention.error?.message).toContain(
        "not active members",
      );
    });

    it("accepts a valid invitation without ambiguous membership fields", async () => {
      const email = `domain-${runId}-invitee@example.invalid`;
      const invitedUser = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (invitedUser.error || !invitedUser.data.user) {
        fail("create invited auth user", invitedUser.error ?? "missing user");
      }
      createdUsers.push({ id: invitedUser.data.user.id, email });
      const token = crypto.randomUUID();
      const tokenHash = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(token),
          ),
        ),
      )
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      const inviteeRole = await insertOne(
        "roles",
        {
          organization_id: tenantA.organizationId,
          key: `invitee_${crypto.randomUUID().slice(0, 8)}`,
          name: "Invited integration member",
          is_system: false,
          created_by: tenantA.userId,
        },
        "create invitee role",
      );
      await insertOne(
        "invitations",
        {
          organization_id: tenantA.organizationId,
          email,
          role_id: idFrom(inviteeRole),
          data_scope: "own",
          token_hash: tokenHash,
          status: "pending",
          invited_by: tenantA.userId,
          expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        },
        "create invitation",
      );
      const inviteeClient = createClient(supabaseUrl!, anonKey!, clientOptions());
      const signIn = await inviteeClient.auth.signInWithPassword({ email, password });
      expect(signIn.error).toBeNull();
      const accepted = await inviteeClient.rpc("accept_invitation", {
        p_token: token,
      });
      expect(accepted.error).toBeNull();
      expect(rpcRecord(accepted.data, "accept invitation")).toMatchObject({
        organization_id: tenantA.organizationId,
      });
      const membership = await service.from("memberships").select("status")
        .eq("organization_id", tenantA.organizationId)
        .eq("user_id", invitedUser.data.user.id).single();
      expect(membership.data?.status).toBe("active");
    });

    it("isolates notifications by tenant and recipient", async () => {
      const ownNotification = await insertOne(
        "notifications",
        {
          organization_id: tenantA.organizationId,
          recipient_user_id: tenantA.userId,
          type: "integration_notice",
          title: "Tenant A notification",
          body: "Visible only to tenant A owner",
          action_url: "/app",
          created_by: tenantA.userId,
          deduplication_key: `integration:${runId}:a`,
        },
        "create tenant A notification",
      );
      const otherNotification = await insertOne(
        "notifications",
        {
          organization_id: tenantB.organizationId,
          recipient_user_id: tenantB.userId,
          type: "integration_notice",
          title: "Tenant B notification",
          body: "Visible only to tenant B owner",
          action_url: "/app",
          created_by: tenantB.userId,
          deduplication_key: `integration:${runId}:b`,
        },
        "create tenant B notification",
      );

      const [aOwn, aOther, bOwn, bOther] = await Promise.all([
        tenantA.client
          .from("notifications")
          .select("id,organization_id,recipient_user_id")
          .eq("id", idFrom(ownNotification)),
        tenantA.client
          .from("notifications")
          .select("id")
          .eq("id", idFrom(otherNotification)),
        tenantB.client
          .from("notifications")
          .select("id,organization_id,recipient_user_id")
          .eq("id", idFrom(otherNotification)),
        tenantB.client
          .from("notifications")
          .select("id")
          .eq("id", idFrom(ownNotification)),
      ]);
      expect(aOwn.error).toBeNull();
      expect(aOwn.data).toEqual([
        {
          id: idFrom(ownNotification),
          organization_id: tenantA.organizationId,
          recipient_user_id: tenantA.userId,
        },
      ]);
      expect(aOther.error).toBeNull();
      expect(aOther.data).toEqual([]);
      expect(bOwn.error).toBeNull();
      expect(bOwn.data).toEqual([
        {
          id: idFrom(otherNotification),
          organization_id: tenantB.organizationId,
          recipient_user_id: tenantB.userId,
        },
      ]);
      expect(bOther.error).toBeNull();
      expect(bOther.data).toEqual([]);

      const untrustedGenerator = await tenantA.client.rpc(
        "generate_due_notifications",
        { p_organization_id: tenantA.organizationId },
      );
      expect(untrustedGenerator.error).not.toBeNull();

      const trustedGenerator = await service.rpc(
        "generate_due_notifications",
        { p_organization_id: tenantA.organizationId },
      );
      expect(trustedGenerator.error).toBeNull();
      expect(Number(trustedGenerator.data)).toBeGreaterThanOrEqual(0);
    });

    it("enforces customer usage limits per tenant", async () => {
      const usageLimit = await insertOne(
        "usage_limits",
        {
          organization_id: tenantA.organizationId,
          metric_key: "customers",
          hard_limit: 2,
          period: "lifetime",
          created_by: tenantA.userId,
          updated_by: tenantA.userId,
        },
        "create customer usage limit",
      );
      expect(idFrom(usageLimit)).toEqual(expect.any(String));

      const limitedCreate = await tenantA.client.rpc("create_customer", {
        p_organization_id: tenantA.organizationId,
        p_customer: {
          code: `LIMIT-${runId}`,
          name: "Must be rejected by customer limit",
          tax_id: "0101234504",
        },
      });
      expect(limitedCreate.error).not.toBeNull();
      expect(limitedCreate.error?.message).toContain(
        "usage limit exceeded for metric customers",
      );

      const usageCounter = await tenantA.client
        .from("usage_counters")
        .select("quantity")
        .eq("metric_key", "customers")
        .order("updated_at", { ascending: false })
        .limit(1)
        .single();
      expect(usageCounter.error).toBeNull();
      expect(Number(usageCounter.data?.quantity)).toBe(2);

      const unaffectedTenant = await tenantB.client.rpc("create_customer", {
        p_organization_id: tenantB.organizationId,
        p_customer: {
          code: `UNLIMITED-${runId}`,
          name: "Tenant B remains unaffected",
          tax_id: "0101234504",
        },
      });
      expect(unaffectedTenant.error).toBeNull();
      expect(unaffectedTenant.data).not.toBeNull();

      const forbiddenLimitRead = await tenantB.client
        .from("usage_limits")
        .select("id")
        .eq("id", idFrom(usageLimit));
      expect(forbiddenLimitRead.error).toBeNull();
      expect(forbiddenLimitRead.data).toEqual([]);
    });
  },
);
