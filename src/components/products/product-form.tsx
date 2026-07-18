"use client";

import Link from "next/link";
import { Save } from "lucide-react";
import { useActionState } from "react";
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
import type { ProductActionState } from "@/src/server/actions/products";
import type {
  ProductDetail,
  ProductFormOptions,
} from "@/src/server/queries/products";

type ProductFormAction = (
  state: ProductActionState,
  formData: FormData,
) => Promise<ProductActionState>;

const initialState: ProductActionState = { ok: false, error: "" };
const selectClass =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";
const textareaClass =
  "min-h-28 w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-3 font-sans text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

function FieldError({
  state,
  name,
}: {
  state: ProductActionState;
  name: string;
}) {
  if (state.ok) return null;
  const message = state.fieldErrors?.[name]?.[0];
  return message ? <p className="text-xs text-danger">{message}</p> : null;
}

export function ProductForm({
  action,
  options,
  product,
  defaultCurrency,
}: {
  action: ProductFormAction;
  options: ProductFormOptions;
  product?: ProductDetail;
  defaultCurrency: string;
}) {
  const [state, formAction] = useActionState(action, initialState);

  return (
    <form action={formAction} className="space-y-6">
      {!state.ok && state.error ? (
        <Alert tone="danger" title="Chưa thể lưu">
          {state.error}
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Nhận diện hàng hóa</CardTitle>
          <CardDescription>
            SKU là duy nhất trong workspace và được dùng xuyên suốt quy trình bán
            hàng.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="sku">SKU *</Label>
            <Input
              id="sku"
              name="sku"
              required
              maxLength={80}
              defaultValue={product?.sku ?? ""}
              invalid={!state.ok && Boolean(state.fieldErrors?.sku)}
            />
            <FieldError state={state} name="sku" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="barcode">Mã vạch</Label>
            <Input
              id="barcode"
              name="barcode"
              maxLength={120}
              defaultValue={product?.barcode ?? ""}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="name">Tên hàng hóa *</Label>
            <Input
              id="name"
              name="name"
              required
              maxLength={240}
              defaultValue={product?.name ?? ""}
              invalid={!state.ok && Boolean(state.fieldErrors?.name)}
            />
            <FieldError state={state} name="name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tradeName">Tên thương mại</Label>
            <Input
              id="tradeName"
              name="tradeName"
              maxLength={240}
              defaultValue={product?.tradeName ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="productType">Loại sản phẩm</Label>
            <Input
              id="productType"
              name="productType"
              maxLength={100}
              defaultValue={product?.productType ?? ""}
              placeholder="Thiết bị, hóa chất, vật tư..."
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="brandId">Hãng</Label>
            <select
              id="brandId"
              name="brandId"
              defaultValue={product?.brandId ?? ""}
              className={selectClass}
            >
              <option value="">Không chọn</option>
              {options.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="categoryId">Danh mục</Label>
            <select
              id="categoryId"
              name="categoryId"
              defaultValue={product?.categoryId ?? ""}
              className={selectClass}
            >
              <option value="">Không chọn</option>
              {options.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="unitId">Đơn vị tính</Label>
            <select
              id="unitId"
              name="unitId"
              defaultValue={product?.unitId ?? ""}
              className={selectClass}
            >
              <option value="">Không chọn</option>
              {options.units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="businessStatus">Trạng thái</Label>
            <select
              id="businessStatus"
              name="businessStatus"
              defaultValue={product?.businessStatus ?? "active"}
              className={selectClass}
            >
              <option value="active">Đang kinh doanh</option>
              <option value="inactive">Tạm ngưng</option>
              <option value="discontinued">Ngừng kinh doanh</option>
            </select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Giá & vận hành</CardTitle>
          <CardDescription>
            Giá bán cơ sở được dùng để ước tính cơ hội trước khi lập báo giá.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="salePrice">Giá bán *</Label>
            <Input
              id="salePrice"
              name="salePrice"
              required
              inputMode="decimal"
              defaultValue={product?.salePrice ?? "0"}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="currencyCode">Tiền tệ</Label>
            <Input
              id="currencyCode"
              name="currencyCode"
              required
              maxLength={3}
              defaultValue={product?.currencyCode ?? defaultCurrency}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="vatRate">VAT (%)</Label>
            <Input
              id="vatRate"
              name="vatRate"
              type="number"
              min={0}
              max={100}
              step="0.01"
              defaultValue={product?.vatRate ?? "0"}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="leadTimeDays">Thời gian cung ứng (ngày)</Label>
            <Input
              id="leadTimeDays"
              name="leadTimeDays"
              type="number"
              min={0}
              defaultValue={product?.leadTimeDays ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="shelfLifeDays">Hạn sử dụng (ngày)</Label>
            <Input
              id="shelfLifeDays"
              name="shelfLifeDays"
              type="number"
              min={0}
              defaultValue={product?.shelfLifeDays ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="packaging">Quy cách đóng gói</Label>
            <Input
              id="packaging"
              name="packaging"
              maxLength={240}
              defaultValue={product?.packaging ?? ""}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="storageConditions">Điều kiện bảo quản</Label>
            <Input
              id="storageConditions"
              name="storageConditions"
              maxLength={500}
              defaultValue={product?.storageConditions ?? ""}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mô tả & thông số</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="space-y-2">
            <Label htmlFor="description">Mô tả</Label>
            <textarea
              id="description"
              name="description"
              maxLength={10_000}
              defaultValue={product?.description ?? ""}
              className={textareaClass}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="specifications">Thông số kỹ thuật (JSON)</Label>
            <textarea
              id="specifications"
              name="specifications"
              spellCheck={false}
              defaultValue={JSON.stringify(product?.specifications ?? {}, null, 2)}
              className={`${textareaClass} font-mono`}
            />
            <p className="text-xs text-muted">
              Ví dụ: {`{"model":"X100","accuracy":"±1%"}`}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="salesNotes">Ghi chú bán hàng</Label>
            <textarea
              id="salesNotes"
              name="salesNotes"
              maxLength={5_000}
              defaultValue={product?.salesNotes ?? ""}
              className={textareaClass}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap justify-end gap-3">
        <Link
          href={product ? `/app/hang-hoa/${product.id}` : "/app/hang-hoa"}
          className={buttonVariants({ variant: "outline" })}
        >
          Hủy
        </Link>
        <SubmitButton pendingLabel="Đang lưu...">
          <Save />
          {product ? "Lưu thay đổi" : "Tạo hàng hóa"}
        </SubmitButton>
      </div>
    </form>
  );
}
