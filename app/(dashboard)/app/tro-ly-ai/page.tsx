import Link from "next/link";
import { Clock3 } from "lucide-react";
import { AiAssistantForm } from "@/src/components/ai/ai-assistant-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import { formatInTimeZone } from "@/src/lib/dates";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getAiPageData } from "@/src/server/queries/ai";

export const dynamic = "force-dynamic";

const FEATURE_LABELS: Record<string, string> = {
  customer_summary: "Tóm tắt khách hàng",
  next_action: "Hành động tiếp theo",
  pipeline_analysis: "Pipeline",
  dashboard_analysis: "Dashboard",
  followup_email: "Email follow-up",
  inactive_customers: "Ít tương tác",
};

export default async function AiAssistantPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể mở trợ lý AI">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (!hasPermission(session.context.permissions, "ai.use")) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Vai trò hiện tại không có quyền sử dụng trợ lý AI.
      </Alert>
    );
  }
  const data = await getAiPageData(session.context);
  const canManageBilling = hasPermission(
    session.context.permissions,
    "billing.manage",
  );

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="AI có kiểm soát"
        title="Trợ lý BioCRM"
        description="Tóm tắt hồ sơ, đề xuất hành động và phân tích dữ liệu trong đúng phạm vi quyền của người dùng."
      />

      {!data.serverEnabled ? (
        <Alert title="AI đang tắt trên máy chủ">
          Đặt AI_ENABLED=true và chọn AI_PROVIDER=rules hoặc openai. CRM vẫn hoạt
          động đầy đủ khi module này tắt.
        </Alert>
      ) : !data.tenantEnabled ? (
        <Alert
          title="Workspace chưa bật tính năng AI"
          className="border-warning/25 bg-warning/10 text-warning-strong"
        >
          Feature flag <code>ai</code> đang tắt.
          {canManageBilling ? (
            <>
              {" "}
              <Link
                href="/app/quan-tri/goi-dich-vu"
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "ml-2",
                })}
              >
                Mở cấu hình
              </Link>
            </>
          ) : null}
        </Alert>
      ) : (
        <AiAssistantForm customers={data.customers} />
      )}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock3 className="size-5 text-primary" aria-hidden="true" />
            <h2 className="text-lg font-semibold">Lịch sử phân tích của bạn</h2>
          </div>
          <Badge tone={data.serverEnabled ? "success" : "neutral"}>
            Provider: {data.provider}
            {data.model ? ` · ${data.model}` : ""}
          </Badge>
        </div>
        {data.history.length > 0 ? (
          <div className="mt-3 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
            <div className="divide-y divide-border">
              {data.history.map((run) => (
                <article
                  key={run.id}
                  className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">
                        {FEATURE_LABELS[run.feature] ?? run.feature}
                      </p>
                      <Badge
                        tone={
                          run.status === "completed"
                            ? "success"
                            : run.status === "failed"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {run.status}
                      </Badge>
                    </div>
                    {run.responseExcerpt ? (
                      <p className="mt-2 line-clamp-2 max-w-3xl text-sm leading-6 text-muted">
                        {run.responseExcerpt}
                      </p>
                    ) : null}
                  </div>
                  <p className="shrink-0 text-xs text-muted">
                    {formatInTimeZone(
                      run.createdAt,
                      "dd/MM/yyyy HH:mm",
                      session.context.timezone,
                    )}
                    <br />
                    {run.provider ?? "—"} · {run.model ?? "—"}
                  </p>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-border p-5 text-sm text-muted">
            Chưa có lượt phân tích nào của tài khoản này.
          </p>
        )}
      </section>
    </div>
  );
}
