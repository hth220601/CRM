import Link from "next/link";
import { Archive, Mail, Pencil, Phone, UserRound } from "lucide-react";
import { StatusBadge } from "@/src/components/entity/status-badge";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import {
  softDeleteContactAction,
  updateContactTagsAction,
} from "@/src/server/actions/contacts";
import type {
  ContactDuplicateSuggestion,
  ContactListRow,
  ContactTag,
} from "@/src/server/queries/contacts";

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" }).format(date);
}

export function ContactDetail({
  contact,
  suggestions,
  tagOptions,
  canWrite,
  canDelete,
}: {
  contact: ContactListRow;
  suggestions: ContactDuplicateSuggestion[];
  tagOptions: ContactTag[];
  canWrite: boolean;
  canDelete: boolean;
}) {
  return (
    <div className="space-y-6">
      <header className="rounded-2xl border bg-surface p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <UserRound className="size-6" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight">
                  {contact.fullName}
                </h1>
                <StatusBadge status={contact.status} />
                {contact.isPrimary ? (
                  <Badge tone="primary">Liên hệ chính</Badge>
                ) : null}
              </div>
              <Link
                href={`/app/khach-hang/${contact.customerId}`}
                className="mt-2 inline-block text-sm font-medium text-primary hover:underline"
              >
                {contact.customerName}
              </Link>
              <p className="mt-1 text-sm text-muted">
                {[contact.jobTitle, contact.departmentName]
                  .filter(Boolean)
                  .join(" · ") || "Chưa có chức danh"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/app/lien-he"
              className={buttonVariants({ variant: "outline" })}
            >
              Danh sách
            </Link>
            {canWrite ? (
              <Link
                href={`/app/lien-he/${contact.id}/edit`}
                className={buttonVariants()}
              >
                <Pencil className="size-4" />
                Chỉnh sửa
              </Link>
            ) : null}
            {canDelete ? (
              <form action={softDeleteContactAction.bind(null, contact.id)}>
                <button className={buttonVariants({ variant: "danger" })}>
                  <Archive className="size-4" />
                  Xóa
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <Card>
          <CardHeader>
            <CardTitle>Thông tin liên hệ</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase text-muted">
                Điện thoại
              </p>
              <p className="mt-2 flex items-center gap-2 text-sm font-medium">
                <Phone className="size-4 text-muted" />
                {contact.phone || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-muted">
                Điện thoại phụ
              </p>
              <p className="mt-2 text-sm font-medium">
                {contact.secondaryPhone || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-muted">Email</p>
              <p className="mt-2 flex items-center gap-2 text-sm font-medium">
                <Mail className="size-4 text-muted" />
                {contact.email || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-muted">Zalo</p>
              <p className="mt-2 text-sm font-medium">{contact.zalo || "—"}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-muted">
                Ngày sinh
              </p>
              <p className="mt-2 text-sm font-medium">
                {formatDate(contact.birthDate)}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-muted">
                Đồng ý liên lạc
              </p>
              <p className="mt-2 text-sm font-medium">
                {contact.consentStatus || "unknown"}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold uppercase text-muted">
                Vai trò
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {contact.isDecisionMaker ? (
                  <Badge tone="warning">Người ra quyết định</Badge>
                ) : null}
                {contact.isInfluencer ? (
                  <Badge tone="sky">Người ảnh hưởng</Badge>
                ) : null}
                {!contact.isDecisionMaker && !contact.isInfluencer ? (
                  <span className="text-sm text-muted">Chưa phân loại</span>
                ) : null}
              </div>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold uppercase text-muted">
                Ghi chú
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6">
                {contact.notesPlain || "Chưa có ghi chú."}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Kiểm tra trùng</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {suggestions.length > 0 ? (
              suggestions.map((suggestion) => (
                <Link
                  key={suggestion.id}
                  href={`/app/lien-he/${suggestion.id}`}
                  className="block rounded-xl border p-3 transition hover:border-primary/30 hover:bg-primary/[0.025]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{suggestion.fullName}</p>
                    <Badge
                      tone={suggestion.score >= 80 ? "danger" : "warning"}
                    >
                      {suggestion.score}/100
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {suggestion.customerName}
                  </p>
                  <p className="mt-2 text-xs text-muted">
                    Khớp:{" "}
                    {suggestion.matchedFields.join(", ") || "tên gần giống"}
                  </p>
                </Link>
              ))
            ) : (
              <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted">
                Không tìm thấy liên hệ có khả năng trùng.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Thẻ liên hệ</CardTitle>
        </CardHeader>
        <CardContent>
          {canWrite && tagOptions.length > 0 ? (
            <form
              action={updateContactTagsAction.bind(null, contact.id)}
              className="space-y-4"
            >
              <fieldset>
                <legend className="sr-only">Chọn thẻ cho liên hệ</legend>
                <div className="flex flex-wrap gap-2">
                  {tagOptions.map((tag) => (
                    <label
                      key={tag.id}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm transition hover:border-primary/30 has-checked:border-primary/40 has-checked:bg-primary/5"
                    >
                      <input
                        type="checkbox"
                        name="tagIds"
                        value={tag.id}
                        defaultChecked={contact.tags.some(
                          (selected) => selected.id === tag.id,
                        )}
                        className="size-4 accent-primary"
                      />
                      <span>{tag.name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <button type="submit" className={buttonVariants()}>
                Lưu thẻ
              </button>
            </form>
          ) : contact.tags.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {contact.tags.map((tag) => (
                <Badge key={tag.id}>{tag.name}</Badge>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">
              Chưa có thẻ được cấu hình cho liên hệ này.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
