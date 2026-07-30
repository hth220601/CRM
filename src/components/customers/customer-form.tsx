"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Save } from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { TaxCodeField } from "@/src/components/customers/tax-code-field";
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
import type { CustomerActionState } from "@/src/server/actions/customers";
import type {
  CustomerDetail,
  CustomerFormOptions,
} from "@/src/server/queries/customers";

type CustomerFormAction = (
  previousState: CustomerActionState,
  formData: FormData,
) => Promise<CustomerActionState>;

const initialState: CustomerActionState = {
  ok: false,
  error: "",
};

function FieldError({
  state,
  name,
}: {
  state: CustomerActionState;
  name: string;
}) {
  if (state.ok) return null;
  const message = state.fieldErrors?.[name]?.[0];
  return message ? (
    <p className="text-xs font-medium text-danger">{message}</p>
  ) : null;
}

const selectClassName =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-foreground shadow-xs outline-none transition focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

const textareaClassName =
  "min-h-28 w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-3 text-sm text-foreground shadow-xs outline-none transition placeholder:text-muted/70 focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

function initialBillingAddress(customer?: CustomerDetail) {
  return customer?.addresses.find(
    (address) => address.addressType === "billing" && address.isPrimary,
  )?.line1;
}

export function CustomerForm({
  action,
  canOverrideDuplicate = false,
  options,
  customer,
}: {
  action: CustomerFormAction;
  canOverrideDuplicate?: boolean;
  options: CustomerFormOptions;
  customer?: CustomerDetail;
}) {
  const [state, formAction] = useActionState(action, initialState);
  const selectedTags = new Set(customer?.tags.map((tag) => tag.id) ?? []);
  const [selectedCustomerTypeId, setSelectedCustomerTypeId] = useState(
    customer?.customerTypeId ?? "",
  );
  const selectedCustomerType = options.customerTypes.find(
    (option) => option.id === selectedCustomerTypeId,
  );
  const taxCodeRequired =
    selectedCustomerType?.taxCodeSubject === "individual"
      ? options.taxCodePolicy.requireForIndividual
      : options.taxCodePolicy.requireForBusiness;

  return (
    <form action={formAction} className="space-y-6">
      {!state.ok && state.error ? (
        <Alert tone="danger" title="Chưa thể lưu">
          {state.error}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Thông tin doanh nghiệp</CardTitle>
          <CardDescription>
            Các trường định danh được dùng để tìm kiếm và phát hiện hồ sơ trùng.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="name">Tên khách hàng *</Label>
            <Input
              id="name"
              name="name"
              required
              maxLength={240}
              defaultValue={customer?.name ?? ""}
              invalid={!state.ok && Boolean(state.fieldErrors?.name)}
            />
            <FieldError state={state} name="name" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="code">Mã khách hàng</Label>
            <Input
              id="code"
              name="code"
              maxLength={80}
              defaultValue={customer?.code ?? ""}
              readOnly={Boolean(customer)}
              placeholder={customer ? undefined : "Để trống để cấp mã tự động"}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="shortName">Tên viết tắt</Label>
            <Input
              id="shortName"
              name="shortName"
              maxLength={120}
              defaultValue={customer?.shortName ?? ""}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="tradingName">Tên giao dịch</Label>
            <Input
              id="tradingName"
              name="tradingName"
              maxLength={240}
              defaultValue={customer?.tradingName ?? ""}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="taxId">
              Mã số thuế{taxCodeRequired ? " *" : ""}
            </Label>
            <TaxCodeField
              canOverrideDuplicate={canOverrideDuplicate && !customer}
              defaultValue={customer?.taxId ?? ""}
              required={taxCodeRequired}
              invalid={!state.ok && Boolean(state.fieldErrors?.taxId)}
            />
            <FieldError state={state} name="taxId" />
            <p className="text-xs text-muted">
              {taxCodeRequired
                ? "Bắt buộc theo chính sách của workspace và loại khách hàng."
                : "Không bắt buộc đối với loại khách hàng này."}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="customerTypeId">Loại khách hàng</Label>
            <select
              id="customerTypeId"
              name="customerTypeId"
              defaultValue={customer?.customerTypeId ?? ""}
              onChange={(event) =>
                setSelectedCustomerTypeId(event.currentTarget.value)
              }
              className={selectClassName}
            >
              <option value="">Chưa phân loại</option>
              {options.customerTypes.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sourceId">Nguồn khách hàng</Label>
            <select
              id="sourceId"
              name="sourceId"
              defaultValue={customer?.sourceId ?? ""}
              className={selectClassName}
            >
              <option value="">Chưa xác định</option>
              {options.sources.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="status">Trạng thái</Label>
            <select
              id="status"
              name="status"
              defaultValue={customer?.status ?? "prospect"}
              className={selectClassName}
            >
              <option value="prospect">Tiềm năng</option>
              <option value="active">Đang hoạt động</option>
              <option value="inactive">Ngừng hoạt động</option>
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="industry">Ngành</Label>
            <Input
              id="industry"
              name="industry"
              maxLength={120}
              defaultValue={customer?.industry ?? ""}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="companySize">Quy mô doanh nghiệp</Label>
            <Input
              id="companySize"
              name="companySize"
              maxLength={80}
              defaultValue={customer?.companySize ?? ""}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="estimatedRevenue">Doanh thu dự kiến</Label>
            <Input
              id="estimatedRevenue"
              name="estimatedRevenue"
              inputMode="decimal"
              defaultValue={customer?.estimatedRevenue ?? "0"}
              invalid={
                !state.ok && Boolean(state.fieldErrors?.estimatedRevenue)
              }
            />
            <FieldError state={state} name="estimatedRevenue" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Liên lạc và địa chỉ</CardTitle>
          <CardDescription>
            Địa chỉ hóa đơn sẽ được lưu thành bản ghi địa chỉ chính.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="phone">Điện thoại</Label>
            <Input
              id="phone"
              name="phone"
              inputMode="tel"
              maxLength={32}
              defaultValue={customer?.phone ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              maxLength={254}
              defaultValue={customer?.email ?? ""}
              invalid={!state.ok && Boolean(state.fieldErrors?.email)}
            />
            <FieldError state={state} name="email" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="website">Website</Label>
            <Input
              id="website"
              name="website"
              maxLength={500}
              defaultValue={customer?.website ?? ""}
              placeholder="https://"
              invalid={!state.ok && Boolean(state.fieldErrors?.website)}
            />
            <FieldError state={state} name="website" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="billingAddress">Địa chỉ hóa đơn</Label>
            <Input
              id="billingAddress"
              name="billingAddress"
              maxLength={500}
              defaultValue={initialBillingAddress(customer) ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="province">Tỉnh / thành phố</Label>
            <Input
              id="province"
              name="province"
              maxLength={100}
              defaultValue={customer?.province ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="district">Quận / huyện</Label>
            <Input
              id="district"
              name="district"
              maxLength={100}
              defaultValue={customer?.district ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ward">Phường / xã</Label>
            <Input
              id="ward"
              name="ward"
              maxLength={100}
              defaultValue={customer?.ward ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="postalCode">Mã bưu chính</Label>
            <Input
              id="postalCode"
              name="postalCode"
              maxLength={20}
              defaultValue={customer?.postalCode ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="countryCode">Mã quốc gia</Label>
            <Input
              id="countryCode"
              name="countryCode"
              maxLength={2}
              defaultValue={customer?.countryCode ?? "VN"}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="latitude">Vĩ độ</Label>
              <Input
                id="latitude"
                name="latitude"
                inputMode="decimal"
                defaultValue={customer?.latitude ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="longitude">Kinh độ</Label>
              <Input
                id="longitude"
                name="longitude"
                inputMode="decimal"
                defaultValue={customer?.longitude ?? ""}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Phân công và thẻ</CardTitle>
          <CardDescription>
            Thay đổi người phụ trách hoặc đội sẽ được ghi lại trong lịch sử.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="ownerMembershipId">Người phụ trách</Label>
            <select
              id="ownerMembershipId"
              name="ownerMembershipId"
              defaultValue={customer?.ownerMembershipId ?? ""}
              className={selectClassName}
            >
              <option value="">Người đang thao tác</option>
              {options.members.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="teamId">Đội phụ trách</Label>
            <select
              id="teamId"
              name="teamId"
              defaultValue={customer?.teamId ?? ""}
              className={selectClassName}
            >
              <option value="">Không gán đội</option>
              {options.teams.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label>Thẻ khách hàng</Label>
            {options.tags.length > 0 ? (
              <div className="flex flex-wrap gap-2 rounded-xl border border-border p-3">
                {options.tags.map((tag) => (
                  <label
                    key={tag.id}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm"
                  >
                    <input
                      type="checkbox"
                      name="tagIds"
                      value={tag.id}
                      defaultChecked={selectedTags.has(tag.id)}
                      className="accent-primary"
                    />
                    {tag.name}
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">
                Workspace chưa có thẻ khách hàng.
              </p>
            )}
            {customer ? (
              <p className="text-xs text-muted">
                Biểu mẫu này gắn thêm thẻ; thẻ hiện có vẫn được giữ để bảo toàn
                lịch sử phân loại.
              </p>
            ) : null}
          </div>
          {customer ? (
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="changeReason">Lý do thay đổi phân công</Label>
              <Input
                id="changeReason"
                name="changeReason"
                maxLength={500}
                placeholder="Không bắt buộc"
              />
            </div>
          ) : null}
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="notes">Ghi chú nội bộ</Label>
            <textarea
              id="notes"
              name="notes"
              maxLength={10_000}
              defaultValue={customer?.notesPlain ?? ""}
              className={textareaClassName}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap justify-end gap-3">
        <Link
          href={
            customer
              ? `/app/khach-hang/${customer.id}`
              : "/app/khach-hang"
          }
          className={buttonVariants({ variant: "outline" })}
        >
          Hủy
        </Link>
        <SubmitButton pendingLabel="Đang lưu...">
          <Save className="size-4" />
          {customer ? "Lưu thay đổi" : "Tạo khách hàng"}
        </SubmitButton>
      </div>
    </form>
  );
}
