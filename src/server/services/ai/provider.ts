import { getServerEnvironment } from "@/src/lib/env";

export const AI_FEATURES = [
  "customer_summary",
  "next_action",
  "pipeline_analysis",
  "dashboard_analysis",
  "followup_email",
  "inactive_customers",
] as const;

export type AiFeature = (typeof AI_FEATURES)[number];

export interface AiCustomerContext {
  id: string;
  name: string;
  code: string;
  status: string;
  industry: string | null;
  ownerName: string | null;
  lastInteractionAt: string | null;
  lastPurchaseAt: string | null;
  totalOrderValue: number;
  receivableBalance: number;
  primaryContactName: string | null;
  contactCount: number;
  openOpportunityCount: number;
  openOpportunityValue: number;
  overdueActivityCount: number;
  recentEvents: Array<{
    type: string;
    title: string;
    occurredAt: string;
  }>;
}

export interface AiPipelineContext {
  openOpportunityCount: number;
  pipelineValue: number;
  weightedValue: number;
  overdueCloseCount: number;
  stages: Array<{
    name: string;
    count: number;
    value: number;
  }>;
}

export interface AiDashboardContext {
  from: string;
  to: string;
  orderCount: number;
  orderValue: number;
  recognizedRevenue: number;
  cashReceived: number;
  receivableOutstanding: number;
  quoteValue: number;
  pipelineValue: number;
  conversionRate: number;
  newCustomers: number;
  repeatCustomers: number;
  overdueOrders: number;
}

export interface AiInactiveCustomer {
  id: string;
  name: string;
  ownerName: string | null;
  lastInteractionAt: string | null;
  daysInactive: number;
}

export interface AiAnalysisInput {
  feature: AiFeature;
  organizationName: string;
  currencyCode: string;
  generatedAt: string;
  customer?: AiCustomerContext;
  pipeline?: AiPipelineContext;
  dashboard?: AiDashboardContext;
  inactiveCustomers?: AiInactiveCustomer[];
  userInstruction?: string | null;
}

export interface AiAnalysisOutput {
  provider: string;
  model: string;
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface AiProvider {
  readonly key: string;
  readonly model: string;
  analyze(input: AiAnalysisInput): Promise<AiAnalysisOutput>;
}

function money(value: number, currencyCode: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: currencyCode === "VND" ? 0 : 2,
  }).format(value);
}

