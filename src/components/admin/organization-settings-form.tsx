"use client";

import {
  Building2,
  ImageUp,
  Palette,
  Save,
  Settings2,
} from "lucide-react";
import { useActionState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import { createBrowserSupabaseClient } from "@/src/lib/supabase/client";
import {
  updateOrganizationSettingsAction,
  type AdminActionState,
} from "@/src/server/actions/admin";
import type { OrganizationSettingsData } from "@/src/server/queries/admin";

const initialState: AdminActionState = { ok: true, data: {} };
const selectClass =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";
const textareaClass =
  "min-h-24 w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-3 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

export function OrganizationSettingsForm({
  settings,
}: {
  settings: OrganizationSettingsData;
}) {
  const [state, formAction] = useActionState(
    updateOrganizationSettingsAction,
    initialState,
  );
  const errors = state.ok ? undefined : state.fieldErrors;
  const storage = createBrowserSupabaseClient()?.storage.from(
    "tenant-branding",
  );
  const logoUrl = settings.logoPath
    ? storage?.getPublicUrl(settings.logoPath).data.publicUrl
    : null;
  const faviconUrl = settings.faviconPath
    ? storage?.getPublicUrl(settings.faviconPath).data.publicUrl
    : null;

  return (
    <form action={formAction} className="space-y-6" noValidate>
      <AuthMessage state={state} />

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
            <Building2 className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Thông tin doanh nghiệp</h2>
            <p className="text-sm text-muted">
              Dùng trên báo giá, đơn hàng và email gửi khách hàng.
            </p>
          </div>
        </div>
        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          <label className="rounded-2xl border border-dashed border-border bg-app/60 p-4">
            <span className="flex items-center gap-3">
              <span
                className="grid size-14 shrink-0 place-items-center rounded-2xl bg-surface bg-contain bg-center bg-no-repeat text-primary shadow-sm"
                style={
                  logoUrl ? { backgroundImage: `url("${logoUrl}")` } : undefined
                }
              >
                {logoUrl ? null : <ImageUp className="size-5" aria-hidden="true" />}
              </span>
              <span>
                <span className="block text-sm font-semibold">
                  Logo workspace
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-muted">
                  PNG, JPEG hoặc WebP · tối đa 2 MB
                </span>
              </span>
            </span>
            <input
              name="logo"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="mt-3 block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-2 file:font-semibold file:text-primary-strong"
            />
            <FieldError errors={errors} name="logo" />
          </label>
          <label className="rounded-2xl border border-dashed border-border bg-app/60 p-4">
            <span className="flex items-center gap-3">
              <span
                className="grid size-14 shrink-0 place-items-center rounded-2xl bg-surface bg-contain bg-center bg-no-repeat text-violet shadow-sm"
                style={
                  faviconUrl
                    ? { backgroundImage: `url("${faviconUrl}")` }
                    : undefined
                }
              >
                {faviconUrl ? null : <ImageUp className="size-5" aria-hidden="true" />}
              </span>
              <span>
                <span className="block text-sm font-semibold">
                  Favicon workspace
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-muted">
                  Nên dùng ảnh vuông, tối thiểu 64 × 64 px
                </span>
              </span>
            </span>
            <input
              name="favicon"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="mt-3 block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-violet/10 file:px-3 file:py-2 file:font-semibold file:text-violet"
            />
            <FieldError errors={errors} name="favicon" />
          </label>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="workspaceName">Tên workspace</Label>
            <Input
              id="workspaceName"
              name="workspaceName"
              defaultValue={settings.workspaceName}
              invalid={Boolean(errors?.workspaceName)}
              required
            />
            <FieldError errors={errors} name="workspaceName" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="legalName">Tên pháp lý</Label>
            <Input
              id="legalName"
              name="legalName"
              defaultValue={settings.legalName ?? ""}
              invalid={Boolean(errors?.legalName)}
            />
            <FieldError errors={errors} name="legalName" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="industry">Ngành nghề</Label>
            <Input
              id="industry"
              name="industry"
              defaultValue={settings.industry ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="taxId">Mã số thuế</Label>
            <Input
              id="taxId"
              name="taxId"
              defaultValue={settings.taxId ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email doanh nghiệp</Label>
            <Input
              id="email"
              name="email"
              type="email"
              defaultValue={settings.email ?? ""}
              invalid={Boolean(errors?.email)}
            />
            <FieldError errors={errors} name="email" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Điện thoại</Label>
            <Input
              id="phone"
              name="phone"
              defaultValue={settings.phone ?? ""}
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="addressLine1">Địa chỉ</Label>
            <Input
              id="addressLine1"
              name="addressLine1"
              defaultValue={settings.address.line1 ?? ""}
              placeholder="Số nhà, đường, phường/xã"
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="addressLine2">Thông tin địa chỉ bổ sung</Label>
            <textarea
              id="addressLine2"
              name="addressLine2"
              defaultValue={settings.address.line2 ?? ""}
              className={textareaClass}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="province">Tỉnh/Thành phố</Label>
            <Input
              id="province"
              name="province"
              defaultValue={settings.address.province ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="country">Quốc gia</Label>
            <Input
              id="country"
              name="country"
              defaultValue={settings.address.country ?? "Việt Nam"}
            />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-violet/10 text-violet">
            <Palette className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Nhận diện và tài liệu</h2>
            <p className="text-sm text-muted">
              Chuẩn bị sẵn white-label theo từng workspace.
            </p>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="primaryColor">Màu thương hiệu</Label>
            <div className="flex gap-3">
              <Input
                id="primaryColorPicker"
                name="primaryColorPreview"
                type="color"
                defaultValue={settings.primaryColor}
                aria-label="Chọn màu thương hiệu"
                className="w-14 shrink-0 cursor-pointer p-1.5"
                onInput={(event) => {
                  const input = document.getElementById(
                    "primaryColor",
                  ) as HTMLInputElement | null;
                  if (input) input.value = event.currentTarget.value;
                }}
              />
              <Input
                id="primaryColor"
                name="primaryColor"
                defaultValue={settings.primaryColor}
                pattern="^#[0-9A-Fa-f]{6}$"
                invalid={Boolean(errors?.primaryColor)}
                required
              />
            </div>
            <FieldError errors={errors} name="primaryColor" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pdfTemplateKey">Mẫu PDF</Label>
            <select
              id="pdfTemplateKey"
              name="pdfTemplateKey"
              defaultValue={settings.pdfTemplateKey}
              className={selectClass}
            >
              <option value="standard">Tiêu chuẩn</option>
              <option value="compact">Gọn</option>
              <option value="formal">Trang trọng</option>
            </select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="emailSenderName">Tên người gửi email</Label>
            <Input
              id="emailSenderName"
              name="emailSenderName"
              defaultValue={settings.emailSenderName ?? ""}
              placeholder={settings.workspaceName}
            />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-sky/10 text-sky-strong">
            <Settings2 className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Quy ước nghiệp vụ</h2>
            <p className="text-sm text-muted">
              Tiền tệ, múi giờ, thuế và prefix sinh mã tự động.
            </p>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="customerCodePrefix">Prefix khách hàng</Label>
            <Input
              id="customerCodePrefix"
              name="customerCodePrefix"
              defaultValue={settings.customerCodePrefix}
              invalid={Boolean(errors?.customerCodePrefix)}
            />
            <FieldError errors={errors} name="customerCodePrefix" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="quotationCodePrefix">Prefix báo giá</Label>
            <Input
              id="quotationCodePrefix"
              name="quotationCodePrefix"
              defaultValue={settings.quotationCodePrefix}
              invalid={Boolean(errors?.quotationCodePrefix)}
            />
            <FieldError errors={errors} name="quotationCodePrefix" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="orderCodePrefix">Prefix đơn hàng</Label>
            <Input
              id="orderCodePrefix"
              name="orderCodePrefix"
              defaultValue={settings.orderCodePrefix}
              invalid={Boolean(errors?.orderCodePrefix)}
            />
            <FieldError errors={errors} name="orderCodePrefix" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="locale">Ngôn ngữ</Label>
            <select
              id="locale"
              name="locale"
              defaultValue={settings.locale}
              className={selectClass}
            >
              <option value="vi-VN">Tiếng Việt</option>
              <option value="en-US">English</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="currencyCode">Tiền tệ</Label>
            <select
              id="currencyCode"
              name="currencyCode"
              defaultValue={settings.currencyCode}
              className={selectClass}
            >
              <option value="VND">VND — Việt Nam đồng</option>
              <option value="USD">USD — US Dollar</option>
              <option value="EUR">EUR — Euro</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="timezone">Múi giờ</Label>
            <select
              id="timezone"
              name="timezone"
              defaultValue={settings.timezone}
              className={selectClass}
            >
              <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh</option>
              <option value="Asia/Bangkok">Asia/Bangkok</option>
              <option value="Asia/Singapore">Asia/Singapore</option>
              <option value="UTC">UTC</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="defaultVatRate">Thuế VAT mặc định (%)</Label>
            <Input
              id="defaultVatRate"
              name="defaultVatRate"
              type="number"
              min={0}
              max={100}
              step="0.01"
              defaultValue={settings.defaultVatRate}
              invalid={Boolean(errors?.defaultVatRate)}
            />
            <FieldError errors={errors} name="defaultVatRate" />
          </div>
          <label className="flex min-h-20 cursor-pointer items-start gap-3 rounded-xl border border-border bg-app/45 p-4 sm:col-span-2 lg:col-span-1">
            <input
              type="checkbox"
              name="requireTaxCodeForBusiness"
              defaultChecked={settings.requireTaxCodeForBusiness}
              className="mt-0.5 size-4 rounded border-border accent-primary"
            />
            <span>
              <span className="block text-sm font-semibold">
                Bắt buộc MST với tổ chức
              </span>
              <span className="mt-1 block text-xs leading-5 text-muted">
                Áp dụng cho doanh nghiệp, bệnh viện, nhà máy, trường học và
                các khách hàng B2B tương đương.
              </span>
            </span>
          </label>
          <label className="flex min-h-20 cursor-pointer items-start gap-3 rounded-xl border border-border bg-app/45 p-4 sm:col-span-2 lg:col-span-1">
            <input
              type="checkbox"
              name="requireTaxCodeForIndividual"
              defaultChecked={settings.requireTaxCodeForIndividual}
              className="mt-0.5 size-4 rounded border-border accent-primary"
            />
            <span>
              <span className="block text-sm font-semibold">
                Bắt buộc MST với cá nhân
              </span>
              <span className="mt-1 block text-xs leading-5 text-muted">
                Mặc định tắt; workspace có thể bật khi quy trình nghiệp vụ yêu
                cầu cá nhân phải có mã số thuế.
              </span>
            </span>
          </label>
        </div>
      </section>

      <div className="sticky bottom-4 flex justify-end rounded-2xl border border-border bg-surface/95 p-3 shadow-lg backdrop-blur">
        <SubmitButton pendingLabel="Đang lưu cấu hình...">
          <Save className="size-4" />
          Lưu cấu hình
        </SubmitButton>
      </div>
    </form>
  );
}
