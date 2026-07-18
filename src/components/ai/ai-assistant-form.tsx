"use client";

import { Bot, Copy, Sparkles } from "lucide-react";
import { useActionState, useState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  runAiAnalysisAction,
  type AiActionState,
} from "@/src/server/actions/ai";
import type { AiCustomerOption } from "@/src/server/queries/ai";
import type { AiFeature } from "@/src/server/services/ai/provider";

const initialState: AiActionState = { ok: true, data: null };
const selectClass =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

const FEATURES: Array<{
  value: AiFeature;
  label: string;
  description: string;
  customerRequired: boolean;
}> = [
  {
    value: "customer_summary",
    label: "Tóm tắt khách hàng",
    description: "Hồ sơ, giao dịch, công nợ và rủi ro nổi bật.",
    customerRequired: true,
  },
  {
    value: "next_action",
    label: "Đề xuất hành động tiếp theo",
    description: "Ưu tiên follow-up dựa trên dữ liệu hiện có.",
    customerRequired: true,
  },
  {
    value: "followup_email",
    label: "Soạn email follow-up",
    description: "Bản nháp để người dùng kiểm tra trước khi gửi.",
    customerRequired: true,
  },
  {
    value: "pipeline_analysis",
    label: "Phân tích pipeline",
    description: "Giá trị, aging, điểm nghẽn và cơ hội quá ngày chốt.",
    customerRequired: false,
  },
  {
    value: "dashboard_analysis",
    label: "Phân tích dashboard tháng",
    description: "Doanh thu, thực thu, công nợ và chuyển đổi.",
    customerRequired: false,
  },
  {
    value: "inactive_customers",
    label: "Khách hàng ít tương tác",
    description: "Danh sách cần chăm sóc lại trong phạm vi được phép.",
    customerRequired: false,
  },
];

export function AiAssistantForm({
  customers,
}: {
  customers: AiCustomerOption[];
}) {
  const [state, action] = useActionState(runAiAnalysisAction, initialState);
  const [feature, setFeature] = useState<AiFeature>("customer_summary");
  const [copied, setCopied] = useState(false);
  const selectedFeature = FEATURES.find((item) => item.value === feature)!;
  const errors = state.ok ? undefined : state.fieldErrors;
  const result = state.ok ? state.data : null;

  async function copyResult() {
    if (!result?.text) return;
    await navigator.clipboard.writeText(result.text);
    setCopied(true);
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
      <form
        action={action}
        className="h-fit space-y-5 rounded-2xl border border-border bg-surface p-5 shadow-sm"
        noValidate
      >
        <div className="flex items-start gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-primary to-violet text-white">
            <Sparkles className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Yêu cầu phân tích</h2>
            <p className="mt-1 text-sm leading-5 text-muted">
              Chỉ đọc dữ liệu trong quyền hiện tại; không tự động ghi thay đổi.
            </p>
          </div>
        </div>
        <AuthMessage state={state} />

        <div className="space-y-2">
          <Label htmlFor="aiFeature">Tính năng</Label>
          <select
            id="aiFeature"
            name="feature"
            value={feature}
            onChange={(event) => setFeature(event.target.value as AiFeature)}
            className={selectClass}
          >
            {FEATURES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="text-xs leading-5 text-muted">
            {selectedFeature.description}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="aiCustomer">
            Khách hàng
            {selectedFeature.customerRequired ? " *" : " (tùy chọn)"}
          </Label>
          <select
            id="aiCustomer"
            name="customerId"
            defaultValue=""
            required={selectedFeature.customerRequired}
            disabled={!selectedFeature.customerRequired}
            className={selectClass}
            aria-invalid={Boolean(errors?.customerId) || undefined}
          >
            <option value="">Chọn khách hàng</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.code} · {customer.name}
              </option>
            ))}
          </select>
          <FieldError errors={errors} name="customerId" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="userInstruction">Yêu cầu bổ sung</Label>
          <Input
            id="userInstruction"
            name="userInstruction"
            maxLength={500}
            placeholder="Ví dụ: tập trung vào công nợ và bước chốt tiếp theo"
            invalid={Boolean(errors?.userInstruction)}
          />
          <FieldError errors={errors} name="userInstruction" />
        </div>

        <SubmitButton
          className="w-full"
          pendingLabel="Đang phân tích dữ liệu..."
        >
          <Bot className="size-4" />
          Chạy phân tích
        </SubmitButton>
        <p className="text-xs leading-5 text-muted">
          Dữ liệu gửi tới provider được giới hạn ở context cần thiết. Mỗi lượt
          chạy có rate limit và audit riêng.
        </p>
      </form>

      <section
        aria-live="polite"
        className="min-h-[32rem] rounded-2xl border border-border bg-surface p-5 shadow-sm"
      >
        {result ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
                  Kết quả đề xuất
                </p>
                <h2 className="mt-1 font-semibold">
                  {FEATURES.find((item) => item.value === result.feature)
                    ?.label ?? result.feature}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  {result.provider} · {result.model} · run {result.runId.slice(0, 8)}
                </p>
              </div>
              <button
                type="button"
                onClick={copyResult}
                className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-muted outline-none hover:bg-primary-soft hover:text-primary-strong focus-visible:ring-3 focus-visible:ring-primary/15"
              >
                <Copy className="size-3.5" aria-hidden="true" />
                {copied ? "Đã sao chép" : "Sao chép"}
              </button>
            </div>
            <pre className="mt-5 whitespace-pre-wrap break-words font-sans text-sm leading-7 text-foreground">
              {result.text}
            </pre>
            <div className="mt-6 rounded-xl border border-warning/25 bg-warning/10 p-4 text-sm leading-6 text-warning-strong">
              AI chỉ đưa ra đề xuất. Kiểm tra số liệu và nội dung trước khi tạo
              hoạt động, sửa bản ghi hoặc gửi email.
            </div>
          </>
        ) : (
          <div className="flex min-h-[28rem] flex-col items-center justify-center px-5 text-center">
            <span className="grid size-16 place-items-center rounded-2xl bg-primary-soft text-primary">
              <Bot className="size-7" aria-hidden="true" />
            </span>
            <h2 className="mt-5 font-semibold">Chưa có kết quả phân tích</h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-muted">
              Chọn một tính năng ở bên trái. BioCRM sẽ tổng hợp dữ liệu qua RLS,
              chạy provider đã cấu hình và lưu audit đã lược bỏ nội dung nhạy
              cảm.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
