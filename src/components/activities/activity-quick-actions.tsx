import { CalendarClock, Check, X } from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { ConfirmSubmitButton } from "@/src/components/workbench/confirm-submit-button";
import {
  cancelActivityAction,
  completeActivityAction,
  rescheduleActivityAction,
} from "@/src/server/actions/activities";

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function ActivityQuickActions({
  activityId,
  status,
  dueAt,
  returnTo,
}: {
  activityId: string;
  status: string;
  dueAt: string | null;
  returnTo: string;
}) {
  const mutable = status === "open" || status === "in_progress";
  if (!mutable) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={completeActivityAction}>
        <input type="hidden" name="activityId" value={activityId} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <SubmitButton variant="secondary" size="sm" pendingLabel="Đang lưu...">
          <Check className="size-3.5" />
          Hoàn thành
        </SubmitButton>
      </form>
      <details className="relative">
        <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs font-semibold hover:bg-primary-soft/40">
          <CalendarClock className="size-3.5" />
          Dời lịch
        </summary>
        <form
          action={rescheduleActivityAction}
          className="absolute right-0 z-30 mt-2 grid w-72 gap-3 rounded-xl border border-border bg-surface p-3 shadow-xl"
        >
          <input type="hidden" name="activityId" value={activityId} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <label className="grid gap-1 text-xs font-semibold text-muted">
            Hạn hoàn thành mới
            <input
              type="datetime-local"
              name="dueAt"
              required
              defaultValue={localDateTime(dueAt)}
              className="min-h-10 rounded-lg border border-border bg-surface px-3 text-sm text-foreground"
            />
          </label>
          <SubmitButton size="sm" pendingLabel="Đang dời...">
            Xác nhận
          </SubmitButton>
        </form>
      </details>
      <form action={cancelActivityAction}>
        <input type="hidden" name="activityId" value={activityId} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <ConfirmSubmitButton
          confirmation="Hủy hoạt động này? Bạn vẫn có thể xem lại trong lịch sử."
          className="text-danger-strong hover:bg-danger/10"
        >
          <X className="size-3.5" />
          Hủy
        </ConfirmSubmitButton>
      </form>
    </div>
  );
}
