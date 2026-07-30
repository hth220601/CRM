"use client";

import Link from "next/link";
import { Save } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Alert } from "@/src/components/ui/alert";
import { buttonVariants } from "@/src/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import type { OpportunityActionState } from "@/src/server/actions/opportunities";
import type {
  OpportunityDetail,
  OpportunityFormOptions,
} from "@/src/server/queries/opportunities";

type OpportunityFormAction = (
  state: OpportunityActionState,
  formData: FormData,
) => Promise<OpportunityActionState>;

const initialState: OpportunityActionState = { ok: false, error: "" };
const selectClass =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";
const textareaClass =
  "min-h-28 w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-3 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

function FieldError({
  state,
  name,
}: {
  state: OpportunityActionState;
  name: string;
}) {
  if (state.ok) return null;
  const message = state.fieldErrors?.[name]?.[0];
  return message ? <p className="text-xs text-danger">{message}</p> : null;
}

export function OpportunityForm({
  action,
  options,
  opportunity,
  defaultCurrency,
  preferredCustomerId,
  preferredContactId,
}: {
  action: OpportunityFormAction;
  options: OpportunityFormOptions;
  opportunity?: OpportunityDetail;
  defaultCurrency: string;
  preferredCustomerId?: string;
  preferredContactId?: string;
}) {
  const defaultPipeline =
    opportunity?.pipelineId ??
    options.pipelines.find((pipeline) => pipeline.isDefault)?.id ??
    options.pipelines[0]?.id ??
    "";
  const [pipelineId, setPipelineId] = useState(defaultPipeline);
  const [state, formAction] = useActionState(action, initialState);
  const stages = useMemo(
    () => options.stages.filter((stage) => stage.pipelineId === pipelineId),
    [options.stages, pipelineId],
  );
  const selectedProducts = new Set(
    opportunity?.products.map((product) => product.productId) ?? [],
  );

  return (
    <form action={formAction} className="space-y-6">
      {preferredCustomerId && !opportunity ? (
        <input
          type="hidden"
          name="customerContextSource"
          value="customer_workspace"
        />
      ) : null}
      {!state.ok && state.error ? (
        <Alert tone="danger" title="Chưa thể lưu">
          {state.error}
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Thông tin cơ hội</CardTitle>
          <CardDescription>
            Xác định khách hàng, giá trị dự kiến và giai đoạn bán hàng hiện tại.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="name">Tên cơ hội *</Label>
            <Input
              id="name"
              name="name"
              required
              maxLength={240}
              defaultValue={opportunity?.name ?? ""}
              invalid={!state.ok && Boolean(state.fieldErrors?.name)}
            />
            <FieldError state={state} name="name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="customerId">Khách hàng *</Label>
            <select
              id="customerId"
              name="customerId"
              required
              disabled={Boolean(preferredCustomerId) && !opportunity}
              defaultValue={
                opportunity?.customerId ?? preferredCustomerId ?? ""
              }
              className={selectClass}
            >
              <option value="" disabled>
                Chọn khách hàng
              </option>
              {options.customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
            {preferredCustomerId && !opportunity ? (
              <input
                type="hidden"
                name="customerId"
                value={preferredCustomerId}
              />
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="primaryContactId">Liên hệ chính</Label>
            <select
              id="primaryContactId"
              name="primaryContactId"
              defaultValue={
                opportunity?.primaryContactId ?? preferredContactId ?? ""
              }
              className={selectClass}
            >
              <option value="">Không chọn</option>
              {options.contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pipelineId">Pipeline *</Label>
            {opportunity ? (
              <>
                <input type="hidden" name="pipelineId" value={pipelineId} />
                <select
                  id="pipelineId"
                  value={pipelineId}
                  disabled
                  className={selectClass}
                >
                  {options.pipelines.map((pipeline) => (
                    <option key={pipeline.id} value={pipeline.id}>
                      {pipeline.name}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted">
                  Đổi giai đoạn bằng bảng Kanban để bảo toàn lịch sử.
                </p>
              </>
            ) : (
              <select
                id="pipelineId"
                name="pipelineId"
                required
                value={pipelineId}
                onChange={(event) => setPipelineId(event.target.value)}
                className={selectClass}
              >
                {options.pipelines.map((pipeline) => (
                  <option key={pipeline.id} value={pipeline.id}>
                    {pipeline.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="stageId">Giai đoạn *</Label>
            {opportunity ? (
              <>
                <input type="hidden" name="stageId" value={opportunity.stageId} />
                <select
                  id="stageId"
                  value={opportunity.stageId}
                  disabled
                  className={selectClass}
                >
                  <option value={opportunity.stageId}>
                    {opportunity.stageName}
                  </option>
                </select>
              </>
            ) : (
              <select
                key={pipelineId}
                id="stageId"
                name="stageId"
                required
                defaultValue={stages.find((stage) => stage.stageType === "open")?.id}
                className={selectClass}
              >
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name} ({stage.probability}%)
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="expectedValue">Giá trị dự kiến *</Label>
            <Input
              id="expectedValue"
              name="expectedValue"
              required
              inputMode="decimal"
              defaultValue={opportunity?.expectedValue ?? "0"}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="currencyCode">Tiền tệ</Label>
            <Input
              id="currencyCode"
              name="currencyCode"
              required
              maxLength={3}
              defaultValue={opportunity?.currencyCode ?? defaultCurrency}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="expectedCloseDate">Ngày dự kiến chốt</Label>
            <Input
              id="expectedCloseDate"
              name="expectedCloseDate"
              type="date"
              defaultValue={opportunity?.expectedCloseDate ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="teamId">Đội phụ trách</Label>
            <select
              id="teamId"
              name="teamId"
              defaultValue={opportunity?.teamId ?? ""}
              className={selectClass}
            >
              <option value="">Không gán đội</option>
              {options.teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="source">Nguồn</Label>
            <Input
              id="source"
              name="source"
              maxLength={120}
              defaultValue={opportunity?.source ?? ""}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="nextAction">Bước tiếp theo</Label>
            <Input
              id="nextAction"
              name="nextAction"
              maxLength={500}
              defaultValue={opportunity?.nextAction ?? ""}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="notes">Ghi chú</Label>
            <textarea
              id="notes"
              name="notes"
              maxLength={10_000}
              defaultValue={opportunity?.notes ?? ""}
              className={textareaClass}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Hàng hóa quan tâm</CardTitle>
          <CardDescription>
            Chọn sản phẩm dự kiến để chuẩn bị cho bước báo giá sau này.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {options.products.length ? (
            <div className="grid max-h-72 gap-2 overflow-y-auto rounded-xl border border-border p-3 sm:grid-cols-2">
              {options.products.map((product) => (
                <label
                  key={product.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-primary-soft/40"
                >
                  <input
                    type="checkbox"
                    name="productIds"
                    value={product.id}
                    defaultChecked={selectedProducts.has(product.id)}
                    className="size-4 accent-primary"
                  />
                  {product.name}
                </label>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">Chưa có hàng hóa đang hoạt động.</p>
          )}
          {opportunity ? (
            <p className="mt-2 text-xs text-muted">
              Sản phẩm mới được bổ sung; liên kết lịch sử hiện có được giữ lại.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <div className="flex flex-wrap justify-end gap-3">
        <Link
          href={opportunity ? `/app/co-hoi/${opportunity.id}` : "/app/co-hoi"}
          className={buttonVariants({ variant: "outline" })}
        >
          Hủy
        </Link>
        <SubmitButton pendingLabel="Đang lưu...">
          <Save />
          {opportunity ? "Lưu thay đổi" : "Tạo cơ hội"}
        </SubmitButton>
      </div>
    </form>
  );
}
