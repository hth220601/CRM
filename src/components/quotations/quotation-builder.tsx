"use client";

import Link from "next/link";
import { Plus, Save, Trash2 } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Alert } from "@/src/components/ui/alert";
import { buttonVariants, Button } from "@/src/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import { calculateQuotationTotals } from "@/src/lib/commercial/money";
import type { QuotationActionState } from "@/src/server/actions/quotations";
import type {
  QuotationDetail,
  QuotationFormOptions,
} from "@/src/server/queries/quotations";

type BuilderAction = (
  state: QuotationActionState,
  formData: FormData,
) => Promise<QuotationActionState>;

type Line = {
  key: string;
  productId: string;
  quantity: string;
  unitPrice: string;
  discountType: "percentage" | "amount" | null;
  discountValue: string;
  vatRate: string;
};

const initialState: QuotationActionState = { ok: false, error: "" };
const control =
  "min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground";

function key() {
  return crypto.randomUUID();
}

function money(value: string, currency: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);
}

export function QuotationBuilder({
  action,
  options,
  quote,
  defaultCurrency,
  preferredCustomerId,
  preferredContactId,
}: {
  action: BuilderAction;
  options: QuotationFormOptions;
  quote?: QuotationDetail;
  defaultCurrency: string;
  preferredCustomerId?: string;
  preferredContactId?: string;
}) {
  const version = quote?.currentVersion;
  const [state, formAction] = useActionState(action, initialState);
  const [currency, setCurrency] = useState(
    version?.currencyCode ?? defaultCurrency,
  );
  const [shipping, setShipping] = useState(version?.shippingAmount ?? "0");
  const [lines, setLines] = useState<Line[]>(
    version?.items.map((item) => ({
      key: key(),
      productId: item.productId ?? "",
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountType: item.discountType,
      discountValue: item.discountValue,
      vatRate: item.vatRate,
    })) ?? [],
  );
  const totals = useMemo(() => {
    try {
      return calculateQuotationTotals(lines, shipping || "0");
    } catch {
      return null;
    }
  }, [lines, shipping]);

  const addLine = () => {
    const product = options.products[0];
    if (!product) return;
    setLines((current) => [
      ...current,
      {
        key: key(),
        productId: product.id,
        quantity: "1",
        unitPrice: product.salePrice ?? "0",
        discountType: null,
        discountValue: "0",
        vatRate: product.vatRate ?? "0",
      },
    ]);
  };
  const patch = (lineKey: string, values: Partial<Line>) =>
    setLines((current) =>
      current.map((line) => (line.key === lineKey ? { ...line, ...values } : line)),
    );

  return (
    <form action={formAction} className="space-y-6">
      {preferredCustomerId && !quote ? (
        <input
          type="hidden"
          name="customerContextSource"
          value="customer_workspace"
        />
      ) : null}
      <input
        type="hidden"
        name="itemsJson"
        value={JSON.stringify(
          lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discountType: line.discountType,
            discountValue: line.discountValue,
            vatRate: line.vatRate,
          })),
        )}
      />
      {!state.ok && state.error ? (
        <Alert tone="danger">{state.error}</Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Khách hàng & điều khoản</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="customerId">Khách hàng *</Label>
            <select
              id="customerId"
              name="customerId"
              required
              disabled={Boolean(quote) || Boolean(preferredCustomerId)}
              defaultValue={quote?.customerId ?? preferredCustomerId ?? ""}
              className={control}
            >
              <option value="" disabled>
                Chọn khách hàng
              </option>
              {options.customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
            {quote || preferredCustomerId ? (
              <input
                type="hidden"
                name="customerId"
                value={quote?.customerId ?? preferredCustomerId ?? ""}
              />
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="contactId">Liên hệ</Label>
            <select
              id="contactId"
              name="contactId"
              defaultValue={quote?.contactId ?? preferredContactId ?? ""}
              className={control}
            >
              <option value="">Không chọn</option>
              {options.contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="opportunityId">Cơ hội</Label>
            <select
              id="opportunityId"
              name="opportunityId"
              defaultValue={quote?.opportunityId ?? ""}
              className={control}
            >
              <option value="">Không chọn</option>
              {options.opportunities.map((opportunity) => (
                <option key={opportunity.id} value={opportunity.id}>
                  {opportunity.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="validUntil">Hiệu lực đến</Label>
            <Input
              id="validUntil"
              name="validUntil"
              type="date"
              defaultValue={version?.validUntil ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="currencyCode">Tiền tệ</Label>
            <Input
              id="currencyCode"
              name="currencyCode"
              maxLength={3}
              value={currency}
              onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="shippingAmount">Phí vận chuyển</Label>
            <Input
              id="shippingAmount"
              name="shippingAmount"
              inputMode="decimal"
              value={shipping}
              onChange={(event) => setShipping(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="paymentTerms">Điều khoản thanh toán</Label>
            <Input
              id="paymentTerms"
              name="paymentTerms"
              defaultValue={version?.paymentTerms ?? ""}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="deliveryTerms">Điều khoản giao hàng</Label>
            <Input
              id="deliveryTerms"
              name="deliveryTerms"
              defaultValue={version?.deliveryTerms ?? ""}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="notes">Ghi chú</Label>
            <textarea
              id="notes"
              name="notes"
              defaultValue={version?.notes ?? ""}
              className={`${control} min-h-24 py-3`}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Dòng hàng</CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={addLine}>
            <Plus />
            Thêm dòng
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.map((line, index) => {
            const total = totals?.lineTotals[index];
            return (
              <div
                key={line.key}
                className="grid gap-3 rounded-xl border border-border p-3 lg:grid-cols-[2fr_0.65fr_1fr_0.8fr_0.8fr_1fr_auto]"
              >
                <select
                  aria-label={`Hàng hóa dòng ${index + 1}`}
                  value={line.productId}
                  onChange={(event) => {
                    const product = options.products.find(
                      (item) => item.id === event.target.value,
                    );
                    patch(line.key, {
                      productId: event.target.value,
                      unitPrice: product?.salePrice ?? "0",
                      vatRate: product?.vatRate ?? "0",
                    });
                  }}
                  className={control}
                >
                  {options.products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.sku} · {product.name}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label={`Số lượng dòng ${index + 1}`}
                  inputMode="decimal"
                  value={line.quantity}
                  onChange={(event) => patch(line.key, { quantity: event.target.value })}
                />
                <Input
                  aria-label={`Đơn giá dòng ${index + 1}`}
                  inputMode="decimal"
                  value={line.unitPrice}
                  onChange={(event) => patch(line.key, { unitPrice: event.target.value })}
                />
                <select
                  aria-label={`Loại chiết khấu dòng ${index + 1}`}
                  value={line.discountType ?? ""}
                  onChange={(event) =>
                    patch(line.key, {
                      discountType:
                        event.target.value === "percentage" ||
                        event.target.value === "amount"
                          ? event.target.value
                          : null,
                    })
                  }
                  className={control}
                >
                  <option value="">Không CK</option>
                  <option value="percentage">%</option>
                  <option value="amount">Số tiền</option>
                </select>
                <Input
                  aria-label={`Chiết khấu dòng ${index + 1}`}
                  inputMode="decimal"
                  value={line.discountValue}
                  onChange={(event) =>
                    patch(line.key, { discountValue: event.target.value })
                  }
                />
                <div>
                  <Input
                    aria-label={`VAT dòng ${index + 1}`}
                    inputMode="decimal"
                    value={line.vatRate}
                    onChange={(event) => patch(line.key, { vatRate: event.target.value })}
                  />
                  <p className="mt-1 text-right text-xs font-semibold">
                    {total ? money(total.grossAmount, currency) : "Không hợp lệ"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Xóa dòng ${index + 1}`}
                  onClick={() =>
                    setLines((current) =>
                      current.filter((item) => item.key !== line.key),
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            );
          })}
          {!lines.length ? (
            <div className="py-10 text-center text-sm text-muted">
              Thêm ít nhất một dòng hàng để tạo báo giá.
            </div>
          ) : null}
          {totals ? (
            <dl className="ml-auto grid max-w-sm gap-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt>Tạm tính</dt>
                <dd>{money(totals.subtotal, currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Chiết khấu</dt>
                <dd>-{money(totals.discountTotal, currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Thuế</dt>
                <dd>{money(totals.taxTotal, currency)}</dd>
              </div>
              <div className="flex justify-between text-lg font-semibold text-primary">
                <dt>Tổng cộng</dt>
                <dd>{money(totals.grandTotal, currency)}</dd>
              </div>
            </dl>
          ) : null}
        </CardContent>
      </Card>
      <div className="flex justify-end gap-3">
        <Link
          href={quote ? `/app/bao-gia/${quote.id}` : "/app/bao-gia"}
          className={buttonVariants({ variant: "outline" })}
        >
          Hủy
        </Link>
        <SubmitButton
          disabled={!lines.length || !totals}
          pendingLabel="Đang lưu..."
        >
          <Save />
          {quote ? "Tạo phiên bản mới" : "Tạo báo giá"}
        </SubmitButton>
      </div>
    </form>
  );
}
