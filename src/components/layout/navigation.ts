import type { LucideIcon } from "lucide-react";
import {
  Bot,
  Boxes,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  ContactRound,
  FileChartColumn,
  Files,
  HandCoins,
  LayoutDashboard,
  ListChecks,
  Package,
  ReceiptText,
  Settings2,
  ShoppingCart,
} from "lucide-react";

export interface AppNavigationItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permissions?: string[];
}

export const APP_NAVIGATION: AppNavigationItem[] = [
  {
    href: "/app",
    label: "Tổng quan",
    icon: LayoutDashboard,
  },
  {
    href: "/app/ban-lam-viec",
    label: "Bàn làm việc",
    icon: BriefcaseBusiness,
    permissions: ["activities.read"],
  },
  {
    href: "/app/khach-hang",
    label: "Khách hàng",
    icon: Building2,
    permissions: ["customers.read"],
  },
  {
    href: "/app/lien-he",
    label: "Liên hệ",
    icon: ContactRound,
    permissions: ["contacts.read"],
  },
  {
    href: "/app/co-hoi",
    label: "Cơ hội",
    icon: ChartNoAxesCombined,
    permissions: ["opportunities.read"],
  },
  {
    href: "/app/bao-gia",
    label: "Báo giá",
    icon: ReceiptText,
    permissions: ["quotations.read"],
  },
  {
    href: "/app/don-hang",
    label: "Đơn hàng",
    icon: ShoppingCart,
    permissions: ["orders.read"],
  },
  {
    href: "/app/thanh-toan",
    label: "Thanh toán & công nợ",
    icon: HandCoins,
    permissions: ["payments.read"],
  },
  {
    href: "/app/hoat-dong",
    label: "Hoạt động",
    icon: ListChecks,
    permissions: ["activities.read"],
  },
  {
    href: "/app/lich",
    label: "Lịch làm việc",
    icon: CalendarDays,
    permissions: ["activities.read"],
  },
  {
    href: "/app/hang-hoa",
    label: "Hàng hóa",
    icon: Package,
    permissions: ["products.read"],
  },
  {
    href: "/app/hang-hoa?view=danh-muc",
    label: "Danh mục hàng hóa",
    icon: Boxes,
    permissions: ["products.read"],
  },
  {
    href: "/app/bao-cao",
    label: "Báo cáo",
    icon: FileChartColumn,
    permissions: ["reports.read"],
  },
  {
    href: "/app/tep",
    label: "Tệp & tài liệu",
    icon: Files,
    permissions: ["files.read"],
  },
  {
    href: "/app/quan-tri",
    label: "Quản trị",
    icon: Settings2,
    permissions: ["settings.read", "members.read", "organization.read"],
  },
  {
    href: "/app/tro-ly-ai",
    label: "Trợ lý AI",
    icon: Bot,
    permissions: ["ai.use"],
  },
];

export const QUICK_CREATE_ITEMS = [
  {
    href: "/app/khach-hang/new",
    label: "Khách hàng",
    description: "Thêm hồ sơ doanh nghiệp",
    icon: Building2,
    permission: "customers.write",
  },
  {
    href: "/app/lien-he/new",
    label: "Liên hệ",
    description: "Thêm người liên hệ",
    icon: ContactRound,
    permission: "contacts.write",
  },
  {
    href: "/app/co-hoi/new",
    label: "Cơ hội",
    description: "Mở cơ hội bán hàng",
    icon: ChartNoAxesCombined,
    permission: "opportunities.write",
  },
  {
    href: "/app/bao-gia/new",
    label: "Báo giá",
    description: "Soạn báo giá mới",
    icon: ReceiptText,
    permission: "quotations.write",
  },
  {
    href: "/app/hoat-dong/new",
    label: "Hoạt động",
    description: "Lên lịch công việc",
    icon: ListChecks,
    permission: "activities.write",
  },
] satisfies Array<{
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  permission: string;
}>;
