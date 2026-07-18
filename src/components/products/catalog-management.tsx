"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  createBrandAction,
  createCategoryAction,
  createPriceListAction,
  type CatalogActionState,
} from "@/src/server/actions/products";
import type { CatalogManagementData } from "@/src/server/queries/products";

const initialState: CatalogActionState = { ok: false, error: "" };
const selectClass =
  "min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground";

function Result({ state }: { state: CatalogActionState }) {
  if (!state.ok && !state.error) return null;
  return state.ok ? (
    <Alert tone="success">{state.message ?? "Đã tạo danh mục."}</Alert>
  ) : (
    <Alert tone="danger">{state.error}</Alert>
  );
}

function BrandPanel({
  data,
  canWrite,
}: {
  data: CatalogManagementData;
  canWrite: boolean;
}) {
  const [state, action] = useActionState(createBrandAction, initialState);
  return (
    <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Thêm hãng</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={action} className="grid gap-4">
              <Result state={state} />
              <div className="space-y-2">
                <Label htmlFor="brand-code">Mã *</Label>
                <Input id="brand-code" name="code" required maxLength={50} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="brand-name">Tên hãng *</Label>
                <Input id="brand-name" name="name" required maxLength={160} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="website">Website</Label>
                <Input id="website" name="website" maxLength={500} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="countryCode">Mã quốc gia</Label>
                <Input id="countryCode" name="countryCode" maxLength={2} />
              </div>
              <SubmitButton pendingLabel="Đang tạo...">Tạo hãng</SubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Danh sách hãng ({data.brands.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.brands.map((brand) => (
            <div
              key={brand.id}
              className="flex items-center justify-between rounded-xl border border-border px-4 py-3"
            >
              <div>
                <p className="font-semibold">{brand.name}</p>
                <p className="text-xs text-muted">
                  {brand.code} · {brand.countryCode ?? "—"}
                </p>
              </div>
              <Badge tone={brand.isActive ? "success" : "neutral"}>
                {brand.isActive ? "Hoạt động" : "Tạm ngưng"}
              </Badge>
            </div>
          ))}
          {!data.brands.length ? (
            <p className="py-8 text-center text-sm text-muted">Chưa có hãng.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function CategoryPanel({
  data,
  canWrite,
}: {
  data: CatalogManagementData;
  canWrite: boolean;
}) {
  const [state, action] = useActionState(createCategoryAction, initialState);
  return (
    <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Thêm danh mục</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={action} className="grid gap-4">
              <Result state={state} />
              <div className="space-y-2">
                <Label htmlFor="category-code">Mã *</Label>
                <Input id="category-code" name="code" required maxLength={50} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-name">Tên *</Label>
                <Input id="category-name" name="name" required maxLength={160} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="parentId">Danh mục cha</Label>
                <select id="parentId" name="parentId" className={selectClass}>
                  <option value="">Không có</option>
                  {data.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-description">Mô tả</Label>
                <Input
                  id="category-description"
                  name="description"
                  maxLength={2_000}
                />
              </div>
              <SubmitButton pendingLabel="Đang tạo...">
                Tạo danh mục
              </SubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Danh mục ({data.categories.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.categories.map((category) => (
            <div
              key={category.id}
              className="flex items-center justify-between rounded-xl border border-border px-4 py-3"
            >
              <div>
                <p className="font-semibold">{category.name}</p>
                <p className="text-xs text-muted">{category.code}</p>
              </div>
              <Badge tone={category.isActive ? "success" : "neutral"}>
                {category.isActive ? "Hoạt động" : "Tạm ngưng"}
              </Badge>
            </div>
          ))}
          {!data.categories.length ? (
            <p className="py-8 text-center text-sm text-muted">
              Chưa có danh mục.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function PriceListPanel({
  data,
  canWrite,
  currencyCode,
}: {
  data: CatalogManagementData;
  canWrite: boolean;
  currencyCode: string;
}) {
  const [state, action] = useActionState(createPriceListAction, initialState);
  return (
    <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Thêm bảng giá</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={action} className="grid gap-4">
              <Result state={state} />
              <div className="space-y-2">
                <Label htmlFor="price-code">Mã *</Label>
                <Input id="price-code" name="code" required maxLength={50} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="price-name">Tên *</Label>
                <Input id="price-name" name="name" required maxLength={160} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="price-currency">Tiền tệ</Label>
                <Input
                  id="price-currency"
                  name="currencyCode"
                  required
                  maxLength={3}
                  defaultValue={currencyCode}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="validFrom">Từ ngày</Label>
                  <Input id="validFrom" name="validFrom" type="date" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="validTo">Đến ngày</Label>
                  <Input id="validTo" name="validTo" type="date" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="isDefault" className="accent-primary" />
                Bảng giá mặc định
              </label>
              <SubmitButton pendingLabel="Đang tạo...">
                Tạo bảng giá
              </SubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Bảng giá ({data.priceLists.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.priceLists.map((priceList) => (
            <div
              key={priceList.id}
              className="flex items-center justify-between rounded-xl border border-border px-4 py-3"
            >
              <div>
                <p className="font-semibold">{priceList.name}</p>
                <p className="text-xs text-muted">
                  {priceList.code} · {priceList.currencyCode}
                </p>
              </div>
              <div className="flex gap-1">
                {priceList.isDefault ? <Badge tone="primary">Mặc định</Badge> : null}
                <Badge tone={priceList.isActive ? "success" : "neutral"}>
                  {priceList.isActive ? "Hoạt động" : "Tạm ngưng"}
                </Badge>
              </div>
            </div>
          ))}
          {!data.priceLists.length ? (
            <p className="py-8 text-center text-sm text-muted">
              Chưa có bảng giá.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

export function CatalogManagement({
  view,
  data,
  canWrite,
  currencyCode,
}: {
  view: "brands" | "categories" | "price-lists";
  data: CatalogManagementData;
  canWrite: boolean;
  currencyCode: string;
}) {
  if (view === "brands") return <BrandPanel data={data} canWrite={canWrite} />;
  if (view === "categories") {
    return <CategoryPanel data={data} canWrite={canWrite} />;
  }
  return (
    <PriceListPanel
      data={data}
      canWrite={canWrite}
      currencyCode={currencyCode}
    />
  );
}
