"use client";

import { useActionState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/src/components/ui/button";
import {
  saveEntityCustomFieldsAction,
  type CustomFieldActionState,
} from "@/src/server/actions/custom-fields";
import type {
  CustomFieldEntityType,
  EntityCustomField,
} from "@/src/server/queries/custom-fields";

const initialState: CustomFieldActionState = { ok: true, data: {} };

function FieldInput({
  field,
  disabled,
}: {
  field: EntityCustomField;
  disabled: boolean;
}) {
  const name = `field_${field.id}`;
  const scalarValue =
    typeof field.value === "string" ? field.value : "";
  const common = {
    id: name,
    name,
    required: field.isRequired,
    disabled,
  };
  const className =
    "min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20";

  if (field.dataType === "long_text") {
    return (
      <textarea
        {...common}
        rows={4}
        maxLength={10_000}
        defaultValue={scalarValue}
        className={`${className} resize-y py-2.5`}
      />
    );
  }
  if (field.dataType === "single_select") {
    return (
      <select {...common} defaultValue={scalarValue} className={className}>
        <option value="">Chọn…</option>
        {field.options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  if (field.dataType === "multi_select") {
    const selected = Array.isArray(field.value) ? field.value : [];
    return (
      <select
        {...common}
        multiple
        defaultValue={selected}
        className={`${className} min-h-28 py-2`}
      >
        {field.options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  if (field.dataType === "checkbox") {
    return (
      <span className="flex min-h-10 items-center gap-2">
        <input type="hidden" name={name} value="false" />
        <input
          id={name}
          name={name}
          type="checkbox"
          value="true"
          defaultChecked={field.value === true}
          className="size-4 accent-primary"
        />
        <span className="text-sm text-muted">Có</span>
      </span>
    );
  }

  const type =
    field.dataType === "date"
      ? "date"
      : field.dataType === "datetime"
        ? "datetime-local"
        : field.dataType === "email"
          ? "email"
          : field.dataType === "url"
            ? "url"
            : field.dataType === "phone"
              ? "tel"
              : field.dataType === "number" ||
                  field.dataType === "currency" ||
                  field.dataType === "percentage"
                ? "number"
                : "text";
  return (
    <input
      {...common}
      type={type}
      defaultValue={scalarValue}
      step={
        field.dataType === "number" ||
        field.dataType === "currency" ||
        field.dataType === "percentage"
          ? "0.00000001"
          : undefined
      }
      min={field.dataType === "percentage" ? 0 : undefined}
      max={field.dataType === "percentage" ? 100 : undefined}
      maxLength={
        ["text", "url", "email", "phone"].includes(field.dataType)
          ? 2_000
          : undefined
      }
      className={className}
    />
  );
}

export function CustomFieldValueForm({
  entityType,
  entityId,
  fields,
  canWrite,
}: {
  entityType: CustomFieldEntityType;
  entityId: string;
  fields: EntityCustomField[];
  canWrite: boolean;
}) {
  const [state, action, pending] = useActionState(
    saveEntityCustomFieldsAction,
    initialState,
  );

  if (fields.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-7 text-center">
        <p className="font-semibold">Chưa cấu hình trường tùy chỉnh</p>
        <p className="mt-1 text-sm text-muted">
          Quản trị viên có thể tạo trường trong khu vực Quản trị.
        </p>
      </div>
    );
  }

  return (
    <form
      action={action}
      className="rounded-2xl border border-border bg-surface p-5 shadow-card"
    >
      <input type="hidden" name="entityType" value={entityType} />
      <input type="hidden" name="entityId" value={entityId} />
      <div className="grid gap-5 md:grid-cols-2">
        {fields.map((field) => {
          const errors = state.ok
            ? undefined
            : state.fieldErrors?.[`field_${field.id}`];
          return (
            <label
              key={field.id}
              className={
                field.dataType === "long_text"
                  ? "grid gap-1.5 text-sm font-medium md:col-span-2"
                  : "grid gap-1.5 text-sm font-medium"
              }
            >
              <span>
                {field.label}
                {field.isRequired ? (
                  <span className="ml-1 text-danger-strong">*</span>
                ) : null}
              </span>
              <FieldInput field={field} disabled={!canWrite} />
              {errors?.map((error) => (
                <span key={error} className="text-xs text-danger-strong">
                  {error}
                </span>
              ))}
            </label>
          );
        })}
      </div>
      {!state.ok ? (
        <p className="mt-4 rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger-strong">
          {state.error}
        </p>
      ) : state.message ? (
        <p className="mt-4 rounded-xl bg-mint/15 px-3 py-2 text-sm text-success-strong">
          {state.message}
        </p>
      ) : null}
      {canWrite ? (
        <Button type="submit" className="mt-4" disabled={pending}>
          <Save aria-hidden="true" />
          {pending ? "Đang lưu…" : "Lưu trường tùy chỉnh"}
        </Button>
      ) : (
        <p className="mt-4 text-xs text-muted">
          Vai trò hiện tại chỉ có quyền xem các giá trị này.
        </p>
      )}
    </form>
  );
}
