"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BadgePercent,
  CircleDollarSign,
  GitPullRequestArrow,
  Pencil,
  Plus,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  saveQuotationApprovalRuleAction,
  setQuotationApprovalRuleStatusAction,
  type ApprovalRuleActionState,
} from "@/src/server/actions/approval-rules";
import type {
  ApprovalConfigurationData,
  ApprovalRule,
  ApprovalRuleStep,
} from "@/src/server/queries/approval-rules";

const initialActionState: ApprovalRuleActionState = {
  ok: true,
  data: { ruleId: "" },
};

type EditableStep = Pick<
  ApprovalRuleStep,
  "approverType" | "approverId" | "requiredApprovals"
> & { clientId: string };

function newStep(
  options: Pick<ApprovalConfigurationData, "roles" | "members">,
  clientId = "new-step-1",
): EditableStep {
  const role = options.roles[0];
  if (role) {
    return {
      clientId,
      approverType: "role",
      approverId: role.id,
      requiredApprovals: 1,
    };
  }
  const member = options.members[0];
  return {
    clientId,
    approverType: "membership",
    approverId: member?.id ?? "",
    requiredApprovals: 1,
  };
}

function initialSteps(
  rule: ApprovalRule | null,
  options: Pick<ApprovalConfigurationData, "roles" | "members">,
) {
  if (!rule || rule.steps.length === 0) return [newStep(options)];
  return rule.steps.map((step) => ({
    clientId: step.id,
    approverType: step.approverType,
    approverId: step.approverId,
    requiredApprovals: step.requiredApprovals,
  }));
}

function ActionMessage({ state }: { state: ApprovalRuleActionState }) {
  if (!state.ok) {
    return (
      <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger-strong">
        {state.error}
      </p>
    );
  }
  return state.message ? (
    <p role="status" className="rounded-xl bg-mint/15 px-3 py-2 text-sm text-success-strong">
      {state.message}
    </p>
  ) : null;
}

