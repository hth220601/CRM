"use client";

import { useMemo, useState } from "react";
import { HandCoins } from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import { postPaymentAction } from "@/src/server/actions/payments";

interface Receivable {
  id: string;
  customerId: string;
  customerName: string;
  orderNumber: string;
  outstandingAmount: string;
  currencyCode: string;
  dueDate: string;
}

export function PaymentForm({
  customers,
  receivables,
  defaultCurrency,
}: {
  customers: Array<{ id: string; name: string }>;
  receivables: Receivable[];
  defaultCurrency: string;
}) {
  const [customerId, setCustomerId] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [amount, setAmount] = useState("");
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const available = useMemo(
    () =>
      receivables.filter(
        (item) =>
          item.customerId === customerId && item.currencyCode === currency,
      ),
    [receivables, customerId, currency],
  );
  const allocationPayload = available
    .filter((item) => Number(allocations[item.id]) > 0)
    .map((item) => ({
      receivableId: item.id,
      amount: allocations[item.id],
    }));
  return (
    <form action={postPaymentAction} className="grid gap-4">
      <input
        type="hidden"
        name="allocationsJson"
        value={JSON.stringify(allocationPayload)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="customerId">Khách hàng *</Label>
          <select
            id="customerId"
            name="customerId"
            required
            value={customerId}
            onChange={(event) => setCustomerId(event.target.value)}
            className="min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"
          >
            <option value="">Chọn khách hàng</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="receivedAt">Thời điểm nhận</Label>
          <Input
            id="receivedAt"
            name="receivedAt"
            type="datetime-local"
            required
            defaultValue={new Date().toISOString().slice(0, 16)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="amount">Số tiền *</Label>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="currencyCode">Tiền tệ</Label>
          <Input
            id="currencyCode"
            name="currencyCode"
            required
            maxLength={3}
            value={currency}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="paymentMethod">Phương thức</Label>
          <Input id="paymentMethod" name="paymentMethod" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="referenceNumber">Mã tham chiếu</Label>
          <Input id="referenceNumber" name="referenceNumber" />
        </div>
      </div>
      {customerId ? (
        <div className="space-y-2">
          <Label>Phân bổ công nợ</Label>
          {available.map((item) => (
            <label
              key={item.id}
              className="grid grid-cols-[1fr_130px] items-center gap-3 rounded-xl border border-border p-3 text-sm"
            >
              <span>
                <strong>{item.orderNumber}</strong> · {item.dueDate}
                <span className="block text-xs text-muted">
                  Còn {item.outstandingAmount} {item.currencyCode}
                </span>
              </span>
              <Input
                aria-label={`Phân bổ ${item.orderNumber}`}
                inputMode="decimal"
                value={allocations[item.id] ?? ""}
                placeholder="0"
                onChange={(event) =>
                  setAllocations((current) => ({
                    ...current,
                    [item.id]: event.target.value,
                  }))
                }
              />
            </label>
          ))}
          {!available.length ? (
            <p className="py-4 text-center text-sm text-muted">
              Không có khoản phải thu phù hợp.
            </p>
          ) : null}
        </div>
      ) : null}
      <SubmitButton disabled={!customerId || !amount} pendingLabel="Đang ghi nhận...">
        <HandCoins />
        Ghi nhận thanh toán
      </SubmitButton>
    </form>
  );
}
