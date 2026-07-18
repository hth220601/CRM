import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Building2,
  Braces,
  CreditCard,
  ScrollText,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { Alert } from "@/src/components/ui/alert";
import { hasAnyPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";

const items = [
  {
    href: "/app/quan-tri/cau-hinh",
    label: "Doanh nghiệp",
    icon: Building2,
  },
  {
    href: "/app/quan-tri/thanh-vien",
    label: "Thành viên & đội",
    icon: UsersRound,
  },
  {
    href: "/app/quan-tri/phan-quyen",
    label: "Vai trò & quyền",
    icon: ShieldCheck,
  },
  {
    href: "/app/quan-tri/truong-tuy-chinh",
    label: "Trường tùy chỉnh",
    icon: Braces,
  },
  {
    href: "/app/quan-tri/goi-dich-vu",
    label: "Gói & tính năng",
    icon: CreditCard,
  },
  {
    href: "/app/quan-tri/nhat-ky",
    label: "Nhật ký",
    icon: ScrollText,
  },
];

export default async function AdministrationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await resolveTenantSession();
  if (session.status === "unauthenticated") redirect("/dang-nhap");
  if (session.status !== "ready") {
    return (
      <Alert tone="danger" title="Không thể mở khu vực quản trị">
        Phiên làm việc hoặc workspace chưa sẵn sàng.
      </Alert>
    );
  }
  if (
    !hasAnyPermission(session.context.permissions, [
      "organization.read",
      "settings.read",
      "members.read",
      "billing.read",
      "audit.read",
    ])
  ) {
    return (
      <Alert tone="danger" title="Không có quyền truy cập">
        Tài khoản của bạn không có quyền xem cấu hình workspace.
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <nav
        aria-label="Điều hướng quản trị"
        className="flex gap-2 overflow-x-auto rounded-2xl border border-border bg-surface p-2 shadow-sm"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted outline-none transition hover:bg-primary-soft hover:text-primary-strong focus-visible:ring-3 focus-visible:ring-primary/15"
            >
              <Icon className="size-4" aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