function RuleEditor({
  rule,
  options,
  onCancel,
}: {
  rule: ApprovalRule | null;
  options: Pick<
    ApprovalConfigurationData,
    "roles" | "members" | "defaultCurrencyCode"
  >;
  onCancel?: () => void;
}) {
  const [state, action, pending] = useActionState(
    saveQuotationApprovalRuleAction,
    initialActionState,
  );
  const [steps, setSteps] = useState<EditableStep[]>(() =>
    initialSteps(rule, options),
  );
  const formRef = useRef<HTMLFormElement>(null);
  const lastResetRuleId = useRef("");
  const hasApprovers = options.roles.length > 0 || options.members.length > 0;
  const currencyListId = `approval-currencies-${rule?.id ?? "new"}`;

  useEffect(() => {
    if (
      rule ||
      !state.ok ||
      !state.message ||
      !state.data.ruleId ||
      lastResetRuleId.current === state.data.ruleId
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      lastResetRuleId.current = state.data.ruleId;
      formRef.current?.reset();
      setSteps([newStep(options, crypto.randomUUID())]);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [options, rule, state]);

  function updateStep(index: number, patch: Partial<EditableStep>) {
    setSteps((current) =>
      current.map((step, stepIndex) =>
        stepIndex === index ? { ...step, ...patch } : step,
      ),
    );
  }

  function selectApprover(index: number, value: string) {
    const [type, id] = value.split(":", 2);
    if ((type !== "role" && type !== "membership") || !id) return;
    const selectedRole = options.roles.find((role) => role.id === id);
    updateStep(index, {
      approverType: type,
      approverId: id,
      requiredApprovals:
        type === "membership"
          ? 1
          : Math.min(
              steps[index].requiredApprovals,
              selectedRole?.activeApproverCount ?? 1,
            ),
    });
  }

  function moveStep(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= steps.length) return;
    setSteps((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  return (
    <form
      ref={formRef}
      action={action}
      className="rounded-2xl border border-primary/20 bg-surface p-5 shadow-card"
    >
      <input type="hidden" name="ruleId" value={rule?.id ?? ""} />
      <input
        type="hidden"
        name="stepsJson"
        value={JSON.stringify(steps)}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
            <GitPullRequestArrow className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">
              {rule ? "Chỉnh sửa quy tắc" : "Tạo quy tắc duyệt"}
            </h2>
            <p className="text-xs text-muted">
              Các điều kiện đã nhập được kết hợp theo logic đồng thời (AND).
            </p>
          </div>
        </div>
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            <X aria-hidden="true" /> Đóng
          </Button>
        ) : null}
      </div>

      <div className="mt-5 grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={`${rule?.id ?? "new"}-approval-name`}>Tên quy tắc</Label>
          <Input
            id={`${rule?.id ?? "new"}-approval-name`}
            name="name"
            defaultValue={rule?.name ?? ""}
            minLength={2}
            maxLength={160}
            required
            placeholder="Ví dụ: Duyệt chiết khấu từ 15%"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${rule?.id ?? "new"}-approval-discount`}>
            Chiết khấu từ (%)
          </Label>
          <Input
            id={`${rule?.id ?? "new"}-approval-discount`}
            name="minimumDiscountPercentage"
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step="0.0001"
            defaultValue={rule?.minimumDiscountPercentage ?? ""}
            placeholder="Bỏ trống nếu không xét"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${rule?.id ?? "new"}-approval-margin`}>
            Biên lợi nhuận không quá (%)
          </Label>
          <Input
            id={`${rule?.id ?? "new"}-approval-margin`}
            name="maximumMarginPercentage"
            type="number"
            inputMode="decimal"
            min={-1000}
            max={1000}
            step="0.0001"
            defaultValue={rule?.maximumMarginPercentage ?? ""}
            placeholder="Bỏ trống nếu không xét"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${rule?.id ?? "new"}-approval-total`}>
            Tổng báo giá từ
          </Label>
          <Input
            id={`${rule?.id ?? "new"}-approval-total`}
            name="minimumTotal"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.0001"
            defaultValue={rule?.minimumTotal ?? ""}
            placeholder="Bỏ trống nếu không xét"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${rule?.id ?? "new"}-approval-currency`}>
            Tiền tệ áp dụng
          </Label>
          <Input
            id={`${rule?.id ?? "new"}-approval-currency`}
            name="currencyCode"
            list={currencyListId}
            pattern="^[A-Za-z]{3}$"
            maxLength={3}
            defaultValue={rule?.currencyCode ?? ""}
            placeholder={`Mọi tiền tệ (mặc định ${options.defaultCurrencyCode})`}
            className="uppercase"
          />
          <datalist id={currencyListId}>
            {[options.defaultCurrencyCode, "VND", "USD", "EUR", "SGD", "JPY"]
              .filter((value, index, values) => values.indexOf(value) === index)
              .map((code) => (
                <option key={code} value={code} />
              ))}
          </datalist>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${rule?.id ?? "new"}-approval-priority`}>
            Độ ưu tiên
          </Label>
          <Input
            id={`${rule?.id ?? "new"}-approval-priority`}
            name="priority"
            type="number"
            min={-10000}
            max={10000}
            defaultValue={rule?.priority ?? 0}
          />
          <span className="text-xs text-muted">Số cao hơn được xét trước.</span>
        </div>
        <label className="flex min-h-11 items-center gap-2 self-end rounded-xl border border-border px-3.5 text-sm font-medium">
          <input
            name="isActive"
            type="checkbox"
            defaultChecked={rule?.isActive ?? true}
            className="size-4 accent-primary"
          />
          Kích hoạt ngay sau khi lưu
        </label>
      </div>

      <section className="mt-6 rounded-2xl border border-border bg-app/45 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold">Các bước duyệt tuần tự</h3>
            <p className="mt-0.5 text-xs text-muted">
              Bước sau chỉ bắt đầu khi bước trước đủ số lượt duyệt.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasApprovers || steps.length >= 10}
            onClick={() =>
              setSteps((current) => [
                ...current,
                newStep(options, crypto.randomUUID()),
              ])
            }
          >
            <Plus aria-hidden="true" /> Thêm bước
          </Button>
        </div>

        {!hasApprovers ? (
          <p role="alert" className="mt-4 rounded-xl bg-warning/15 px-3 py-2 text-sm text-warning-strong">
            Chưa có vai trò hoặc thành viên đang hoạt động với quyền duyệt báo giá.
          </p>
        ) : null}

        <div className="mt-4 grid gap-3">
          {steps.map((step, index) => {
            const selectedRole = options.roles.find(
              (role) => role.id === step.approverId,
            );
            const selectedMember = options.members.find(
              (member) => member.id === step.approverId,
            );
            const unavailable =
              (step.approverType === "role" && !selectedRole) ||
              (step.approverType === "membership" && !selectedMember);
            return (
              <article
                key={step.clientId}
                className="grid gap-3 rounded-xl border border-border bg-surface p-3"
              >
                <div className="grid size-10 place-items-center rounded-xl bg-violet/10 text-sm font-bold text-violet">
                  {index + 1}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${step.clientId}-approver`}>Người duyệt</Label>
                  <select
                    id={`${step.clientId}-approver`}
                    value={`${step.approverType}:${step.approverId}`}
                    onChange={(event) => selectApprover(index, event.target.value)}
                    required
                    className="min-h-11 rounded-xl border border-border bg-surface px-3.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/15"
                  >
                    {unavailable ? (
                      <option
                        value={`${step.approverType}:${step.approverId}`}
                        disabled
                      >
                        Người duyệt cũ không còn đủ quyền — hãy chọn lại
                      </option>
                    ) : null}
                    {options.roles.length > 0 ? (
                      <optgroup label="Theo vai trò">
                        {options.roles.map((role) => (
                          <option key={role.id} value={`role:${role.id}`}>
                            {role.name} ({role.activeApproverCount} người)
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {options.members.length > 0 ? (
                      <optgroup label="Thành viên cụ thể">
                        {options.members.map((member) => (
                          <option
                            key={member.id}
                            value={`membership:${member.id}`}
                          >
                            {member.name} · {member.roleName}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${step.clientId}-required`}>
                    Số lượt cần đủ
                  </Label>
                  <Input
                    id={`${step.clientId}-required`}
                    type="number"
                    min={1}
                    max={
                      step.approverType === "role"
                        ? selectedRole?.activeApproverCount ?? 50
                        : 1
                    }
                    value={step.requiredApprovals}
                    disabled={step.approverType === "membership"}
                    onChange={(event) =>
                      updateStep(index, {
                        requiredApprovals: Math.max(
                          1,
                          Number.parseInt(event.target.value || "1", 10),
                        ),
                      })
                    }
                  />
                </div>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={index === 0}
                    aria-label={`Đưa bước ${index + 1} lên`}
                    onClick={() => moveStep(index, -1)}
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={index === steps.length - 1}
                    aria-label={`Đưa bước ${index + 1} xuống`}
                    onClick={() => moveStep(index, 1)}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={steps.length === 1}
                    aria-label={`Xóa bước ${index + 1}`}
                    onClick={() =>
                      setSteps((current) =>
                        current.filter((_, stepIndex) => stepIndex !== index),
                      )
                    }
                    className="text-danger-strong"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="mt-4 grid gap-3">
        <ActionMessage state={state} />
        {!state.ok && state.fieldErrors ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-danger-strong">
            {Array.from(
              new Set(
                Object.values(state.fieldErrors).flatMap(
                  (messages) => messages ?? [],
                ),
              ),
            ).map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || !hasApprovers}>
            <ShieldCheck aria-hidden="true" />
            {pending ? "Đang lưu…" : rule ? "Lưu thay đổi" : "Tạo quy tắc"}
          </Button>
          {onCancel ? (
            <Button type="button" variant="outline" onClick={onCancel}>
              Hủy
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}

function formatCondition(rule: ApprovalRule, defaultCurrencyCode: string) {
  const conditions: string[] = [];
  if (rule.minimumDiscountPercentage !== null) {
    conditions.push(`chiết khấu ≥ ${rule.minimumDiscountPercentage}%`);
  }
  if (rule.maximumMarginPercentage !== null) {
    conditions.push(`biên lợi nhuận ≤ ${rule.maximumMarginPercentage}%`);
  }
  if (rule.minimumTotal !== null) {
    conditions.push(
      `tổng ≥ ${new Intl.NumberFormat("vi-VN").format(rule.minimumTotal)} ${
        rule.currencyCode ?? `mọi tiền tệ (mặc định ${defaultCurrencyCode})`
      }`,
    );
  } else if (rule.currencyCode) {
    conditions.push(`tiền tệ ${rule.currencyCode}`);
  }
  return conditions.length > 0 ? conditions.join(" · ") : "Áp dụng cho mọi báo giá";
}

function RuleStatusControl({ rule }: { rule: ApprovalRule }) {
  const [state, action, pending] = useActionState(
    setQuotationApprovalRuleStatusAction,
    initialActionState,
  );
  return (
    <div className="grid justify-items-end gap-1">
      <form action={action}>
        <input type="hidden" name="ruleId" value={rule.id} />
        <input type="hidden" name="isActive" value={String(!rule.isActive)} />
        <Button
          type="submit"
          variant="ghost"
          size="icon"
          disabled={pending || rule.pendingRequestCount > 0}
          aria-label={rule.isActive ? "Tạm ngừng quy tắc" : "Kích hoạt quy tắc"}
          title={
            rule.pendingRequestCount > 0
              ? "Đang có báo giá chờ duyệt"
              : rule.isActive
                ? "Tạm ngừng"
                : "Kích hoạt"
          }
          className={rule.isActive ? "text-success-strong" : "text-muted"}
        >
          {rule.isActive ? (
            <ToggleRight className="size-7" aria-hidden="true" />
          ) : (
            <ToggleLeft className="size-7" aria-hidden="true" />
          )}
        </Button>
      </form>
      {!state.ok ? (
        <span role="alert" className="max-w-52 text-right text-xs text-danger-strong">
          {state.error}
        </span>
      ) : state.message ? (
        <span role="status" className="max-w-52 text-right text-xs text-success-strong">
          {state.message}
        </span>
      ) : null}
    </div>
  );
}

function RuleCard({
  rule,
  options,
  canManage,
}: {
  rule: ApprovalRule;
  options: Pick<
    ApprovalConfigurationData,
    "roles" | "members" | "defaultCurrencyCode"
  >;
  canManage: boolean;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <RuleEditor rule={rule} options={options} onCancel={() => setEditing(false)} />
    );
  }

  return (
    <article className="rounded-2xl border border-border bg-surface p-5 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{rule.name}</h3>
            <span className="rounded-full bg-primary-soft px-2 py-1 text-xs font-semibold text-primary-strong">
              Ưu tiên {rule.priority}
            </span>
            <span
              className={
                rule.isActive
                  ? "rounded-full bg-mint/15 px-2 py-1 text-xs font-semibold text-success-strong"
                  : "rounded-full bg-ink/5 px-2 py-1 text-xs font-semibold text-muted"
              }
            >
              {rule.isActive ? "Đang áp dụng" : "Tạm ngừng"}
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-muted">
            {formatCondition(rule, options.defaultCurrencyCode)}
          </p>
        </div>
        {canManage ? <RuleStatusControl rule={rule} /> : null}
      </div>

      <div className="mt-4 grid gap-2">
        {rule.steps.map((step) => (
          <div
            key={step.id}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-border/75 bg-app/45 px-3 py-2.5 text-sm"
          >
            <span className="grid size-7 place-items-center rounded-lg bg-violet/10 text-xs font-bold text-violet">
              {step.stepNumber}
            </span>
            <span className="font-medium">{step.approverName}</span>
            <span className="text-xs text-muted">
              {step.approverType === "role" ? "Theo vai trò" : "Thành viên cụ thể"}
              {step.requiredApprovals > 1
                ? ` · cần ${step.requiredApprovals} lượt`
                : " · cần 1 lượt"}
            </span>
          </div>
        ))}
      </div>

      {rule.pendingRequestCount > 0 ? (
        <p className="mt-3 rounded-xl bg-warning/15 px-3 py-2 text-sm text-warning-strong">
          {rule.pendingRequestCount} báo giá đang chờ theo quy tắc này; cấu hình được khóa đến khi xử lý xong.
        </p>
      ) : null}

      {canManage ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-4"
          disabled={rule.pendingRequestCount > 0}
          onClick={() => setEditing(true)}
        >
          <Pencil aria-hidden="true" /> Chỉnh sửa
        </Button>
      ) : null}
    </article>
  );
}

export function ApprovalRuleManager({
  data,
  canManage,
}: {
  data: ApprovalConfigurationData;
  canManage: boolean;
}) {
  const options = useMemo(
    () => ({
      roles: data.roles,
      members: data.members,
      defaultCurrencyCode: data.defaultCurrencyCode,
    }),
    [data.defaultCurrencyCode, data.members, data.roles],
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[400px_minmax(0,1fr)] xl:items-start">
      {canManage ? <RuleEditor rule={null} options={options} /> : null}
      <section className="min-w-0 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
            <GitPullRequestArrow className="size-5 text-primary" aria-hidden="true" />
            <p className="mt-3 text-2xl font-bold">{data.rules.length}</p>
            <p className="text-xs text-muted">Tổng quy tắc</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
            <BadgePercent className="size-5 text-violet" aria-hidden="true" />
            <p className="mt-3 text-2xl font-bold">
              {data.rules.filter((rule) => rule.isActive).length}
            </p>
            <p className="text-xs text-muted">Đang áp dụng</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
            <CircleDollarSign className="size-5 text-success-strong" aria-hidden="true" />
            <p className="mt-3 text-2xl font-bold">
              {data.rules.reduce((sum, rule) => sum + rule.pendingRequestCount, 0)}
            </p>
            <p className="text-xs text-muted">Yêu cầu đang chờ</p>
          </div>
        </div>

        {data.rules.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
            <ShieldCheck className="mx-auto size-8 text-primary" aria-hidden="true" />
            <h2 className="mt-3 font-semibold">Chưa có quy tắc duyệt</h2>
            <p className="mx-auto mt-1 max-w-lg text-sm leading-6 text-muted">
              Báo giá hiện được duyệt tự động khi gửi duyệt. Tạo quy tắc đầu tiên để kiểm soát chiết khấu, biên lợi nhuận hoặc tổng giá trị.
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            {data.rules.map((rule) => (
              <RuleCard
                key={rule.id}
                rule={rule}
                options={options}
                canManage={canManage}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
