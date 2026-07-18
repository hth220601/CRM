import Link from "next/link";
import {
  ArrowRight,
  Braces,
  Building2,
  CreditCard,
  GitPullRequestArrow,
  ListTree,
  ScrollText,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { PageHeader } from "@/src/components/entity/page-header";

const sections = [
  {
    href: "/app/quan-tri/cau-hinh",
    title: "Thông tin & white-label",
    description:
      "Tên, nhận diện, tiền tệ, múi giờ, thuế và quy ước sinh mã.",
    icon: Building2,
    tone: "bg-primary-soft text-primary",
  },
  {
    href: "/app/quan-tri/thanh-vien",
    title: "Thành viên & đội nhóm",
    description:
      "Mời nhân viên, gán vai trò, data scope và tổ chức đội bán hàng.",
    icon: UsersRound,
    tone: "bg-mint/12 text-success-strong",
  },
  {
    href: "/app/quan-tri/phan-quyen",
    title: "Vai trò & quyền",
    description:
      "Kiểm soát quyền nghiệp vụ theo từng vai trò trong workspace.",
    icon: ShieldCheck,
    tone: "bg-violet/12 text-primary-strong",
  },
  {
    href: "/app/quan-tri/danh-muc-crm",
    title: "Danh mục CRM",
    description:
      "Tùy chỉnh loại khách hàng và nguồn phát sinh theo workspace.",
    icon: ListTree,
    tone: "bg-sky/12 text-sky-strong",
  },
  {
    href: "/app/quan-tri/duyet-bao-gia",
    title: "Duyệt báo giá",
    description:
      "Cấu hình ngưỡng chiết khấu, lợi nhuận, giá trị và các bước duyệt tuần tự.",
    icon: GitPullRequestArrow,
    tone: "bg-violet/12 text-violet",
  },
  {
    href: "/app/quan-tri/truong-tuy-chinh",
    title: "Trường tùy chỉnh",
    description:
      "Mở rộng khách hàng, liên hệ, cơ hội, hàng hóa, báo giá và đơn hàng.",
    icon: Braces,
    tone: "bg-coral/12 text-[#bd4c27]",
  },
  {
    href: "/app/quan-tri/goi-dich-vu",
    title: "Gói dịch vụ & tính năng",
    description:
      "Theo dõi entitlement, usage limit và bật/tắt module theo tenant.",
    icon: CreditCard,
    tone: "bg-warning/15 text-warning-strong",
  },
  {
    href: "/app/quan-tri/nhat-ky",
    title: "Nhật ký kiểm toán",
    description:
      "Truy vết thay đổi quyền, dữ liệu, xuất file và hành động quan trọng.",
    icon: ScrollText,
    tone: "bg-sky/12 text-sky-strong",
  },
];

export default function AdministrationPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quản trị workspace"
        title="Cấu hình BioCRM"
        description="Tất cả thay đổi trong khu vực này đều được kiểm tra quyền phía server và ghi nhật ký khi phù hợp."
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sections.map((section) => {
          const Icon = section.icon;
          return (
            <Link
              key={section.href}
              href={section.href}
              className="group rounded-2xl border border-border bg-surface p-5 shadow-sm outline-none transition hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-md focus-visible:ring-3 focus-visible:ring-primary/15"
            >
              <span
                className={`grid size-11 place-items-center rounded-xl ${section.tone}`}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h2 className="mt-5 font-semibold">{section.title}</h2>
              <p className="mt-2 min-h-12 text-sm leading-6 text-muted">
                {section.description}
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary-strong">
                Mở cấu hình
                <ArrowRight
                  className="size-4 transition group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
