import { CheckCircle2, Gauge, Sparkles } from "lucide-react";
import { FeatureFlagToggle } from "@/src/components/admin/feature-flag-toggle";
import { BillingControls } from "@/src/components/admin/billing-controls";
import { PageHeader } from "@/src/components/entity/page-header";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getPublicBillingPlans,
  getSubscriptionAdministration,
} from "@/src/server/queries/admin";
import { createBillingProvider } from "@/src/server/services/billing/provider";

export const dynamic = "force-dynamic";

const FEATURE_LABELS: Record<string, string> = {
  ai: "Trợ lý AI",
  ai_assistant: "Trợ lý AI",
  advanced_reports: "Báo cáo nâng cao",
  custom_fields: "Trường tùy chỉnh",
  exports: "Xuất dữ liệu",
  billing: "Thanh toán SaaS",
};

function metricLabel(key: string) {
  const labels: Record<string, string> = {
    users: "Người dùng",
    customers: "Khách hàng",
    storage_bytes: "Dung lượng tệp",
    ai_runs: "Lượt AI",
    ai_requests: "Lượt AI trong tháng",
    exports: "Lượt xuất dữ liệu",
  };
  return labels[key] ?? key;
}

export default async function SubscriptionAdministrationPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể tải gói dịch vụ">
        Workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (!hasPermission(session.context.permissions, "billing.read")) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Bạn không có quyền xem gói và tính năng của workspace.
      </Alert>
    );
  }
  const [data, plans] = await Promise.all([
    getSubscriptionAdministration(session.context),
    getPublicBillingPlans(),
  ]);
  const canManage = hasPermission(
    session.context.permissions,
    "billing.manage",
  );
  let billingEnabled = false;
  let configuredPlanKeys: string[] = [];
  try {
    const provider = createBillingProvider();
    billingEnabled = provider.enabled;
    configuredPlanKeys = provider.configuredPlanKeys;
  } catch {
    billingEnabled = false;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SaaS & entitlement"
        title="Gói dịch vụ & tính năng"
        description="Billing nằm sau abstraction; workspace nội bộ vẫn hoạt động khi Stripe chưa được bật."
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <section className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary-soft to-surface p-5 shadow-sm lg:col-span-1">
          <div className="flex items-center justify-between gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-primary text-white">
              <Sparkles className="size-5" aria-hidden="true" />
            </span>
            <Badge
              tone={
                data.subscription?.status === "active"
                  ? "success"
                  : "warning"
              }
            >
              {data.subscription?.status ?? "Chưa cấu hình"}
            </Badge>
          </div>
          <h2 className="mt-5 text-2xl font-semibold">
            {data.plan?.name ?? "Gói nội bộ"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            {data.plan?.description ??
              "Workspace chưa liên kết subscription công khai."}
          </p>
          <p className="mt-4 text-xs text-muted">
            Provider: {data.subscription?.provider ?? "internal"}
          </p>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm lg:col-span-2">
          <div className="flex items-center gap-2">
            <Gauge className="size-5 text-primary" aria-hidden="true" />
            <h2 className="font-semibold">Mức sử dụng</h2>
          </div>
          {data.usage.length > 0 ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {data.usage.map((metric) => {
                const ratio =
                  metric.hardLimit && metric.hardLimit > 0
                    ? Math.min(100, (metric.quantity / metric.hardLimit) * 100)
                    : 0;
                return (
                  <div key={metric.metricKey}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium">
                        {metricLabel(metric.metricKey)}
                      </span>
                      <span className="text-muted">
                        {metric.quantity.toLocaleString("vi-VN")} /{" "}
                        {metric.hardLimit?.toLocaleString("vi-VN") ?? "∞"}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/6">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${ratio}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">
              Gói hiện tại chưa đặt giới hạn usage riêng.
            </p>
          )}
        </section>
      </div>

      <BillingControls
        plans={plans}
        currentPlanKey={data.plan?.key ?? null}
        configuredPlanKeys={configuredPlanKeys}
        canManage={canManage}
        canOpenPortal={data.subscription?.canOpenPortal ?? false}
        billingEnabled={billingEnabled}
      />

      <section>
        <h2 className="text-lg font-semibold">Quyền lợi của gói</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.entitlements.map((entitlement) => (
            <div
              key={entitlement.key}
              className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4"
            >
              <CheckCircle2
                className={`mt-0.5 size-5 ${
                  entitlement.enabled ? "text-success" : "text-muted"
                }`}
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">{entitlement.key}</p>
                <p className="mt-1 text-xs text-muted">
                  {entitlement.enabled ? "Được bật" : "Không khả dụng"}
                  {entitlement.limit === null
                    ? ""
                    : ` · giới hạn ${entitlement.limit.toLocaleString("vi-VN")}`}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Feature flags của workspace</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.featureFlags.map((flag) => (
            <div
              key={flag.key}
              className="rounded-xl border border-border bg-surface p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {FEATURE_LABELS[flag.key] ?? flag.key}
                  </p>
                  <p className="mt-1 text-xs text-muted">{flag.key}</p>
                </div>
                <Badge tone={flag.enabled ? "success" : "neutral"}>
                  {flag.enabled ? "Đang bật" : "Đang tắt"}
                </Badge>
              </div>
              {canManage ? (
                <div className="mt-4">
                  <FeatureFlagToggle
                    flagKey={flag.key}
                    enabled={flag.enabled}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
