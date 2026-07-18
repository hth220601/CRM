"use client";

import { Send } from "lucide-react";
import { useActionState } from "react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Alert } from "@/src/components/ui/alert";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import {
  sendQuotationEmailAction,
  type QuotationActionState,
} from "@/src/server/actions/quotations";

const initialState: QuotationActionState = { ok: false, error: "" };

export function QuotationEmailForm({
  quotationId,
  versionId,
  recipient,
}: {
  quotationId: string;
  versionId: string;
  recipient: string;
}) {
  const [state, action] = useActionState(
    sendQuotationEmailAction,
    initialState,
  );
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="quotationId" value={quotationId} />
      <input type="hidden" name="quotationVersionId" value={versionId} />
      {state.ok ? (
        <Alert tone="success">{state.message}</Alert>
      ) : state.error ? (
        <Alert tone="danger">{state.error}</Alert>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="recipient">Email người nhận</Label>
        <Input
          id="recipient"
          name="recipient"
          type="email"
          required
          defaultValue={recipient}
        />
      </div>
      <SubmitButton pendingLabel="Đang gửi...">
        <Send />
        Gửi báo giá
      </SubmitButton>
    </form>
  );
}
