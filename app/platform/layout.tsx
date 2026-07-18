import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Alert } from "@/src/components/ui/alert";
import { buttonVariants } from "@/src/components/ui/button";
import { resolvePlatformAdministrator } from "@/src/server/queries/platform";

export const dynamic = "force-dynamic";

export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await resolvePlatformAdministrator();
  if (admin.status === "unauthenticated") redirect("/dang-nhap");
  if (admin.status !== "ready") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl items-center px-5">
        <Alert tone="danger" title="Không có quyền Platform Admin">
          Khu vực này chỉ dành cho tài khoản được cấp platform_role qua trusted
          backend. Quyền tenant thông thường không đủ để truy cập.
        </Alert>
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-app">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-5 py-4">
          <Link href="/platform" className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-ink text-white">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-semibold">BioCRM Platform</span>
              <span className="block text-xs text-muted">
                Super Admin Console
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-right sm:block">
              <span className="block text-sm font-semibold">
                {admin.displayName}
              </span>
              <span className="block text-xs text-muted">{admin.email}</span>
            </span>
            <Link href="/app" className={buttonVariants({ variant: "outline" })}>
              Mở CRM
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1500px] px-5 py-7">{children}</main>
    </div>
  );
}
