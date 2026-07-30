"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, LoaderCircle, ShieldCheck, UploadCloud } from "lucide-react";
import { Button } from "@/src/components/ui/button";
import { MAX_UPLOAD_BYTES } from "@/src/lib/constants";
import { createBrowserSupabaseClient } from "@/src/lib/supabase/client";
import {
  cancelPreparedAttachmentAction,
  createFileCategoryAction,
  finalizeAttachmentUploadAction,
  prepareAttachmentUploadAction,
  type FileActionState,
} from "@/src/server/actions/files";
import type {
  FileCategoryOption,
  FileUploadTarget,
} from "@/src/server/queries/files";

const initialCategoryState: FileActionState = {
  ok: true,
  data: {},
};

export function FileUploadPanel({
  categories,
  targets,
  canManageCategories,
  preferredTarget,
}: {
  categories: FileCategoryOption[];
  targets: FileUploadTarget[];
  canManageCategories: boolean;
  preferredTarget?: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{
    tone: "error" | "success" | "neutral";
    message: string;
  } | null>(null);
  const [categoryState, categoryAction, categoryPending] = useActionState(
    createFileCategoryAction,
    initialCategoryState,
  );
  const groups = useMemo(
    () =>
      [...new Set(targets.map((target) => target.groupLabel))].map(
        (groupLabel) => ({
          groupLabel,
          targets: targets.filter(
            (target) => target.groupLabel === groupLabel,
          ),
        }),
      ),
    [targets],
  );

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setStatus({ tone: "error", message: "Vui lòng chọn một tệp." });
      return;
    }

    setBusy(true);
    setStatus({
      tone: "neutral",
      message: "Đang cấp phiên tải lên riêng tư…",
    });
    let preparedId: string | null = null;
    try {
      const preparation = new FormData();
      preparation.set("fileName", file.name);
      preparation.set("mimeType", file.type);
      preparation.set("sizeBytes", String(file.size));
      preparation.set("target", String(formData.get("target") ?? ""));
      preparation.set("categoryId", String(formData.get("categoryId") ?? ""));
      const prepared = await prepareAttachmentUploadAction(preparation);
      if (!prepared.ok) {
        setStatus({ tone: "error", message: prepared.error });
        return;
      }
      preparedId = prepared.data.attachmentId;

      const supabase = createBrowserSupabaseClient();
      if (!supabase) {
        await cancelPreparedAttachmentAction(preparedId);
        setStatus({
          tone: "error",
          message: "Supabase chưa được cấu hình trên trình duyệt.",
        });
        return;
      }
      setStatus({
        tone: "neutral",
        message: "Đang tải tệp trực tiếp vào kho riêng tư…",
      });
      const { error: uploadError } = await supabase.storage
        .from(prepared.data.bucket)
        .uploadToSignedUrl(
          prepared.data.path,
          prepared.data.token,
          file,
          {
            contentType: file.type,
            upsert: false,
          },
        );
      if (uploadError) {
        await cancelPreparedAttachmentAction(preparedId);
        setStatus({
          tone: "error",
          message: `Tải tệp thất bại: ${uploadError.message}`,
        });
        return;
      }

      setStatus({
        tone: "neutral",
        message: "Đang kiểm tra chữ ký tệp và checksum…",
      });
      const finalized = await finalizeAttachmentUploadAction(preparedId);
      if (!finalized.ok) {
        setStatus({ tone: "error", message: finalized.error });
        return;
      }
      setStatus({
        tone: "success",
        message: finalized.message ?? "Đã tải tệp thành công.",
      });
      formRef.current?.reset();
      router.refresh();
    } catch {
      if (preparedId) await cancelPreparedAttachmentAction(preparedId);
      setStatus({
        tone: "error",
        message: "Đã xảy ra lỗi khi tải tệp. Vui lòng thử lại.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
      <section className="rounded-2xl border border-border/75 bg-surface p-5 shadow-card sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
            <UploadCloud className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Tải tệp riêng tư</h2>
            <p className="mt-1 text-sm leading-6 text-muted">
              Tệp đi thẳng vào Supabase Storage, sau đó máy chủ kiểm tra định
              dạng, checksum và quyền trên bản ghi liên kết.
            </p>
          </div>
        </div>

        <form
          ref={formRef}
          className="mt-5 grid gap-4 md:grid-cols-2"
          onSubmit={handleUpload}
        >
          <label className="grid gap-1.5 text-sm font-medium md:col-span-2">
            Chọn tệp
            <input
              required
              disabled={busy || targets.length === 0}
              name="file"
              type="file"
              accept=".pdf,.docx,.xlsx,.csv,.txt,.jpg,.jpeg,.png,.webp"
              className="min-h-11 rounded-xl border border-border bg-app px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:font-semibold file:text-primary-strong focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            />
            <span className="text-xs font-normal text-muted">
              PDF, Word, Excel, CSV, TXT hoặc ảnh · tối đa{" "}
              {Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB
            </span>
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Gắn vào bản ghi
            <select
              required
              disabled={busy || targets.length === 0}
              name="target"
              defaultValue={
                preferredTarget &&
                targets.some((target) => target.value === preferredTarget)
                  ? preferredTarget
                  : ""
              }
              className="min-h-11 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            >
              <option value="" disabled>
                Chọn bản ghi…
              </option>
              {groups.map((group) => (
                <optgroup key={group.groupLabel} label={group.groupLabel}>
                  {group.targets.map((target) => (
                    <option key={target.value} value={target.value}>
                      {target.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Phân loại
            <select
              disabled={busy}
              name="categoryId"
              defaultValue=""
              className="min-h-11 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            >
              <option value="">Chưa phân loại</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>

          {targets.length === 0 ? (
            <p className="rounded-xl bg-warning/10 px-3 py-2 text-sm text-warning-strong md:col-span-2">
              Chưa có bản ghi nào bạn được phép chỉnh sửa để gắn tệp.
            </p>
          ) : null}
          {status ? (
            <p
              role="status"
              className={
                status.tone === "error"
                  ? "rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger-strong md:col-span-2"
                  : status.tone === "success"
                    ? "rounded-xl bg-mint/15 px-3 py-2 text-sm text-success-strong md:col-span-2"
                    : "rounded-xl bg-primary-soft px-3 py-2 text-sm text-primary-strong md:col-span-2"
              }
            >
              {status.message}
            </p>
          ) : null}

          <div className="md:col-span-2">
            <Button
              type="submit"
              disabled={busy || targets.length === 0}
            >
              {busy ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <FilePlus2 aria-hidden="true" />
              )}
              {busy ? "Đang xử lý…" : "Tải tệp"}
            </Button>
          </div>
        </form>
      </section>

      <aside className="rounded-2xl border border-border/75 bg-surface p-5 shadow-card">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-success-strong" aria-hidden="true" />
          <h2 className="font-semibold">Kiểm soát bảo mật</h2>
        </div>
        <ul className="mt-3 space-y-2 text-sm leading-6 text-muted">
          <li>• Đường dẫn chứa workspace và ngữ cảnh bản ghi.</li>
          <li>• Bucket riêng tư; tải xuống bằng URL ký ngắn hạn.</li>
          <li>• Chặn tệp thực thi và kiểm tra magic bytes.</li>
          <li>• Upload/xóa đều ghi audit theo người thao tác.</li>
        </ul>

        {canManageCategories ? (
          <form action={categoryAction} className="mt-5 border-t border-border pt-4">
            <label className="grid gap-1.5 text-sm font-medium">
              Thêm phân loại
              <input
                name="name"
                required
                minLength={2}
                maxLength={80}
                placeholder="Ví dụ: Hợp đồng"
                className="min-h-10 rounded-xl border border-border bg-app px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
              />
            </label>
            {!categoryState.ok ? (
              <p className="mt-2 text-xs text-danger-strong">
                {categoryState.error}
              </p>
            ) : categoryState.message ? (
              <p className="mt-2 text-xs text-success-strong">
                {categoryState.message}
              </p>
            ) : null}
            <Button
              className="mt-3"
              size="sm"
              variant="outline"
              type="submit"
              disabled={categoryPending}
            >
              {categoryPending ? "Đang lưu…" : "Thêm phân loại"}
            </Button>
          </form>
        ) : null}
      </aside>
    </div>
  );
}
