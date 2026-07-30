import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  FileImage,
  FileSpreadsheet,
  FileText,
  Files,
  FolderOpen,
  Link2,
  Search,
} from "lucide-react";
import { DeleteAttachmentForm } from "@/src/components/files/delete-attachment-form";
import { FileUploadPanel } from "@/src/components/files/file-upload-panel";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import { Card } from "@/src/components/ui/card";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { cn } from "@/src/lib/utils";
import {
  FILE_ENTITY_LABELS,
  getFilesPageData,
} from "@/src/server/queries/files";

type SearchParams = Record<string, string | string[] | undefined>;

function first(params: SearchParams, key: string) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function fileIcon(mimeType: string) {
  if (mimeType.startsWith("image/")) return FileImage;
  if (
    mimeType.includes("spreadsheet") ||
    mimeType === "text/csv"
  ) {
    return FileSpreadsheet;
  }
  return FileText;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function entityHref(entityType: string, entityId: string) {
  const routes: Record<string, string> = {
    customer: "khach-hang",
    contact: "lien-he",
    opportunity: "co-hoi",
    activity: "hoat-dong",
    product: "hang-hoa",
    quotation: "bao-gia",
    order: "don-hang",
  };
  return routes[entityType]
    ? `/app/${routes[entityType]}/${entityId}`
    : null;
}

function pageHref(
  data: Awaited<ReturnType<typeof getFilesPageData>>,
  page: number,
) {
  const params = new URLSearchParams();
  if (data.query) params.set("q", data.query);
  if (data.categoryId) params.set("categoryId", data.categoryId);
  params.set("page", String(page));
  return `/app/tep?${params.toString()}`;
}

export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status === "not_configured") {
    redirect("/dang-nhap?reason=configuration");
  }
  if (session.status === "unauthenticated") {
    redirect("/dang-nhap?redirectTo=/app/tep");
  }
  if (session.status !== "ready") {
    redirect("/onboarding?reason=workspace-required");
  }
  if (!hasPermission(session.context.permissions, "files.read")) {
    redirect("/app?reason=forbidden");
  }

  const params = await searchParams;
  const data = await getFilesPageData(session.context, {
    page: first(params, "page"),
    q: first(params, "q"),
    categoryId: first(params, "categoryId"),
  });
  const canUpload = hasPermission(
    session.context.permissions,
    "files.write",
  );
  const preferredTarget =
    first(params, "entityType") === "customer" &&
    /^[0-9a-f-]{36}$/i.test(first(params, "entityId") ?? "")
      ? `customer:${first(params, "entityId")}`
      : undefined;

  return (
    <div className="space-y-5 lg:space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary-strong">
            {session.context.organizationName}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-[-0.035em] sm:text-3xl">
            Tệp & tài liệu
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Kho riêng tư theo tenant · {data.total.toLocaleString("vi-VN")} tệp
            bạn được quyền xem
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-mint/15 px-3 py-1.5 text-xs font-semibold text-success-strong">
          <FolderOpen className="size-3.5" aria-hidden="true" />
          Supabase Storage riêng tư
        </span>
      </header>

      {canUpload ? (
        <FileUploadPanel
          categories={data.categories}
          targets={data.uploadTargets}
          canManageCategories={hasPermission(
            session.context.permissions,
            "settings.manage",
          )}
          preferredTarget={preferredTarget}
        />
      ) : null}

      <section aria-labelledby="file-list-title">
        <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="file-list-title" className="text-lg font-semibold">
              Tài liệu đã lưu
            </h2>
            <p className="mt-1 text-sm text-muted">
              Chỉ hiển thị tệp gắn với bản ghi nằm trong phạm vi dữ liệu của bạn.
            </p>
          </div>
          <form className="grid gap-2 sm:grid-cols-[minmax(220px,1fr)_190px_auto]">
            <label className="relative">
              <span className="sr-only">Tìm tệp</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                defaultValue={data.query}
                placeholder="Tìm theo tên tệp…"
                className="min-h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
              />
            </label>
            <label>
              <span className="sr-only">Lọc phân loại</span>
              <select
                name="categoryId"
                defaultValue={data.categoryId ?? ""}
                className="min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
              >
                <option value="">Mọi phân loại</option>
                {data.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <button className={buttonVariants({ variant: "outline", size: "md" })}>
              Lọc
            </button>
          </form>
        </div>

        {data.files.length === 0 ? (
          <Card className="grid min-h-56 place-items-center border-dashed p-8 text-center">
            <div>
              <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
                <Files className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3 font-semibold">Chưa có tệp phù hợp</h3>
              <p className="mt-1 max-w-md text-sm leading-6 text-muted">
                {data.query || data.categoryId
                  ? "Thử bỏ bộ lọc hoặc tìm bằng tên khác."
                  : canUpload
                    ? "Chọn một bản ghi ở phía trên để tải tài liệu đầu tiên."
                    : "Tệp sẽ xuất hiện khi được chia sẻ qua bản ghi bạn có quyền xem."}
              </p>
            </div>
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {data.files.map((file) => {
              const Icon = fileIcon(file.mimeType);
              return (
                <Card key={file.id} className="min-w-0 p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sky/10 text-sky-strong">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-semibold" title={file.name}>
                        {file.name}
                      </h3>
                      <p className="mt-1 text-xs text-muted">
                        {formatSize(file.sizeBytes)} · {formatDate(file.createdAt)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Badge
                          tone={
                            file.status === "available" ? "success" : "warning"
                          }
                        >
                          {file.status === "available"
                            ? "Sẵn sàng"
                            : file.status === "pending"
                              ? "Đang xác minh"
                              : "Cách ly"}
                        </Badge>
                        {file.categoryName ? (
                          <Badge tone="neutral">{file.categoryName}</Badge>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {file.links.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {file.links.map((link) => {
                        const href = entityHref(
                          link.entityType,
                          link.entityId,
                        );
                        const label =
                          FILE_ENTITY_LABELS[
                            link.entityType as keyof typeof FILE_ENTITY_LABELS
                          ] ?? "Bản ghi";
                        return href ? (
                          <Link
                            key={`${link.entityType}:${link.entityId}`}
                            href={href}
                            className="inline-flex items-center gap-1 rounded-lg bg-app px-2 py-1 text-xs font-medium text-muted-strong hover:text-primary"
                          >
                            <Link2 className="size-3" aria-hidden="true" />
                            {label}
                          </Link>
                        ) : (
                          <span
                            key={`${link.entityType}:${link.entityId}`}
                            className="rounded-lg bg-app px-2 py-1 text-xs text-muted"
                          >
                            {label}
                          </span>
                        );
                      })}
                    </div>
                  ) : null}

                  <div className="mt-4 border-t border-border pt-3">
                    {file.status === "available" ? (
                      <a
                        href={`/api/files/${file.id}/download`}
                        className={cn(
                          buttonVariants({ variant: "outline", size: "sm" }),
                          "mb-3",
                        )}
                      >
                        Tải xuống
                      </a>
                    ) : null}
                    {file.canDelete ? (
                      <DeleteAttachmentForm
                        attachmentId={file.id}
                        fileName={file.name}
                      />
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {data.totalPages > 1 ? (
          <nav
            aria-label="Phân trang tệp"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2"
          >
            <Link
              href={pageHref(data, Math.max(1, data.page - 1))}
              aria-disabled={data.page <= 1}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                data.page <= 1 && "pointer-events-none opacity-40",
              )}
            >
              <ChevronLeft aria-hidden="true" />
              Trước
            </Link>
            <span className="text-xs font-medium text-muted">
              Trang {data.page} / {data.totalPages}
            </span>
            <Link
              href={pageHref(
                data,
                Math.min(data.totalPages, data.page + 1),
              )}
              aria-disabled={data.page >= data.totalPages}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                data.page >= data.totalPages &&
                  "pointer-events-none opacity-40",
              )}
            >
              Sau
              <ChevronRight aria-hidden="true" />
            </Link>
          </nav>
        ) : null}
      </section>
    </div>
  );
}
