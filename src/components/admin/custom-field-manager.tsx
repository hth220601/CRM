"use client";

import { useActionState } from "react";
import { Braces, Plus, ToggleLeft, ToggleRight } from "lucide-react";
import { Button } from "@/src/components/ui/button";
import {
  createCustomFieldDefinitionAction,
  toggleCustomFieldDefinitionAction,
  type CustomFieldActionState,
} from "@/src/server/actions/custom-fields";
import type { CustomFieldDefinition } from "@/src/server/queries/custom-fields";

const initialState: CustomFieldActionState = { ok: true, data: {} };

const entityLabels: Record<CustomFieldDefinition["entityType"], string> = {
  customer: "Khách hàng",
  contact: "Liên hệ",
  opportunity: "Cơ hội",
  product: "Hàng hóa",
  quotation: "Báo giá",
  order: "Đơn hàng",
};

const dataTypeLabels: Record<CustomFieldDefinition["dataType"], string> = {
  text: "Văn bản ngắn",
  long_text: "Văn bản dài",
  number: "Số",
  currency: "Tiền tệ",
  percentage: "Phần trăm",
  date: "Ngày",
  datetime: "Ngày giờ",
  checkbox: "Có / Không",
  single_select: "Chọn một",
  multi_select: "Chọn nhiều",
  url: "URL",
  email: "Email",
  phone: "Điện thoại",
};

export function CustomFieldManager({
  definitions,
  canManage = true,
}: {
  definitions: CustomFieldDefinition[];
  canManage?: boolean;
}) {
  const [state, action, pending] = useActionState(
    createCustomFieldDefinitionAction,
    initialState,
  );

  return (
    <div
      className={
        canManage
          ? "grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]"
          : "grid gap-5"
      }
    >
      {canManage ? (
        <form
        action={action}
        className="h-fit rounded-2xl border border-border bg-surface p-5 shadow-card"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
            <Plus className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Tạo trường mới</h2>
            <p className="text-xs text-muted">Áp dụng riêng cho workspace này</p>
          </div>
        </div>

        <div className="mt-5 grid gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            Loại bản ghi
            <select
              name="entityType"
              required
              className="min-h-10 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            >
              {Object.entries(entityLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Nhãn hiển thị
            <input
              name="label"
              required
              minLength={2}
              maxLength={120}
              placeholder="Ví dụ: Mã hợp đồng khung"
              className="min-h-10 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Internal key
            <input
              name="internalKey"
              required
              pattern="^[a-z][a-z0-9_]*$"
              maxLength={64}
              placeholder="ma_hop_dong_khung"
              className="min-h-10 rounded-xl border border-border bg-surface px-3 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            />
            <span className="text-xs font-normal text-muted">
              Chữ thường không dấu, số và dấu gạch dưới.
            </span>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Kiểu dữ liệu
            <select
              name="dataType"
              required
              className="min-h-10 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            >
              {Object.entries(dataTypeLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Phương án lựa chọn
            <textarea
              name="optionsText"
              rows={4}
              maxLength={5_000}
              placeholder={"Chỉ dùng cho Chọn một/Chọn nhiều\nMỗi dòng một phương án"}
              className="resize-y rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Thứ tự hiển thị
            <input
              name="displayOrder"
              type="number"
              min={0}
              max={10_000}
              defaultValue={definitions.length * 10}
              className="min-h-10 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              name="isRequired"
              type="checkbox"
              className="size-4 accent-primary"
            />
            Bắt buộc nhập
          </label>
        </div>

        {!state.ok ? (
          <p className="mt-3 rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger-strong">
            {state.error}
          </p>
        ) : state.message ? (
          <p className="mt-3 rounded-xl bg-mint/15 px-3 py-2 text-sm text-success-strong">
            {state.message}
          </p>
        ) : null}
        <Button type="submit" className="mt-4" disabled={pending}>
          <Plus aria-hidden="true" />
          {pending ? "Đang tạo…" : "Tạo trường"}
        </Button>
        </form>
      ) : null}

      <section className="min-w-0 rounded-2xl border border-border bg-surface p-5 shadow-card">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-violet/10 text-violet">
            <Braces className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Định nghĩa hiện có</h2>
            <p className="text-xs text-muted">
              {definitions.length} trường · giá trị được lưu có index theo kiểu
            </p>
          </div>
        </div>

        {definitions.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-border p-7 text-center">
            <p className="font-semibold">Chưa có trường tùy chỉnh</p>
            <p className="mt-1 text-sm text-muted">
              Tạo trường đầu tiên bằng biểu mẫu bên cạnh.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {definitions.map((definition) => (
              <article
                key={definition.id}
                className="rounded-2xl border border-border/80 bg-app/45 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{definition.label}</p>
                    <p className="mt-1 truncate font-mono text-xs text-muted">
                      {definition.internalKey}
                    </p>
                  </div>
                  {canManage ? (
                    <form
                      action={toggleCustomFieldDefinitionAction.bind(
                        null,
                        definition.id,
                        !definition.isActive,
                      )}
                    >
                      <button
                        type="submit"
                        className={
                          definition.isActive
                            ? "text-success-strong"
                            : "text-muted"
                        }
                        title={
                          definition.isActive
                            ? "Tạm ngừng trường"
                            : "Kích hoạt trường"
                        }
                      >
                        {definition.isActive ? (
                          <ToggleRight className="size-7" aria-hidden="true" />
                        ) : (
                          <ToggleLeft className="size-7" aria-hidden="true" />
                        )}
                      </button>
                    </form>
                  ) : (
                    <span className="text-xs font-medium text-muted">
                      {definition.isActive ? "Đang dùng" : "Tạm ngừng"}
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <span className="rounded-full bg-primary-soft px-2 py-1 font-medium text-primary-strong">
                    {entityLabels[definition.entityType]}
                  </span>
                  <span className="rounded-full bg-ink/5 px-2 py-1 text-muted-strong">
                    {dataTypeLabels[definition.dataType]}
                  </span>
                  {definition.isRequired ? (
                    <span className="rounded-full bg-warning/15 px-2 py-1 text-warning-strong">
                      Bắt buộc
                    </span>
                  ) : null}
                </div>
                {definition.options.length > 0 ? (
                  <p className="mt-3 line-clamp-2 text-xs leading-5 text-muted">
                    {definition.options.join(" · ")}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
