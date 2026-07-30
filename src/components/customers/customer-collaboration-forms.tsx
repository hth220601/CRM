"use client";

import { useActionState } from "react";
import { MessageSquarePlus, NotebookPen } from "lucide-react";
import { Button } from "@/src/components/ui/button";
import {
  createCustomerCommentAction,
  createCustomerNoteAction,
  type CustomerCollaborationState,
} from "@/src/server/actions/customers";

const initialState: CustomerCollaborationState = {
  ok: true,
  data: {},
};

function ResultMessage({ state }: { state: CustomerCollaborationState }) {
  if (!state.ok) {
    return <p className="text-xs text-danger-strong">{state.error}</p>;
  }
  return state.message ? (
    <p className="text-xs text-success-strong">{state.message}</p>
  ) : null;
}

export function CustomerCollaborationForms({
  customerId,
  mentionableMembers,
}: {
  customerId: string;
  mentionableMembers: Array<{ userId: string; displayName: string }>;
}) {
  const [noteState, noteAction, notePending] = useActionState(
    createCustomerNoteAction,
    initialState,
  );
  const [commentState, commentAction, commentPending] = useActionState(
    createCustomerCommentAction,
    initialState,
  );

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <form
        id="customer-note-form"
        action={noteAction}
        className="rounded-2xl border border-primary/15 bg-primary-soft/35 p-4"
      >
        <input type="hidden" name="customerId" value={customerId} />
        <div className="flex items-center gap-2">
          <NotebookPen className="size-4 text-primary" aria-hidden="true" />
          <h3 className="font-semibold">Thêm ghi chú</h3>
        </div>
        <label className="mt-3 grid gap-1.5 text-sm font-medium">
          Tiêu đề
          <input
            name="title"
            maxLength={160}
            placeholder="Tóm tắt ngắn"
            className="min-h-10 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
          />
        </label>
        <label className="mt-3 grid gap-1.5 text-sm font-medium">
          Nội dung
          <textarea
            name="content"
            required
            maxLength={10_000}
            rows={4}
            placeholder="Ghi lại thông tin cần nhớ…"
            className="resize-y rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
          />
        </label>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isPinned"
            className="size-4 rounded border-border accent-primary"
          />
          Ghim lên đầu danh sách
        </label>
        {mentionableMembers.length > 0 ? (
          <fieldset className="mt-3">
            <legend className="text-sm font-medium">
              Nhắc thành viên (tối đa 10)
            </legend>
            <div className="mt-1.5 max-h-32 space-y-1 overflow-y-auto rounded-xl border border-border bg-surface p-2.5">
              {mentionableMembers.map((member) => (
                <label
                  key={member.userId}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-ink/5"
                >
                  <input
                    type="checkbox"
                    name="mentionedUserIds"
                    value={member.userId}
                    className="size-4 rounded border-border accent-primary"
                  />
                  {member.displayName}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={notePending}>
            {notePending ? "Đang lưu…" : "Lưu ghi chú"}
          </Button>
          <ResultMessage state={noteState} />
        </div>
      </form>

      <form
        action={commentAction}
        className="rounded-2xl border border-sky/20 bg-sky/5 p-4"
      >
        <input type="hidden" name="customerId" value={customerId} />
        <div className="flex items-center gap-2">
          <MessageSquarePlus
            className="size-4 text-sky-strong"
            aria-hidden="true"
          />
          <h3 className="font-semibold">Trao đổi nội bộ</h3>
        </div>
        <label className="mt-3 grid gap-1.5 text-sm font-medium">
          Nội dung
          <textarea
            name="content"
            required
            maxLength={5_000}
            rows={6}
            placeholder="Chia sẻ cập nhật với đồng đội…"
            className="resize-y rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-sky/20"
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" variant="outline" disabled={commentPending}>
            {commentPending ? "Đang đăng…" : "Đăng trao đổi"}
          </Button>
          <ResultMessage state={commentState} />
        </div>
      </form>
    </div>
  );
}
