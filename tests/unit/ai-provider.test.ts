import { describe, expect, it } from "vitest";

import {
  createRulesAiProvider,
  type AiAnalysisInput,
} from "@/src/server/services/ai/provider";

const customerInput: AiAnalysisInput = {
  feature: "customer_summary",
  organizationName: "BioCRM Demo",
  currencyCode: "VND",
  generatedAt: "2026-07-17T00:00:00.000Z",
  customer: {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Công ty Minh An",
    code: "KH-001",
    status: "active",
    industry: "Phân phối",
    ownerName: "Nguyễn An",
    lastInteractionAt: "2026-07-15T00:00:00.000Z",
    lastPurchaseAt: "2026-06-30T00:00:00.000Z",
    totalOrderValue: 150_000_000,
    receivableBalance: 20_000_000,
    primaryContactName: "Trần Bình",
    contactCount: 2,
    openOpportunityCount: 1,
    openOpportunityValue: 50_000_000,
    overdueActivityCount: 1,
    recentEvents: [],
  },
};

describe("rules AI provider", () => {
  it("creates a customer summary only from the supplied tenant-scoped facts", async () => {
    const result = await createRulesAiProvider().analyze(customerInput);

    expect(result.provider).toBe("rules");
    expect(result.model).toBe("biocrm-rules-v1");
    expect(result.text).toContain("Công ty Minh An");
    expect(result.text).toContain("20.000.000");
    expect(result.text).toContain("1 hoạt động quá hạn");
    expect(result.text).not.toContain("đã gửi");
  });

  it("marks a follow-up email as a draft that needs human confirmation", async () => {
    const result = await createRulesAiProvider().analyze({
      ...customerInput,
      feature: "followup_email",
    });

    expect(result.text).toContain("Kính gửi Trần Bình");
    expect(result.text).toContain("cần được người dùng kiểm tra");
  });

  it("prioritizes overdue pipeline opportunities", async () => {
    const result = await createRulesAiProvider().analyze({
      feature: "pipeline_analysis",
      organizationName: "BioCRM Demo",
      currencyCode: "VND",
      generatedAt: "2026-07-17T00:00:00.000Z",
      pipeline: {
        openOpportunityCount: 4,
        pipelineValue: 500_000_000,
        weightedValue: 250_000_000,
        overdueCloseCount: 2,
        stages: [
          { name: "Đề xuất", count: 3, value: 400_000_000 },
          { name: "Khám phá", count: 1, value: 100_000_000 },
        ],
      },
    });

    expect(result.text).toContain("2 cơ hội");
    expect(result.text).toContain("quá ngày dự kiến chốt");
    expect(result.text).toContain("Đề xuất");
  });

  it("rejects a customer feature without customer context", async () => {
    await expect(
      createRulesAiProvider().analyze({
        feature: "next_action",
        organizationName: "BioCRM Demo",
        currencyCode: "VND",
        generatedAt: "2026-07-17T00:00:00.000Z",
      }),
    ).rejects.toThrow(/yêu cầu chọn khách hàng/i);
  });
});