function date(value: string | null) {
  if (!value) return "chưa ghi nhận";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "chưa ghi nhận"
    : new Intl.DateTimeFormat("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(parsed);
}

class RulesAiProvider implements AiProvider {
  readonly key = "rules";
  readonly model = "biocrm-rules-v1";

  async analyze(input: AiAnalysisInput): Promise<AiAnalysisOutput> {
    const text = this.generate(input);
    return {
      provider: this.key,
      model: this.model,
      text,
      inputTokens: null,
      outputTokens: null,
    };
  }

  private generate(input: AiAnalysisInput) {
    if (
      input.feature === "customer_summary" ||
      input.feature === "next_action" ||
      input.feature === "followup_email"
    ) {
      if (!input.customer) {
        throw new Error("Tính năng này yêu cầu chọn khách hàng.");
      }
      return this.customerAnalysis(input);
    }
    if (input.feature === "pipeline_analysis") {
      if (!input.pipeline) {
        throw new Error("Không có dữ liệu pipeline để phân tích.");
      }
      const pipeline = input.pipeline;
      const largestStage = [...pipeline.stages].sort(
        (left, right) => right.value - left.value,
      )[0];
      return [
        "## Nhận định pipeline",
        "",
        `- Đang mở **${pipeline.openOpportunityCount.toLocaleString("vi-VN")} cơ hội**, tổng giá trị **${money(pipeline.pipelineValue, input.currencyCode)}**; weighted value **${money(pipeline.weightedValue, input.currencyCode)}**.`,
        largestStage
          ? `- Giai đoạn có giá trị lớn nhất: **${largestStage.name}** với ${largestStage.count} cơ hội, ${money(largestStage.value, input.currencyCode)}.`
          : "- Chưa có cơ hội trong các giai đoạn mở.",
        `- Có **${pipeline.overdueCloseCount} cơ hội** đã quá ngày dự kiến chốt.`,
        "",
        "## Hành động đề xuất",
        "",
        pipeline.overdueCloseCount > 0
          ? "1. Rà soát ngay các cơ hội quá ngày chốt, cập nhật next action và ngày chốt thực tế."
          : "1. Duy trì next action rõ ràng cho từng cơ hội có giá trị cao.",
        largestStage
          ? `2. Kiểm tra aging tại giai đoạn ${largestStage.name} và tháo gỡ điểm nghẽn trước khi tăng thêm lead.`
          : "2. Bổ sung cơ hội đủ điều kiện vào pipeline.",
        "3. Ưu tiên hoạt động có lịch hẹn cụ thể; không tự động thay đổi dữ liệu khi chưa được người dùng xác nhận.",
      ].join("\n");
    }
    if (input.feature === "dashboard_analysis") {
      if (!input.dashboard) {
        throw new Error("Không có dữ liệu dashboard để phân tích.");
      }
      const metric = input.dashboard;
      const collectionRate =
        metric.orderValue > 0 ? (metric.cashReceived / metric.orderValue) * 100 : 0;
      return [
        `## Phân tích ${metric.from} – ${metric.to}`,
        "",
        `- ${metric.orderCount.toLocaleString("vi-VN")} đơn hàng, giá trị **${money(metric.orderValue, input.currencyCode)}**.`,
        `- Doanh thu ghi nhận **${money(metric.recognizedRevenue, input.currencyCode)}**; thực thu **${money(metric.cashReceived, input.currencyCode)}**.`,
        `- Tỷ lệ thực thu trên giá trị đơn hàng: **${collectionRate.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%**.`,
        `- Công nợ còn lại **${money(metric.receivableOutstanding, input.currencyCode)}**, trong đó ${metric.overdueOrders} đơn quá hạn.`,
        `- Pipeline **${money(metric.pipelineValue, input.currencyCode)}**, tỷ lệ chuyển đổi **${metric.conversionRate.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%**.`,
        `- Khách hàng mới: ${metric.newCustomers}; mua lại: ${metric.repeatCustomers}.`,
        "",
        "## Ưu tiên quản trị",
        "",
        metric.overdueOrders > 0
          ? "1. Lập danh sách thu hồi công nợ theo hạn và người phụ trách."
          : "1. Tiếp tục giữ kỷ luật theo dõi lịch thanh toán.",
        metric.pipelineValue > metric.orderValue
          ? "2. Tập trung chuyển đổi các cơ hội cuối pipeline thành báo giá/đơn hàng."
          : "2. Bổ sung pipeline đủ lớn cho các kỳ tiếp theo.",
        metric.repeatCustomers < metric.newCustomers
          ? "3. Tạo chiến dịch chăm sóc lại khách hàng đã mua để tăng tỷ lệ mua lại."
          : "3. Nhân rộng hành vi chăm sóc đang tạo khách hàng mua lại.",
      ].join("\n");
    }
    const inactive = input.inactiveCustomers ?? [];
    return [
      "## Khách hàng ít tương tác",
      "",
      inactive.length === 0
        ? "Không có khách hàng nào vượt ngưỡng ít tương tác trong phạm vi dữ liệu của bạn."
        : `Phát hiện **${inactive.length} khách hàng** cần được rà soát.`,
      "",
      ...inactive.slice(0, 15).map(
        (customer, index) =>
          `${index + 1}. **${customer.name}** — ${customer.daysInactive} ngày chưa tương tác${customer.ownerName ? ` · ${customer.ownerName}` : ""}.`,
      ),
      "",
      "Đề xuất: xác minh trạng thái trước, sau đó tạo hoạt động follow-up có hạn hoàn thành. Hệ thống không tự tạo hoặc sửa bản ghi.",
    ].join("\n");
  }

  private customerAnalysis(input: AiAnalysisInput) {
    const customer = input.customer!;
    const risks: string[] = [];
    if (customer.receivableBalance > 0) {
      risks.push(
        `còn công nợ ${money(customer.receivableBalance, input.currencyCode)}`,
      );
    }
    if (customer.overdueActivityCount > 0) {
      risks.push(`${customer.overdueActivityCount} hoạt động quá hạn`);
    }
    if (customer.contactCount === 0) risks.push("chưa có người liên hệ");
    if (customer.openOpportunityCount === 0) risks.push("chưa có cơ hội mở");

    const nextAction =
      customer.receivableBalance > 0
        ? "Đối soát công nợ và chốt ngày thanh toán với liên hệ phụ trách."
        : customer.overdueActivityCount > 0
          ? "Hoàn tất hoặc dời lịch có lý do cho các hoạt động quá hạn."
          : customer.openOpportunityCount > 0
            ? "Liên hệ cập nhật nhu cầu, xác nhận người ra quyết định và đặt lịch cho bước tiếp theo."
            : "Thực hiện cuộc gọi khám phá nhu cầu và tạo cơ hội khi có tín hiệu phù hợp.";

    if (input.feature === "followup_email") {
      return [
        `**Tiêu đề:** Trao đổi bước tiếp theo cùng ${customer.name}`,
        "",
        `Kính gửi ${customer.primaryContactName ?? "Anh/Chị"},`,
        "",
        `Cảm ơn Anh/Chị đã đồng hành cùng ${input.organizationName}. Tôi liên hệ để cập nhật nhu cầu hiện tại và thống nhất bước tiếp theo phù hợp.`,
        "",
        customer.openOpportunityCount > 0
          ? `Hiện hai bên đang trao đổi ${customer.openOpportunityCount} cơ hội với tổng giá trị dự kiến ${money(customer.openOpportunityValue, input.currencyCode)}.`
          : "Chúng tôi sẵn sàng hỗ trợ Anh/Chị rà soát nhu cầu sản phẩm và kế hoạch triển khai sắp tới.",
        "",
        `Đề xuất của tôi: ${nextAction}`,
        "",
        "Anh/Chị vui lòng cho biết thời gian thuận tiện để chúng ta trao đổi ngắn.",
        "",
        "Trân trọng,",
        input.organizationName,
        "",
        "_Bản nháp này cần được người dùng kiểm tra và xác nhận trước khi gửi._",
      ].join("\n");
    }

    if (input.feature === "next_action") {
      return [
        "## Hành động tiếp theo",
        "",
        `**Ưu tiên:** ${nextAction}`,
        "",
        "### Căn cứ",
        `- Tương tác gần nhất: ${date(customer.lastInteractionAt)}.`,
        `- ${customer.openOpportunityCount} cơ hội đang mở, tổng ${money(customer.openOpportunityValue, input.currencyCode)}.`,
        `- Công nợ: ${money(customer.receivableBalance, input.currencyCode)}.`,
        `- Hoạt động quá hạn: ${customer.overdueActivityCount}.`,
        "",
        "### Kiểm soát",
        "Đây là đề xuất. Hệ thống không tự tạo hoạt động, gửi email hoặc sửa hồ sơ.",
      ].join("\n");
    }

    return [
      `## ${customer.name}`,
      "",
      `- Mã khách hàng: **${customer.code}** · trạng thái **${customer.status}**.`,
      `- Ngành: ${customer.industry ?? "chưa cập nhật"} · phụ trách: ${customer.ownerName ?? "chưa gán"}.`,
      `- ${customer.contactCount} liên hệ · ${customer.openOpportunityCount} cơ hội mở trị giá ${money(customer.openOpportunityValue, input.currencyCode)}.`,
      `- Tổng đơn hàng: ${money(customer.totalOrderValue, input.currencyCode)} · công nợ: ${money(customer.receivableBalance, input.currencyCode)}.`,
      `- Tương tác gần nhất: ${date(customer.lastInteractionAt)} · mua gần nhất: ${date(customer.lastPurchaseAt)}.`,
      "",
      "## Điểm cần lưu ý",
      "",
      risks.length > 0
        ? risks.map((risk) => `- ${risk}.`).join("\n")
        : "- Chưa phát hiện cảnh báo rõ ràng từ dữ liệu hiện có.",
      "",
      `## Đề xuất\n\n${nextAction}`,
      "",
      "_Phân tích chỉ dựa trên dữ liệu người dùng có quyền xem tại thời điểm chạy._",
    ].join("\n");
  }
}

export function createRulesAiProvider(): AiProvider {
  return new RulesAiProvider();
}

interface OpenAiResponse {
  model?: string;
  output_text?: string;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
  error?: { message?: string };
}

function outputText(response: OpenAiResponse) {
  if (typeof response.output_text === "string" && response.output_text.trim()) {
    return response.output_text.trim();
  }
  return (response.output ?? [])
    .flatMap((item) => item.content ?? [])
    .filter((content) => content.type === "output_text")
    .map((content) => content.text ?? "")
    .join("\n")
    .trim();
}

class OpenAiResponsesProvider implements AiProvider {
  readonly key = "openai";
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model?: string,
  ) {
    this.model = model?.trim() || "gpt-5.6-terra";
  }

  async analyze(input: AiAnalysisInput): Promise<AiAnalysisOutput> {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        instructions: [
          "Bạn là trợ lý phân tích CRM B2B cho doanh nghiệp Việt Nam.",
          "Chỉ dùng dữ kiện trong payload; không suy đoán tên, số liệu, cam kết hay trạng thái không có trong nguồn.",
          "Trả lời bằng tiếng Việt, súc tích, có kết luận, căn cứ và hành động đề xuất.",
          "Mọi đề xuất đều cần người dùng xác nhận; không tuyên bố đã sửa dữ liệu hoặc gửi liên lạc.",
          "Nếu dữ liệu chưa đủ, nêu rõ thiếu gì thay vì bịa.",
        ].join(" "),
        input: JSON.stringify(input),
        max_output_tokens: 1_200,
        reasoning: { effort: "low" },
        store: false,
      }),
      signal: AbortSignal.timeout(60_000),
    });

    const body = (await response.json().catch(() => ({}))) as OpenAiResponse;
    if (!response.ok) {
      throw new Error(
        body.error?.message
          ? `Nhà cung cấp AI từ chối yêu cầu: ${body.error.message}`
          : `Nhà cung cấp AI trả về HTTP ${response.status}.`,
      );
    }
    const text = outputText(body);
    if (!text) {
      throw new Error("Nhà cung cấp AI không trả về nội dung văn bản.");
    }
    return {
      provider: this.key,
      model: body.model ?? this.model,
      text,
      inputTokens: body.usage?.input_tokens ?? null,
      outputTokens: body.usage?.output_tokens ?? null,
    };
  }
}

export function createAiProvider(): AiProvider {
  const environment = getServerEnvironment();
  if (
    environment.AI_ENABLED !== "true" ||
    environment.AI_PROVIDER === "disabled"
  ) {
    throw new Error("Module AI đang tắt trong cấu hình máy chủ.");
  }
  if (environment.AI_PROVIDER === "rules") {
    return createRulesAiProvider();
  }
  if (!environment.AI_API_KEY) {
    throw new Error("Nhà cung cấp OpenAI chưa có API key phía server.");
  }
  return new OpenAiResponsesProvider(
    environment.AI_API_KEY,
    environment.AI_MODEL,
  );
}
