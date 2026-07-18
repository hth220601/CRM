"use client";

import { useActionState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Coins,
  Download,
  FileText,
  History,
  Link2,
  Trash2,
} from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { DeleteAttachmentForm } from "@/src/components/files/delete-attachment-form";
import { FileUploadPanel } from "@/src/components/files/file-upload-panel";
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
import { ConfirmSubmitButton } from "@/src/components/workbench/confirm-submit-button";
import {
  addProductEquivalentAction,
  deleteProductEquivalentAction,
  deleteProductPriceItemAction,
  upsertProductPriceItemAction,
  type ProductCatalogActionState,
} from "@/src/server/actions/products";
import type {
  ProductCatalogWorkspace,
  ProductPrice,
} from "@/src/server/queries/products";

const initialState: ProductCatalogActionState = { ok: false, error: "" };
const selectClass =
  "min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground";

function money(value: string, currency: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function priceReason(reason: string | null) {
  const labels: Record<string, string> = {
    initial_snapshot: "Ghi nhận giá hiện tại",
    base_price_created: "Tạo giá bán cơ sở",
    base_price_updated: "Cập nhật giá bán cơ sở",
    price_list_item_created: "Thêm dòng bảng giá",
    price_list_item_updated: "Cập nhật dòng bảng giá",
  };
  return reason ? (labels[reason] ?? reason) : "Cập nhật giá";
}

function Result({ state }: { state: ProductCatalogActionState }) {
  if (!state.ok && !state.error) return null;
  return state.ok ? (
    <Alert tone="success">{state.message ?? "Đã lưu thay đổi."}</Alert>
  ) : (
    <Alert tone="danger">{state.error}</Alert>
  );
}

function useRefreshAfterSuccess(state: ProductCatalogActionState) {
  const router = useRouter();
  useEffect(() => {
    if (state.ok && state.message) router.refresh();
  }, [router, state]);
}

function PriceItemEditor({
  productId,
  item,
  workspace,
}: {
  productId: string;
  item: ProductPrice;
  workspace: ProductCatalogWorkspace;
}) {
  const [editState, editAction] = useActionState(
    upsertProductPriceItemAction,
    initialState,
  );
  const [deleteState, deleteAction] = useActionState(
    deleteProductPriceItemAction,
    initialState,
  );
  useRefreshAfterSuccess(editState);
  useRefreshAfterSuccess(deleteState);

  return (
    <div className="rounded-xl border border-border p-4">
      <form action={editAction} className="grid gap-3 md:grid-cols-4">
        <input type="hidden" name="productId" value={productId} />
        <input type="hidden" name="itemId" value={item.id} />
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor={`price-list-${item.id}`}>Bảng giá</Label>
          <select
            id={`price-list-${item.id}`}
            name="priceListId"
            defaultValue={item.priceListId}
            className={selectClass}
          >
            {workspace.priceLists.map((priceList) => (
              <option key={priceList.id} value={priceList.id}>
                {priceList.name} · {priceList.currencyCode}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`unit-price-${item.id}`}>Đơn giá</Label>
          <Input
            id={`unit-price-${item.id}`}
            name="unitPrice"
            required
            inputMode="decimal"
            defaultValue={item.unitPrice}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`minimum-${item.id}`}>SL tối thiểu</Label>
          <Input
            id={`minimum-${item.id}`}
            name="minimumQuantity"
            required
            inputMode="decimal"
            defaultValue={item.minimumQuantity}
          />
        </div>
        <div className="space-y-1.5 md:col-span-3">
          <Label htmlFor={`reason-${item.id}`}>Lý do thay đổi</Label>
          <Input
            id={`reason-${item.id}`}
            name="reason"
            maxLength={500}
            placeholder="Ví dụ: Điều chỉnh giá quý III"
          />
        </div>
        <div className="flex items-end">
          <SubmitButton className="w-full" pendingLabel="Đang lưu…">
            Lưu giá
          </SubmitButton>
        </div>
        <div className="md:col-span-4">
          <Result state={editState} />
        </div>
      </form>

      <form
        action={deleteAction}
        className="mt-3 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row"
      >
        <input type="hidden" name="productId" value={productId} />
        <input type="hidden" name="itemId" value={item.id} />
        <Input
          name="reason"
          required
          minLength={3}
          maxLength={500}
          placeholder="Lý do xóa dòng giá"
          aria-label={`Lý do xóa giá ${item.priceListName ?? ""}`}
          className="sm:max-w-sm"
        />
        <ConfirmSubmitButton
          confirmation="Xóa dòng giá này? Lịch sử thay đổi trước đó vẫn được giữ lại."
          className="justify-center text-danger-strong hover:bg-danger/10"
        >
          <Trash2 aria-hidden="true" />
          Xóa
        </ConfirmSubmitButton>
      </form>
      <Result state={deleteState} />
    </div>
  );
}

function PriceManagement({
  productId,
  prices,
  workspace,
  canWrite,
}: {
  productId: string;
  prices: ProductPrice[];
  workspace: ProductCatalogWorkspace;
  canWrite: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState(
    upsertProductPriceItemAction,
    initialState,
  );
  useRefreshAfterSuccess(state);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bảng giá theo số lượng</CardTitle>
        <CardDescription>
          Mỗi mức số lượng là một dòng giá độc lập và được ghi vào lịch sử khi
          thay đổi.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {canWrite && workspace.priceLists.length ? (
          <form
            ref={formRef}
            action={action}
            className="grid gap-3 rounded-xl bg-app p-4 md:grid-cols-4"
          >
            <input type="hidden" name="productId" value={productId} />
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="new-price-list">Bảng giá</Label>
              <select
                id="new-price-list"
                name="priceListId"
                required
                defaultValue=""
                className={selectClass}
              >
                <option value="" disabled>
                  Chọn bảng giá…
                </option>
                {workspace.priceLists.map((priceList) => (
                  <option key={priceList.id} value={priceList.id}>
                    {priceList.name} · {priceList.currencyCode}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-unit-price">Đơn giá</Label>
              <Input
                id="new-unit-price"
                name="unitPrice"
                required
                inputMode="decimal"
                placeholder="0"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-minimum">SL tối thiểu</Label>
              <Input
                id="new-minimum"
                name="minimumQuantity"
                required
                inputMode="decimal"
                defaultValue="1"
              />
            </div>
            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="new-price-reason">Ghi chú</Label>
              <Input
                id="new-price-reason"
                name="reason"
                maxLength={500}
                placeholder="Nguồn hoặc lý do áp dụng giá"
              />
            </div>
            <div className="flex items-end">
              <SubmitButton className="w-full" pendingLabel="Đang thêm…">
                Thêm mức giá
              </SubmitButton>
            </div>
            <div className="md:col-span-4">
              <Result state={state} />
            </div>
          </form>
        ) : canWrite ? (
          <Alert>
            Cần tạo ít nhất một bảng giá đang hoạt động.{" "}
            <Link
              href="/app/hang-hoa?view=price-lists"
              className="font-semibold underline"
            >
              Mở quản lý bảng giá
            </Link>
          </Alert>
        ) : null}

        {prices.map((item) =>
          canWrite ? (
            <PriceItemEditor
              key={item.id}
              productId={productId}
              item={item}
              workspace={workspace}
            />
          ) : (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-4 py-3"
            >
              <div>
                <p className="font-semibold">
                  {item.priceListName ?? "Bảng giá"}
                </p>
                <p className="text-xs text-muted">
                  Từ {item.minimumQuantity} đơn vị
                </p>
              </div>
              <strong>
                {money(
                  item.unitPrice,
                  item.currencyCode ?? workspace.priceLists[0]?.currencyCode ?? "VND",
                )}
              </strong>
            </div>
          ),
        )}
        {!prices.length ? (
          <p className="py-6 text-center text-sm text-muted">
            Chưa có giá theo bảng cho sản phẩm này.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function EquivalentDeleteForm({
  productId,
  equivalentId,
}: {
  productId: string;
  equivalentId: string;
}) {
  const [state, action] = useActionState(
    deleteProductEquivalentAction,
    initialState,
  );
  useRefreshAfterSuccess(state);
  return (
    <form action={action}>
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="equivalentId" value={equivalentId} />
      <ConfirmSubmitButton
        confirmation="Xóa liên kết sản phẩm này?"
        className="text-danger-strong hover:bg-danger/10"
      >
        <Trash2 aria-hidden="true" />
        Xóa
      </ConfirmSubmitButton>
      <Result state={state} />
    </form>
  );
}

function EquivalentManagement({
  productId,
  workspace,
  canWrite,
}: {
  productId: string;
  workspace: ProductCatalogWorkspace;
  canWrite: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState(
    addProductEquivalentAction,
    initialState,
  );
  useRefreshAfterSuccess(state);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  const relationshipLabels = {
    equivalent: "Tương đương",
    alternative: "Thay thế",
    competitor: "Cạnh tranh",
  } as const;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sản phẩm tương đương</CardTitle>
        <CardDescription>
          Liên kết hàng hóa nội bộ hoặc đối chiếu với sản phẩm của đối thủ.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {canWrite ? (
          <form
            ref={formRef}
            action={action}
            className="grid gap-3 rounded-xl bg-app p-4 md:grid-cols-3"
          >
            <input type="hidden" name="productId" value={productId} />
            <div className="space-y-1.5">
              <Label htmlFor="relationship-type">Quan hệ</Label>
              <select
                id="relationship-type"
                name="relationshipType"
                defaultValue="equivalent"
                className={selectClass}
              >
                <option value="equivalent">Tương đương</option>
                <option value="alternative">Thay thế</option>
                <option value="competitor">Cạnh tranh</option>
              </select>
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="equivalent-product">Hàng hóa nội bộ</Label>
              <select
                id="equivalent-product"
                name="equivalentProductId"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Không chọn</option>
                {workspace.productOptions.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.sku} · {product.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="competitor-brand">Hãng bên ngoài</Label>
              <Input
                id="competitor-brand"
                name="competitorBrand"
                maxLength={160}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="competitor-name">Tên sản phẩm bên ngoài</Label>
              <Input
                id="competitor-name"
                name="competitorProductName"
                maxLength={240}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="competitor-sku">SKU bên ngoài</Label>
              <Input
                id="competitor-sku"
                name="competitorSku"
                maxLength={120}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confidence">Độ tin cậy (%)</Label>
              <Input
                id="confidence"
                name="confidence"
                type="number"
                min={0}
                max={100}
                step="0.01"
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="equivalent-notes">Ghi chú so sánh</Label>
              <Input
                id="equivalent-notes"
                name="notes"
                maxLength={2_000}
              />
            </div>
            <div className="md:col-span-3">
              <SubmitButton pendingLabel="Đang liên kết…">
                <Link2 aria-hidden="true" />
                Thêm liên kết
              </SubmitButton>
            </div>
            <div className="md:col-span-3">
              <Result state={state} />
            </div>
          </form>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          {workspace.equivalents.map((equivalent) => {
            const title =
              equivalent.equivalentProductName ??
              equivalent.competitorProductName ??
              "Sản phẩm liên kết";
            const subtitle = equivalent.equivalentProductSku
              ? `${equivalent.equivalentProductSku} · Nội bộ`
              : [equivalent.competitorBrand, equivalent.competitorSku]
                  .filter(Boolean)
                  .join(" · ");
            return (
              <div
                key={equivalent.id}
                className="rounded-xl border border-border p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Badge>{relationshipLabels[equivalent.relationshipType]}</Badge>
                    <p className="mt-2 font-semibold">{title}</p>
                    {subtitle ? (
                      <p className="mt-1 text-xs text-muted">{subtitle}</p>
                    ) : null}
                  </div>
                  {equivalent.confidence ? (
                    <Badge tone="primary">{equivalent.confidence}%</Badge>
                  ) : null}
                </div>
                {equivalent.notes ? (
                  <p className="mt-3 text-sm leading-6 text-muted">
                    {equivalent.notes}
                  </p>
                ) : null}
                <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
                  {equivalent.equivalentProductId ? (
                    <Link
                      href={`/app/hang-hoa/${equivalent.equivalentProductId}`}
                      className={buttonVariants({ variant: "ghost", size: "sm" })}
                    >
                      Mở sản phẩm
                      <ArrowRight aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="text-xs text-muted">
                      {dateTime(equivalent.createdAt)}
                    </span>
                  )}
                  {canWrite ? (
                    <EquivalentDeleteForm
                      productId={productId}
                      equivalentId={equivalent.id}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
        {!workspace.equivalents.length ? (
          <p className="py-6 text-center text-sm text-muted">
            Chưa có sản phẩm tương đương hoặc cạnh tranh.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function HistoryPanels({
  workspace,
  canReadCosts,
}: {
  workspace: ProductCatalogWorkspace;
  canReadCosts: boolean;
}) {
  return (
    <div className={canReadCosts ? "grid gap-5 xl:grid-cols-2" : undefined}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="size-5" aria-hidden="true" />
            Lịch sử giá bán
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {workspace.priceHistory.map((history) => (
            <div
              key={history.id}
              className="grid gap-2 rounded-xl border border-border px-4 py-3 sm:grid-cols-[1fr_auto]"
            >
              <div>
                <p className="font-semibold">
                  {history.priceListName ?? "Giá bán cơ sở"}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {priceReason(history.reason)} · {dateTime(history.changedAt)}
                </p>
              </div>
              <div className="flex items-center gap-2 text-sm">
                {history.oldPrice !== null ? (
                  <>
                    <span className="text-muted line-through">
                      {money(history.oldPrice, history.currencyCode)}
                    </span>
                    <ArrowRight className="size-3.5 text-muted" aria-hidden="true" />
                  </>
                ) : null}
                <strong>{money(history.newPrice, history.currencyCode)}</strong>
              </div>
            </div>
          ))}
          {!workspace.priceHistory.length ? (
            <p className="py-6 text-center text-sm text-muted">
              Chưa có lịch sử giá bán.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {canReadCosts ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Coins className="size-5" aria-hidden="true" />
              Lịch sử giá vốn
            </CardTitle>
            <CardDescription>
              Chỉ thành viên có quyền xem giá vốn mới thấy dữ liệu này.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {workspace.costHistory.map((cost) => (
              <div
                key={cost.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-4 py-3"
              >
                <div>
                  <p className="font-semibold">
                    {money(cost.amount, cost.currencyCode)}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Từ {cost.effectiveFrom}
                    {cost.effectiveTo ? ` đến ${cost.effectiveTo}` : ""}
                  </p>
                </div>
                <Badge>{cost.source ?? "Không ghi nguồn"}</Badge>
              </div>
            ))}
            {!workspace.costHistory.length ? (
              <p className="py-6 text-center text-sm text-muted">
                Chưa có lịch sử giá vốn.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function ProductDocuments({
  productId,
  productLabel,
  workspace,
  canWriteFiles,
}: {
  productId: string;
  productLabel: string;
  workspace: ProductCatalogWorkspace;
  canWriteFiles: boolean;
}) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="size-5" aria-hidden="true" />
            Tài liệu sản phẩm
          </CardTitle>
          <CardDescription>
            Tài liệu được lưu trong kho riêng tư và tải xuống bằng liên kết ký
            ngắn hạn.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {workspace.attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="rounded-xl border border-border p-4"
            >
              <p className="truncate font-semibold" title={attachment.fileName}>
                {attachment.fileName}
              </p>
              <p className="mt-1 text-xs text-muted">
                {attachment.categoryName ?? "Chưa phân loại"} ·{" "}
                {fileSize(attachment.sizeBytes)} ·{" "}
                {dateTime(attachment.uploadedAt ?? attachment.createdAt)}
              </p>
              <div className="mt-3 flex flex-wrap items-start justify-between gap-3 border-t border-border pt-3">
                <a
                  href={`/api/files/${attachment.id}/download`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Download aria-hidden="true" />
                  Tải xuống
                </a>
                {canWriteFiles ? (
                  <div className="min-w-56 flex-1 sm:max-w-80">
                    <DeleteAttachmentForm
                      attachmentId={attachment.id}
                      fileName={attachment.fileName}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          ))}
          {!workspace.attachments.length ? (
            <p className="py-6 text-center text-sm text-muted md:col-span-2">
              Chưa có tài liệu sản phẩm.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {canWriteFiles ? (
        <FileUploadPanel
          categories={workspace.fileCategories}
          targets={[
            {
              value: `product:${productId}`,
              entityType: "product",
              entityId: productId,
              label: productLabel,
              groupLabel: "Hàng hóa",
            },
          ]}
          canManageCategories={false}
        />
      ) : null}
    </div>
  );
}

export function ProductCatalogPanels({
  productId,
  productLabel,
  prices,
  workspace,
  canWrite,
  canReadCosts,
  canReadFiles,
  canWriteFiles,
}: {
  productId: string;
  productLabel: string;
  prices: ProductPrice[];
  workspace: ProductCatalogWorkspace;
  canWrite: boolean;
  canReadCosts: boolean;
  canReadFiles: boolean;
  canWriteFiles: boolean;
}) {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-2">
        <PriceManagement
          productId={productId}
          prices={prices}
          workspace={workspace}
          canWrite={canWrite}
        />
        <EquivalentManagement
          productId={productId}
          workspace={workspace}
          canWrite={canWrite}
        />
      </div>
      <HistoryPanels workspace={workspace} canReadCosts={canReadCosts} />
      {canReadFiles ? (
        <ProductDocuments
          productId={productId}
          productLabel={productLabel}
          workspace={workspace}
          canWriteFiles={canWriteFiles}
        />
      ) : null}
    </div>
  );
}
