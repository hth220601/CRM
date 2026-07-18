"use client";

import { useActionState, useEffect } from "react";
import { CreditCard, ExternalLink } from "lucide-react";
import type { BillingPlanOption } from "@/src/server/queries/admin";
import {
  createBillingPortalSessionAction,
  createCheckoutSessionAction,
  type BillingActionState,
} from "@/src/server/actions/billing";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { Button } from "@/src/components/ui/button";

const initialState: BillingActionState = {
  ok: true,
  data: null,
};

function useExternalBillingRedirect(state: BillingActionState) {
  useEffect(() => {
    if (state.ok && state.data?.url) {
      window.location.assign(state.data.url);
    }
  }, [state]);
}

export function BillingControls({
  plans,
  currentPlanKey,
  configuredPlanKeys,
  canManage,
  canOpenPortal,
  billingEnabled,
}: {
  plans: BillingPlanOption[];
  currentPlanKey: string | null;
  configuredPlanKeys: string[];
  canManage: boolean;
  canOpenPortal: boolean;
  billingEnabled: boolean;
}) {
  const [checkoutState, checkoutAction, checkoutPending] = useActionState(
    createCheckoutSessionAction,
    initialState,
  );
  const [portalState, portalAction, portalPending] = useActionState(
    createBillingPortalSessionAction,
    initialState,
  );
  useExternalBillingRedirect(checkoutState);
  useExternalBillingRedirect(portalState);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Các gói khả dụng</h2>
          <p className="mt-1 text-sm text-muted">
            Checkout và cổng tự quản lý chỉ xuất hiện khi Stripe đã được cấu
            hình đầy đủ.
          </p>
        </div>
        {canManage && canOpenPortal && billingEnabled ? (
          <form action={portalAction}>
            <Button
              type="submit"
              variant="outline"
              disabled={portalPending}
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              {portalPending ? "Đang mở…" : "Quản lý thanh toán"}
            </Button>
          </form>
        ) : null}
      </div>

      {!billingEnabled ? (
        <Alert tone="info" title="Thanh toán trực tuyến đang tắt">
          Workspace tiếp tục dùng gói nội bộ. Quản trị hệ thống có thể bật
          Stripe qua biến môi trường mà không phải đổi mã nguồn.
        </Alert>
      ) : null}
      {!checkoutState.ok ? (
        <Alert tone="danger" title="Chưa thể tạo phiên thanh toán">
          {checkoutState.error}
        </Alert>
      ) : null}
      {!portalState.ok ? (
        <Alert tone="danger" title="Chưa thể mở cổng thanh toán">
          {portalState.error}
        </Alert>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = plan.key === currentPlanKey;
          const canCheckout =
            billingEnabled &&
            canManage &&
            !canOpenPortal &&
            !isCurrent &&
            configuredPlanKeys.includes(plan.key);
          return (
            <article
              key={plan.key}
              className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">{plan.name}</h3>
                  <p className="mt-1 text-sm leading-6 text-muted">
                    {plan.description}
                  </p>
                </div>
                {isCurrent ? <Badge tone="success">Hiện tại</Badge> : null}
              </div>
              <ul className="mt-4 space-y-2 text-sm text-muted">
                {plan.entitlements
                  .filter((entitlement) => entitlement.enabled)
                  .slice(0, 5)
                  .map((entitlement) => (
                    <li key={entitlement.key}>
                      {entitlement.key}
                      {entitlement.limit === null
                        ? ""
                        : ` · ${entitlement.limit.toLocaleString("vi-VN")}`}
                    </li>
                  ))}
              </ul>
              <div className="mt-5">
                {canCheckout ? (
                  <form action={checkoutAction}>
                    <input
                      type="hidden"
                      name="planKey"
                      value={plan.key}
                    />
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={checkoutPending}
                    >
                      <CreditCard className="size-4" aria-hidden="true" />
                      {checkoutPending
                        ? "Đang tạo phiên…"
                        : "Chọn gói này"}
                    </Button>
                  </form>
                ) : (
                  <p className="text-xs leading-5 text-muted">
                    {isCurrent
                      ? "Workspace đang sử dụng gói này."
                      : canOpenPortal
                        ? "Đổi gói an toàn trong cổng quản lý thanh toán."
                      : configuredPlanKeys.includes(plan.key)
                        ? "Bạn cần quyền quản lý thanh toán để đổi gói."
                        : "Gói này được kích hoạt qua hợp đồng hoặc quản trị hệ thống."}
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
