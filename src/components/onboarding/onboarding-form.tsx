"use client";

import { Building2, Check, ImagePlus, Settings2 } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { AuthMessage, FieldError } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Button } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  createOrganizationAction,
  type OrganizationActionState,
} from "@/src/server/actions/organization";

const industries = [
  "Công nghệ sinh học",
  "Vi sinh",
  "Sinh học phân tử",
  "Thiết bị & vật tư phòng thí nghiệm",
  "Kiểm soát tiệt trùng",
  "Nhà máy dược",
  "Bệnh viện",
  "Trung tâm kiểm nghiệm",
  "Trường đại học & viện nghiên cứu",
  "Khác",
];

const initialState: OrganizationActionState = {
  ok: true,
  data: { organizationId: "", organizationSlug: "" },
};

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function OnboardingForm() {
  const [state, formAction] = useActionState(
    createOrganizationAction,
    initialState,
  );
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const errors = state.ok ? undefined : state.fieldErrors;
  const progress = useMemo(() => `${Math.round((step / 3) * 100)}%`, [step]);

  return (
    <form action={formAction} className="mt-8" noValidate>
      <div className="mb-8">
        <div className="mb-3 flex items-center justify-between text-xs font-semibold text-muted">
          <span>Bước {step} / 3</span>
          <span>{progress}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-ink/5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary to-violet transition-[width] duration-300"
            style={{ width: progress }}
          />
        </div>
      </div>

      <AuthMessage state={state} />

      <section className={step === 1 ? "mt-6 space-y-5" : "hidden"}>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Building2 className="size-5" />
          </span>
          <div>
            <h2 className="font-semibold">Thông tin doanh nghiệp</h2>
            <p className="mt-1 text-sm text-muted">
              Tên và ngành sẽ giúp BioCRM thiết lập workspace phù hợp.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="name">Tên doanh nghiệp</Label>
          <Input
            id="name"
            name="name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (!slug || slug === slugify(name)) setSlug(slugify(event.target.value));
            }}
            placeholder="Công ty CP Công nghệ Biosciences"
            invalid={Boolean(errors?.name)}
            required
          />
          <FieldError errors={errors} name="name" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="slug">Đường dẫn workspace</Label>
          <div className="flex rounded-xl border border-border bg-surface focus-within:border-primary/55 focus-within:ring-3 focus-within:ring-primary/12">
            <span className="flex items-center border-r border-border px-3 text-sm text-muted">
              /app/
            </span>
            <input
              id="slug"
              name="slug"
              value={slug}
              onChange={(event) => setSlug(slugify(event.target.value))}
              className="min-h-11 min-w-0 flex-1 rounded-r-xl bg-transparent px-3 text-sm outline-none"
              placeholder="biosciences"
              required
            />
          </div>
          <FieldError errors={errors} name="slug" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="industry">Ngành hoạt động chính</Label>
          <select
            id="industry"
            name="industry"
            className="min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12"
            defaultValue="Công nghệ sinh học"
          >
            {industries.map((industry) => (
              <option key={industry} value={industry}>
                {industry}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className={step === 2 ? "mt-6 space-y-5" : "hidden"}>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky/10 text-sky-strong">
            <Settings2 className="size-5" />
          </span>
          <div>
            <h2 className="font-semibold">Thiết lập mặc định</h2>
            <p className="mt-1 text-sm text-muted">
              Có thể thay đổi lại trong trang Quản trị.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="taxCode">Mã số thuế</Label>
            <Input id="taxCode" name="taxCode" placeholder="0101234567" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Điện thoại</Label>
            <Input id="phone" name="phone" type="tel" placeholder="028 1234 5678" />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="businessEmail">Email doanh nghiệp</Label>
          <Input
            id="businessEmail"
            name="email"
            type="email"
            placeholder="contact@congty.vn"
          />
          <FieldError errors={errors} name="email" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="currency">Tiền tệ</Label>
            <select
              id="currency"
              name="currency"
              defaultValue="VND"
              className="min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm"
            >
              <option value="VND">VND</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
            </select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="timezone">Múi giờ</Label>
            <select
              id="timezone"
              name="timezone"
              defaultValue="Asia/Ho_Chi_Minh"
              className="min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm"
            >
              <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh (UTC+7)</option>
              <option value="Asia/Bangkok">Asia/Bangkok (UTC+7)</option>
              <option value="Asia/Singapore">Asia/Singapore (UTC+8)</option>
            </select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="defaultTaxRate">Thuế suất VAT mặc định (%)</Label>
          <Input
            id="defaultTaxRate"
            name="defaultTaxRate"
            type="number"
            min="0"
            max="100"
            step="0.01"
            defaultValue="10"
          />
        </div>
      </section>

      <section className={step === 3 ? "mt-6 space-y-5" : "hidden"}>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-success/10 text-success-strong">
            <ImagePlus className="size-5" />
          </span>
          <div>
            <h2 className="font-semibold">Nhận diện workspace</h2>
            <p className="mt-1 text-sm text-muted">
              Logo là tùy chọn; bạn có thể bổ sung sau.
            </p>
          </div>
        </div>
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-primary/35 bg-primary/4 px-6 py-10 text-center transition hover:bg-primary/7">
          <ImagePlus className="size-7 text-primary" />
          <span className="mt-3 text-sm font-semibold">Chọn logo doanh nghiệp</span>
          <span className="mt-1 text-xs text-muted">PNG, JPEG hoặc WebP · tối đa 20 MB</span>
          <input
            type="file"
            name="logo"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
          />
        </label>
        <FieldError errors={errors} name="logo" />

        <div className="rounded-2xl bg-ink/[0.035] p-4">
          <p className="text-sm font-semibold">Checklist sau khi tạo</p>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            {[
              "Mời thành viên và chọn vai trò",
              "Nhập danh sách khách hàng",
              "Thiết lập pipeline và mẫu báo giá",
            ].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <Check className="size-4 text-success" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-6">
        <Button
          variant="ghost"
          onClick={() => setStep((current) => Math.max(1, current - 1))}
          disabled={step === 1}
        >
          Quay lại
        </Button>
        {step < 3 ? (
          <Button
            onClick={() => setStep((current) => Math.min(3, current + 1))}
            disabled={step === 1 && (!name.trim() || !slug)}
          >
            Tiếp tục
          </Button>
        ) : (
          <SubmitButton pendingLabel="Đang tạo workspace...">
            Tạo workspace
          </SubmitButton>
        )}
      </div>
    </form>
  );
}

