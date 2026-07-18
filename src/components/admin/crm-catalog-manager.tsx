"use client";

import { Plus, ToggleLeft, ToggleRight } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  createCrmCatalogItemAction,
  toggleCrmCatalogItemAction,
  type CrmCatalogActionState,
} from "@/src/server/actions/crm-catalog";
import type {
  CrmCatalogItem,
  CrmCatalogKind,
} from "@/src/server/queries/crm-catalog";

const initialState: CrmCatalogActionState = { ok: true, data: {} };

function CatalogPanel({
  kind,
  title,
  description,
  items,
  canManage,
}: {
  kind: CrmCatalogKind;
  title: string;
  description: string;
  items: CrmCatalogItem[];
  canManage: boolean;
}) {
  const [state, action] = useActionState(
    createCrmCatalogItemAction,
    initialState,
  );
  const errors = state.ok ? undefined : state.fieldErrors;

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted">{description}</p>
      </div>

      {canManage ? (
        <form action={action} className="grid gap-3 rounded-xl bg-app/70 p-4">
          <input type="hidden" name="kind" value={kind} />
          <AuthMessage state={state} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${kind}-key`}>Mã nội bộ</Label>
              <Input
                id={`${kind}-key`}
                name="key"
                placeholder={kind === "customer_type" ? "benh_vien" : "website"}
                invalid={Boolean(errors?.key)}
                required
              />
              <FieldError errors={errors} name="key" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${kind}-name`}>Tên hiển thị</Label>
              <Input
                id={`${kind}-name`}
                name="name"
                placeholder={
                  kind === "customer_type" ? "Bệnh viện" : "Website"
                }
                invalid={Boolean(errors?.name)}
                required
              />
              <FieldError errors={errors} name="name" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {kind === "customer_type" ? (
              <div className="space-y-1.5">
                <Label htmlFor={`${kind}-color`}>Màu nhãn</Label>
                <Input
                  id={`${kind}-color`}
                  name="color"
                  type="color"
                  defaultValue="#5B6CFF"
                  invalid={Boolean(errors?.color)}
                />
                <FieldError errors={errors} name="color" />
              </div>
            ) : (
              <input type="hidden" name="color" value="" />
            )}
            <div className="space-y-1.5">
              <Label htmlFor={`${kind}-sort`}>Thứ tự</Label>
              <Input
                id={`${kind}-sort`}
                name="sortOrder"
                type="number"
                min={0}
                max={10_000}
                defaultValue={items.length * 10}
                invalid={Boolean(errors?.sortOrder)}
              />
              <FieldError errors={errors} name="sortOrder" />
            </div>
          </div>
          <SubmitButton pendingLabel="Đang tạo...">
            <Plus className="size-4" aria-hidden="true" />
            Thêm mục
          </SubmitButton>
        </form>
      ) : null}

      <div className="grid gap-2">
        {items.map((item) => (
          <article
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-border/80 px-4 py-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {item.color ? (
                  <span
                    className="size-3 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                ) : null}
                <p className="truncate font-medium">{item.name}</p>
              </div>
              <p className="mt-1 font-mono text-xs text-muted">
                {item.key} · thứ tự {item.sortOrder}
              </p>
            </div>
            {canManage ? (
              <form
                action={toggleCrmCatalogItemAction.bind(
                  null,
                  item.kind,
                  item.id,
                  !item.isActive,
                )}
              >
                <button
                  type="submit"
                  className={
                    item.isActive ? "text-success-strong" : "text-muted"
                  }
                  aria-label={
                    item.isActive
                      ? `Tạm ngừng ${item.name}`
                      : `Kích hoạt ${item.name}`
                  }
                  title={item.isActive ? "Tạm ngừng" : "Kích hoạt"}
                >
                  {item.isActive ? (
                    <ToggleRight className="size-7" aria-hidden="true" />
                  ) : (
                    <ToggleLeft className="size-7" aria-hidden="true" />
                  )}
                </button>
              </form>
            ) : (
              <span className="text-xs text-muted">
                {item.isActive ? "Đang dùng" : "Tạm ngừng"}
              </span>
            )}
          </article>
        ))}
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">
            Chưa có mục nào trong danh mục.
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function CrmCatalogManager({
  customerTypes,
  customerSources,
  canManage,
}: {
  customerTypes: CrmCatalogItem[];
  customerSources: CrmCatalogItem[];
  canManage: boolean;
}) {
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <CatalogPanel
        kind="customer_type"
        title="Loại khách hàng"
        description="Tùy chỉnh cách phân nhóm khách hàng theo ngành và mô hình hoạt động."
        items={customerTypes}
        canManage={canManage}
      />
      <CatalogPanel
        kind="customer_source"
        title="Nguồn khách hàng"
        description="Quản lý nguồn phát sinh để phân tích hiệu quả kênh bán hàng."
        items={customerSources}
        canManage={canManage}
      />
    </div>
  );
}
