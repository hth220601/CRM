"use client";

import Link from "next/link";
import { Save } from "lucide-react";
import { useActionState } from "react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Alert } from "@/src/components/ui/alert";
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
import type { ActivityActionState } from "@/src/server/actions/activities";
import type {
  ActivityDetail,
  ActivityFormOptions,
} from "@/src/server/queries/activities";

type ActivityFormAction = (
  state: ActivityActionState,
  formData: FormData,
) => Promise<ActivityActionState>;

const initialState: ActivityActionState = { ok: false, error: "" };
const selectClass =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";
const textareaClass =
  "min-h-32 w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-3 text-sm text-foreground outline-none focus:border-primary/55 focus:ring-3 focus:ring-primary/12";

function dateTimeLocal(value: string | null | undefined, timeZone: string) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).formatToParts(new Date(value));
  const map = new Map(parts.map((part) => [part.type, part.value]));
  return `${map.get("year")}-${map.get("month")}-${map.get("day")}T${map.get("hour")}:${map.get("minute")}`;
}

function FieldError({
  state,
  name,
}: {
  state: ActivityActionState;
  name: string;
}) {
  if (state.ok) return null;
  const message = state.fieldErrors?.[name]?.[0];
  return message ? (
    <p className="text-xs font-medium text-danger">{message}</p>
  ) : null;
}

export function ActivityForm({
  action,
  options,
  activity,
  timeZone,
  preferredCustomerId,
  preferredTypeId,
  preferredContactId,
}: {
  action: ActivityFormAction;
  options: ActivityFormOptions;
  activity?: ActivityDetail;
  timeZone: string;
  preferredCustomerId?: string;
  preferredTypeId?: string;
  preferredContactId?: string;
}) {
  const [state, formAction] = useActionState(action, initialState);

  return (
    <form action={formAction} className="space-y-6">
      {preferredCustomerId && !activity ? (
        <input
          type="hidden"
          name="customerContextSource"
          value="customer_workspace"
        />
      ) : null}
      {!state.ok && state.error ? (
        <Alert tone="danger" title="Chưa thể lưu">
          {state.error}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Thông tin hoạt động</CardTitle>
          <CardDescription>
            Lịch hẹn, cuộc gọi và nhiệm vụ được lưu chung để đội ngũ theo dõi
            đúng hạn.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="title">Tiêu đề *</Label>
            <Input
              id="title"
              name="title"
              required
              maxLength={240}
              defaultValue={activity?.title ?? ""}
              invalid={!state.ok && Boolean(state.fieldErrors?.title)}
            />
            <FieldError state={state} name="title" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="activityTypeId">Loại hoạt động *</Label>
            <select
              id="activityTypeId"
              name="activityTypeId"
              required
              defaultValue={
                activity?.typeId ?? preferredTypeId ?? options.types[0]?.id ?? ""
              }
              className={selectClass}
            >
              <option value="" disabled>
                Chọn loại hoạt động
              </option>
              {options.types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
            <FieldError state={state} name="activityTypeId" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="priority">Ưu tiên</Label>
            <select
              id="priority"
              name="priority"
              defaultValue={activity?.priority ?? "normal"}
              className={selectClass}
            >
              <option value="low">Thấp</option>
              <option value="normal">Bình thường</option>
              <option value="high">Cao</option>
              <option value="urgent">Khẩn cấp</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="startsAt">Bắt đầu</Label>
            <Input
              id="startsAt"
              name="startsAt"
              type="datetime-local"
              defaultValue={dateTimeLocal(activity?.startsAt, timeZone)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dueAt">Hạn hoàn thành</Label>
            <Input
              id="dueAt"
              name="dueAt"
              type="datetime-local"
              defaultValue={dateTimeLocal(activity?.dueAt, timeZone)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="status">Trạng thái</Label>
            <select
              id="status"
              name="status"
              defaultValue={
                activity?.status === "in_progress" ? "in_progress" : "open"
              }
              className={selectClass}
            >
              <option value="open">Đang mở</option>
              <option value="in_progress">Đang thực hiện</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="teamId">Đội phụ trách</Label>
            <select
              id="teamId"
              name="teamId"
              defaultValue={activity?.teamId ?? ""}
              className={selectClass}
            >
              <option value="">Không gán đội</option>
              {options.teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Liên kết CRM</CardTitle>
          <CardDescription>
            Gắn hoạt động với khách hàng, liên hệ hoặc cơ hội để giữ trọn ngữ
            cảnh làm việc.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="customerId">Khách hàng</Label>
            <select
              id="customerId"
              name="customerId"
              disabled={Boolean(preferredCustomerId) && !activity}
              defaultValue={
                activity?.customerId ?? preferredCustomerId ?? ""
              }
              className={selectClass}
            >
              <option value="">Không liên kết</option>
              {options.customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
            {preferredCustomerId && !activity ? (
              <input
                type="hidden"
                name="customerId"
                value={preferredCustomerId}
              />
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="contactId">Liên hệ</Label>
            <select
              id="contactId"
              name="contactId"
              defaultValue={activity?.contactId ?? preferredContactId ?? ""}
              className={selectClass}
            >
              <option value="">Không liên kết</option>
              {options.contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="opportunityId">Cơ hội</Label>
            <select
              id="opportunityId"
              name="opportunityId"
              defaultValue={activity?.opportunityId ?? ""}
              className={selectClass}
            >
              <option value="">Không liên kết</option>
              {options.opportunities.map((opportunity) => (
                <option key={opportunity.id} value={opportunity.id}>
                  {opportunity.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="content">Nội dung</Label>
            <textarea
              id="content"
              name="content"
              maxLength={10_000}
              defaultValue={activity?.content ?? ""}
              className={textareaClass}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap justify-end gap-3">
        <Link
          href={
            activity ? `/app/hoat-dong/${activity.id}` : "/app/hoat-dong"
          }
          className={buttonVariants({ variant: "outline" })}
        >
          Hủy
        </Link>
        <SubmitButton pendingLabel="Đang lưu...">
          <Save className="size-4" />
          {activity ? "Lưu thay đổi" : "Tạo hoạt động"}
        </SubmitButton>
      </div>
    </form>
  );
}
