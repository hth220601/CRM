"use client";

import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import { parseTaxCode } from "@/src/lib/tax-code";

type LookupState =
  | "checking"
  | "found"
  | "idle"
  | "invalid"
  | "not_found"
  | "unavailable";

interface LookupCompany {
  address: string | null;
  countryCode: string | null;
  district: string | null;
  email: string | null;
  industry: string | null;
  name: string;
  phone: string | null;
  postalCode: string | null;
  province: string | null;
  shortName: string | null;
  taxCode: string;
  tradingName: string | null;
  ward: string | null;
  website: string | null;
}

interface LookupResponse {
  company: LookupCompany | null;
  duplicate: { code: string; id: string; name: string } | null;
  error?: string;
  message: string;
  provider: string;
  referenceId: string | null;
  status: Exclude<LookupState, "checking" | "idle">;
}

interface LookupMetadata {
  fieldsUpdated: string[];
  provider: string;
  referenceId: string | null;
  status: "found" | "not_found" | "unavailable";
}

const AUTOFILL_FIELDS: ReadonlyArray<
  [keyof LookupCompany, string]
> = [
  ["name", "name"],
  ["shortName", "shortName"],
  ["tradingName", "tradingName"],
  ["industry", "industry"],
  ["phone", "phone"],
  ["email", "email"],
  ["website", "website"],
  ["address", "billingAddress"],
  ["province", "province"],
  ["district", "district"],
  ["ward", "ward"],
  ["postalCode", "postalCode"],
  ["countryCode", "countryCode"],
];

function setUncontrolledField(id: string, value: string) {
  const element = document.getElementById(id);
  if (
    !(
      element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement
    )
  ) {
    return "missing";
  }
  if (element.value.trim()) return element.value === value ? "same" : "conflict";
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  return "updated";
}

