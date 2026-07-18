"use client";

import { useMemo, useState } from "react";
import { Truck } from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import { parseDecimal, decimalString } from "@/src/lib/commercial/money";
import { createDeliveryAction } from "@/src/server/actions/orders";

interface Item {
  id: string;
  name: string;
  quantity: string;
  deliveredQuantity: string;
}

export function DeliveryForm({
  orderId,
  items,
}: {
  orderId: string;
  items: Item[];
}) {
  const remaining = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        remaining: decimalString(
          parseDecimal(item.quantity) - parseDecimal(item.deliveredQuantity),
        ),
      })),
    [items],
  );
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const lines = remaining
    .filter((item) => parseDecimal(quantities[item.id] || "0") > 0n)
    .map((item) => ({
      orderItemId: item.id,
      quantity: quantities[item.id],
    }));
  return (
    <form action={createDeliveryAction} className="grid gap-4">
      <input type="hidden" name="orderId" value={orderId} />
      <input
        type="hidden"
        name="deliveryLinesJson"
        value={JSON.stringify(lines)}
      />
      <div className="grid gap-3">
        {remaining.map((item) => (
          <label
            key={item.id}
            className="grid grid-cols-[1fr_110px] items-center gap-3 rounded-xl border border-border p-3 text-sm"
          >
            <span>
              <strong>{item.name}</strong>
              <span className="block text-xs text-muted">
                Còn {item.remaining}
              </span>
            </span>
            <Input
              aria-label={`Số lượng giao ${item.name}`}
              inputMode="decimal"
              value={quantities[item.id] ?? ""}
              placeholder="0"
              onChange={(event) =>
                setQuantities((current) => ({
                  ...current,
                  [item.id]: event.target.value,
                }))
              }
            />
          </label>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="carrier">Đơn vị vận chuyển</Label>
          <Input id="carrier" name="carrier" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="trackingNumber">Mã vận đơn</Label>
          <Input id="trackingNumber" name="trackingNumber" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="recipientName">Người nhận</Label>
          <Input id="recipientName" name="recipientName" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="plannedDate">Ngày giao</Label>
          <Input
            id="plannedDate"
            name="plannedDate"
            type="date"
            defaultValue={new Date().toISOString().slice(0, 10)}
          />
        </div>
      </div>
      <SubmitButton disabled={!lines.length} pendingLabel="Đang ghi nhận...">
        <Truck />
        Xác nhận giao hàng
      </SubmitButton>
    </form>
  );
}
