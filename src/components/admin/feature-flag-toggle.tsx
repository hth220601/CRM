"use client";

import { Power } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import {
  setFeatureFlagAction,
  type AdminActionState,
} from "@/src/server/actions/admin";

const initialState: AdminActionState = { ok: true, data: {} };

export function FeatureFlagToggle({
  flagKey,
  enabled,
}: {
  flagKey: string;
  enabled: boolean;
}) {
  const [state, action] = useActionState(
    setFeatureFlagAction,
    initialState,
  );
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="key" value={flagKey} />
      <input
        type="hidden"
        name="enabled"
        value={enabled ? "false" : "true"}
      />
      <AuthMessage state={state} />
      <SubmitButton
        variant={enabled ? "outline" : "secondary"}
        size="sm"
        pendingLabel="Đang cập nhật..."
      >
        <Power className="size-4" />
        {enabled ? "Tắt" : "Bật"}
      </SubmitButton>
    </form>
  );
}