export function TaxCodeField({
  canOverrideDuplicate,
  defaultValue,
  invalid,
  required,
}: {
  canOverrideDuplicate: boolean;
  defaultValue: string;
  invalid: boolean;
  required: boolean;
}) {
  const [taxCode, setTaxCode] = useState(defaultValue);
  const [lookupState, setLookupState] = useState<LookupState>("idle");
  const [message, setMessage] = useState("");
  const [duplicate, setDuplicate] =
    useState<LookupResponse["duplicate"]>(null);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [metadata, setMetadata] = useState<LookupMetadata | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const touchedRef = useRef(false);

  const lookup = useCallback(async (value: string) => {
    const parsed = parseTaxCode(value);
    if (!parsed.isValid || parsed.type === "empty") {
      setLookupState(parsed.type === "empty" ? "idle" : "invalid");
      setMessage(
        parsed.type === "empty"
          ? ""
          : "Mã số thuế phải gồm 10 chữ số hoặc 13 chữ số.",
      );
      setDuplicate(null);
      setMetadata(null);
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLookupState("checking");
    setMessage("Đang tra cứu thông tin doanh nghiệp...");
    try {
      const response = await fetch(
        `/api/customers/tax-lookup?taxCode=${encodeURIComponent(parsed.displayValue)}`,
        { signal: controller.signal },
      );
      const payload = (await response.json()) as LookupResponse;
      if (!response.ok) {
        setLookupState(response.status === 400 ? "invalid" : "unavailable");
        setMessage(payload.error ?? "Chưa thể tra cứu mã số thuế.");
        setMetadata(
          payload.provider
            ? {
                fieldsUpdated: [],
                provider: payload.provider,
                referenceId: payload.referenceId,
                status: "unavailable",
              }
            : null,
        );
        return;
      }

      setLookupState(payload.status);
      setMessage(payload.message);
      setDuplicate(payload.duplicate);
      setOverrideEnabled(false);
      const updated: string[] = [];
      if (payload.status === "found" && payload.company) {
        setTaxCode(payload.company.taxCode);
        const skipped: string[] = [];
        for (const [key, id] of AUTOFILL_FIELDS) {
          const value = payload.company[key];
          if (typeof value !== "string" || !value.trim()) continue;
          const result = setUncontrolledField(id, value);
          if (result === "conflict") skipped.push(id);
          if (result === "updated") updated.push(id);
        }
        setConflicts(skipped);
      } else {
        setConflicts([]);
      }
      setMetadata(
        payload.status === "invalid"
          ? null
          : {
              fieldsUpdated: updated,
              provider: payload.provider,
              referenceId: payload.referenceId,
              status: payload.status,
            },
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setLookupState("unavailable");
      setMessage(
        "Dịch vụ tra cứu tạm thời không khả dụng. Bạn có thể tiếp tục nhập thủ công.",
      );
      setMetadata(null);
    }
  }, []);

  useEffect(() => {
    if (!touchedRef.current) return;
    const parsed = parseTaxCode(taxCode);
    if (!parsed.isValid || parsed.type === "empty") return;
    const timeout = window.setTimeout(() => void lookup(taxCode), 500);
    return () => {
      window.clearTimeout(timeout);
      controllerRef.current?.abort();
    };
  }, [lookup, taxCode]);

  return (
    <div className="space-y-2">
      <input
        type="hidden"
        name="taxLookupProvider"
        value={metadata?.provider ?? ""}
      />
      <input
        type="hidden"
        name="taxLookupStatus"
        value={metadata?.status ?? ""}
      />
      <input
        type="hidden"
        name="taxLookupReferenceId"
        value={metadata?.referenceId ?? ""}
      />
      <input
        type="hidden"
        name="taxLookupFieldsUpdated"
        value={JSON.stringify(metadata?.fieldsUpdated ?? [])}
      />
      <div className="flex gap-2">
        <Input
          id="taxId"
          name="taxId"
          maxLength={32}
          required={required}
          value={taxCode}
          onBlur={() => touchedRef.current && void lookup(taxCode)}
          onChange={(event) => {
            touchedRef.current = true;
            setTaxCode(event.currentTarget.value);
            setLookupState("idle");
            setMessage("");
            setDuplicate(null);
            setOverrideEnabled(false);
            setMetadata(null);
          }}
          placeholder="Ví dụ: 0101234567 hoặc 0101234567-001"
          invalid={invalid}
          aria-describedby="tax-code-status"
        />
        <Button
          variant="outline"
          className="shrink-0"
          disabled={lookupState === "checking"}
          onClick={() => {
            touchedRef.current = true;
            void lookup(taxCode);
          }}
          aria-label="Tra cứu mã số thuế"
        >
          {lookupState === "checking" ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <Search />
          )}
          <span className="hidden sm:inline">Tra cứu</span>
        </Button>
      </div>

      <div
        id="tax-code-status"
        className="min-h-5 text-xs text-muted"
        aria-live="polite"
      >
        {lookupState === "found" ? (
          <span className="inline-flex items-center gap-1.5 text-success">
            <CheckCircle2 className="size-3.5" />
            {message}
          </span>
        ) : lookupState !== "idle" ? (
          <span className="inline-flex items-center gap-1.5">
            {lookupState !== "checking" ? (
              <AlertTriangle className="size-3.5 text-warning" />
            ) : null}
            {message}
          </span>
        ) : null}
      </div>

      {duplicate ? (
        <div className="rounded-xl border border-warning/35 bg-warning/8 p-3 text-xs">
          <p className="font-semibold text-foreground">
            MST này đã thuộc hồ sơ {duplicate.code} · {duplicate.name}
          </p>
          <Link
            href={`/app/khach-hang/${duplicate.id}`}
            className="mt-1 inline-flex font-semibold text-primary hover:underline"
          >
            Mở hồ sơ khách hàng hiện có
          </Link>
          {canOverrideDuplicate ? (
            <div className="mt-3 border-t border-warning/25 pt-3">
              <label className="flex items-start gap-2 font-medium">
                <input
                  type="checkbox"
                  name="duplicateOverride"
                  value="on"
                  checked={overrideEnabled}
                  onChange={(event) =>
                    setOverrideEnabled(event.currentTarget.checked)
                  }
                  className="mt-0.5 size-4"
                />
                Tôi xác nhận đây là hồ sơ riêng và cần tiếp tục tạo bản ghi trùng.
              </label>
              <input
                type="hidden"
                name="duplicateReferenceId"
                value={duplicate.id}
              />
              {overrideEnabled ? (
                <textarea
                  name="duplicateOverrideReason"
                  required
                  minLength={3}
                  maxLength={500}
                  placeholder="Nhập lý do bắt buộc để lưu vào nhật ký kiểm toán"
                  className="mt-2 min-h-20 w-full rounded-xl border border-warning/40 bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                />
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-muted">
              Bạn không có quyền tạo thêm hồ sơ trùng mã số thuế này.
            </p>
          )}
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <p className="text-xs text-warning-strong">
          Một số trường đã có dữ liệu nên không bị ghi đè. Anh/chị có thể giữ
          dữ liệu hiện tại hoặc chỉnh sửa thủ công sau khi đối chiếu.
        </p>
      ) : null}
    </div>
  );
}
