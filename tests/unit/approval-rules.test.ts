// @vitest-environment node

import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { quotationApprovalRuleSchema } from "@/src/lib/validation/approval-rules";

const roleId = "11111111-1111-4111-8111-111111111111";
const memberId = "22222222-2222-4222-8222-222222222222";

function validRule() {
  return {
    ruleId: "",
    name: "Duyệt chiết khấu lớn",
    minimumDiscountPercentage: "15.5",
    maximumMarginPercentage: "20",
    minimumTotal: "100000000",
    currencyCode: "vnd",
    priority: "100",
    isActive: true,
    steps: [
      {
        approverType: "role",
        approverId: roleId,
        requiredApprovals: 2,
      },
      {
        approverType: "membership",
        approverId: memberId,
        requiredApprovals: 1,
      },
    ],
  };
}

describe("quotation approval rule validation", () => {
  it("normalizes thresholds, currency and a multi-step rule", () => {
    const result = quotationApprovalRuleSchema.parse(validRule());

    expect(result).toMatchObject({
      ruleId: null,
      minimumDiscountPercentage: 15.5,
      maximumMarginPercentage: 20,
      minimumTotal: 100_000_000,
      currencyCode: "VND",
      priority: 100,
    });
    expect(result.steps).toHaveLength(2);
  });

  it("allows an explicit catch-all rule with empty thresholds", () => {
    const value = validRule();
    value.minimumDiscountPercentage = "";
    value.maximumMarginPercentage = "";
    value.minimumTotal = "";
    value.currencyCode = "";

    const result = quotationApprovalRuleSchema.parse(value);
    expect(result.minimumDiscountPercentage).toBeNull();
    expect(result.maximumMarginPercentage).toBeNull();
    expect(result.minimumTotal).toBeNull();
    expect(result.currencyCode).toBeNull();
  });

  it("rejects an unsafe approval count for a specific member", () => {
    const value = validRule();
    value.steps[1].requiredApprovals = 2;

    const result = quotationApprovalRuleSchema.safeParse(value);
    expect(result.success).toBe(false);
  });

  it("rejects rules without steps and out-of-range thresholds", () => {
    expect(
      quotationApprovalRuleSchema.safeParse({
        ...validRule(),
        minimumDiscountPercentage: "101",
        steps: [],
      }).success,
    ).toBe(false);
  });
});

describe("quotation approval SQL security contract", () => {
  it("locks direct mutations behind tenant-checked RPCs", async () => {
    const sql = await readFile(
      "supabase/migrations/202607180031_quotation_approval_configuration.sql",
      "utf8",
    );

    expect(sql).toContain(
      "public.has_permission(p_organization_id, 'settings.manage')",
    );
    expect(sql).toContain(
      "approval rule cannot be changed while requests are pending",
    );
    expect(sql).toContain(
      "revoke insert, update, delete on public.approval_rules from anon, authenticated",
    );
    expect(sql).toContain(
      "revoke insert, update, delete on public.approval_rule_steps from anon, authenticated",
    );
    expect(sql).toContain("p.key = 'quotations.approve'");
    expect(sql).toContain("perform public.write_audit_event(");
    expect(sql).toContain(
      "alter function public.submit_quotation(uuid, uuid, text)",
    );
    expect(sql).toContain("set schema app_private");
    expect(sql).toContain(
      "revoke all on function app_private.submit_quotation",
    );
  });
});
