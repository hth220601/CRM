"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/src/components/ui/button";
import {
  deleteAttachmentAction,
  type FileActionState,
} from "@/src/server/actions/files";

const initialState: FileActionState = { ok: true, data: {} };

export function DeleteAttachmentForm({
  attachmentId,
  fileName,
}: {
  attachmentId: string;
  fileName: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(
    deleteAttachmentAction,
    initialState,
  );
  useEffect(() => {
    if (state.ok && state.message) router.refresh();
  }, [router, state]);

  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="attachmentId" value={attachmentId} />
      <label className="sr-only" htmlFor={`delete-reason-${attachmentId}`}>
        Lý do xóa {fileName}
      </label>
      <input
        id={`delete-reason-${attachmentId}`}
        name="reason"
        required
        minLength={10}
        maxLength={500}
        placeholder="Lý do xóa (ít nhất 10 ký tự)"
        className="min-h-9 w-full rounded-lg border border-border bg-app px-2.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-danger/15"
      />
      {!state.ok ? (
        <p className="text-xs leading-5 text-danger-strong">{state.error}</p>
      ) : state.message ? (
        <p className="text-xs leading-5 text-success-strong">{state.message}</p>
      ) : null}
      <Button
        type="submit"
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={(event) => {
          const form = event.currentTarget.form;
          if (!form?.reportValidity()) {
            event.preventDefault();
            return;
          }
          if (!window.confirm(`Xóa tệp “${fileName}”?`)) {
            event.preventDefault();
          }
        }}
        className="justify-self-start text-danger-strong hover:bg-danger/10 hover:text-danger-strong"
      >
        <Trash2 aria-hidden="true" />
        {pending ? "Đang xóa…" : "Xóa tệp"}
      </Button>
    </form>
  );
}
