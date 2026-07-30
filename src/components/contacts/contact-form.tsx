"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ScanSearch, Save } from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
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
import {
  checkContactDuplicatesAction,
  type ContactActionState,
  type ContactDuplicateActionState,
} from "@/src/server/actions/contacts";
import type {
  ContactCustomerOption,
  ContactListRow,
} from "@/src/server/queries/contacts";

type ContactFormAction = (
  previousState: ContactActionState,
  formData: FormData,
) => Promise<ContactActionState>;

const initialSaveState: ContactActionState = { ok: false, error: "" };
const initialDuplicateState: ContactDuplicateActionState = {
  ok: false,
  error: "",
};
const selectClassName =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-foreground shadow-xs outline-none transition focus:border-primary/55 focus:ring-3 focus:ring-primary/12";
const textareaClassName =
  "min-h-28 w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-3 text-sm text-foreground shadow-xs outline-none transition focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

function FieldError({
  state,
  name,
}: {
  state: ContactActionState;
  name: string;
}) {
  if (state.ok) return null;
  const message = state.fieldErrors?.[name]?.[0];
  return message ? (
    <p className="text-xs font-medium text-danger">{message}</p>
  ) : null;
}

export function ContactForm({
  action,
  customers,
  contact,
  preferredCustomerId,
}: {
  action: ContactFormAction;
  customers: ContactCustomerOption[];
  contact?: ContactListRow;
  preferredCustomerId?: string;
}) {
  const [state, saveAction] = useActionState(action, initialSaveState);
  const [duplicateState, duplicateAction] = useActionState(
    checkContactDuplicatesAction,
    initialDuplicateState,
  );

  return (
    <form action={saveAction} className="space-y-6">
      {preferredCustomerId && !contact ? (
        <input
          type="hidden"
          name="customerContextSource"
          value="customer_workspace"
        />
      ) : null}
      {contact ? (
        <input type="hidden" name="contactId" value={contact.id} />
      ) : null}
      {!state.ok && state.error ? (
        <Alert tone="danger" title="Chưa thể lưu">
          {state.error}
        </Alert>
      ) : null}
      {duplicateState.ok ? (
        <Alert
          tone={
            duplicateState.data.suggestions.length > 0 ? "info" : "success"
          }
          title="Kết quả kiểm tra trùng"
        >
          <p>{duplicateState.message}</p>
          {duplicateState.data.suggestions.length > 0 ? (
            <ul className="mt-2 space-y-2">
              {duplicateState.data.suggestions.map((suggestion) => (
                <li key={suggestion.id}>
                  <Link
                    href={`/app/lien-he/${suggestion.id}`}
                    className="font-semibold underline underline-offset-2"
                  >
                    {suggestion.fullName}
                  </Link>{" "}
                  · {suggestion.customerName} · điểm {suggestion.score}/100
                </li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : duplicateState.error ? (
        <Alert tone="danger">{duplicateState.error}</Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Thông tin liên hệ</CardTitle>
          <CardDescription>
            Liên hệ luôn thuộc một khách hàng và kế thừa phạm vi phụ trách của
            khách hàng đó.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="customerId">Khách hàng *</Label>
            <select
              id="customerId"
              name="customerId"
              required
              disabled={Boolean(preferredCustomerId) && !contact}
              defaultValue={
                contact?.customerId ?? preferredCustomerId ?? ""
              }
              className={selectClassName}
            >
              <option value="" disabled>
                Chọn khách hàng
              </option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.code} · {customer.name}
                </option>
              ))}
            </select>
            {preferredCustomerId && !contact ? (
              <input
                type="hidden"
                name="customerId"
                value={preferredCustomerId}
              />
            ) : null}
            {preferredCustomerId && !contact ? (
              <p className="text-xs text-muted">
                Khách hàng được khóa theo hồ sơ đang thao tác.
              </p>
            ) : null}
            <FieldError state={state} name="customerId" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="fullName">Họ và tên *</Label>
            <Input
              id="fullName"
              name="fullName"
              required
              maxLength={160}
              defaultValue={contact?.fullName ?? ""}
              invalid={!state.ok && Boolean(state.fieldErrors?.fullName)}
            />
            <FieldError state={state} name="fullName" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="jobTitle">Chức danh</Label>
            <Input
              id="jobTitle"
              name="jobTitle"
              maxLength={120}
              defaultValue={contact?.jobTitle ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="department">Phòng ban</Label>
            <Input
              id="department"
              name="department"
              maxLength={120}
              defaultValue={contact?.departmentName ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Điện thoại</Label>
            <Input
              id="phone"
              name="phone"
              inputMode="tel"
              maxLength={32}
              defaultValue={contact?.phone ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="secondaryPhone">Điện thoại phụ</Label>
            <Input
              id="secondaryPhone"
              name="secondaryPhone"
              inputMode="tel"
              maxLength={32}
              defaultValue={contact?.secondaryPhone ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              maxLength={254}
              defaultValue={contact?.email ?? ""}
              invalid={!state.ok && Boolean(state.fieldErrors?.email)}
            />
            <FieldError state={state} name="email" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="zalo">Zalo</Label>
            <Input
              id="zalo"
              name="zalo"
              maxLength={80}
              defaultValue={contact?.zalo ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="birthday">Ngày sinh</Label>
            <Input
              id="birthday"
              name="birthday"
              type="date"
              defaultValue={contact?.birthDate ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="status">Trạng thái</Label>
            <select
              id="status"
              name="status"
              defaultValue={contact?.status ?? "active"}
              className={selectClassName}
            >
              <option value="active">Đang hoạt động</option>
              <option value="inactive">Ngừng hoạt động</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="consentStatus">Đồng ý liên lạc</Label>
            <select
              id="consentStatus"
              name="consentStatus"
              defaultValue={contact?.consentStatus ?? "unknown"}
              className={selectClassName}
            >
              <option value="unknown">Chưa xác định</option>
              <option value="granted">Đã đồng ý</option>
              <option value="withdrawn">Đã rút lại</option>
            </select>
          </div>
          <div className="space-y-3 md:col-span-2">
            <Label>Vai trò trong quyết định mua</Label>
            <div className="flex flex-wrap gap-3">
              {[
                ["isPrimary", "Liên hệ chính", contact?.isPrimary],
                [
                  "isDecisionMaker",
                  "Người ra quyết định",
                  contact?.isDecisionMaker,
                ],
                ["isInfluencer", "Người ảnh hưởng", contact?.isInfluencer],
              ].map(([name, label, selected]) => (
                <label
                  key={String(name)}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    name={String(name)}
                    defaultChecked={Boolean(selected)}
                    className="accent-primary"
                  />
                  {String(label)}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="notes">Ghi chú nội bộ</Label>
            <textarea
              id="notes"
              name="notes"
              maxLength={5_000}
              defaultValue={contact?.notesPlain ?? ""}
              className={textareaClassName}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="submit"
          formAction={duplicateAction}
          className={buttonVariants({ variant: "outline" })}
        >
          <ScanSearch className="size-4" />
          Kiểm tra trùng
        </button>
        <div className="flex gap-3">
          <Link
            href={contact ? `/app/lien-he/${contact.id}` : "/app/lien-he"}
            className={buttonVariants({ variant: "outline" })}
          >
            Hủy
          </Link>
          <SubmitButton pendingLabel="Đang lưu...">
            <Save className="size-4" />
            {contact ? "Lưu thay đổi" : "Tạo liên hệ"}
          </SubmitButton>
        </div>
      </div>

      {contact?.tags.length ? (
        <div className="flex flex-wrap gap-2">
          {contact.tags.map((tag) => (
            <Badge key={tag.id}>{tag.name}</Badge>
          ))}
        </div>
      ) : null}
    </form>
  );
}
