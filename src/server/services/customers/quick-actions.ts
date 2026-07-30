import { hasPermission } from "@/src/lib/permissions";
import type { ActiveTenantContext } from "@/src/lib/tenant/context";

export interface CustomerQuickAction {
  href: string;
  key: string;
  label: string;
}

export function getCustomerQuickActions(
  context: ActiveTenantContext,
  customerId: string,
): CustomerQuickAction[] {
  if (!hasPermission(context.permissions, "customer.quick_action.use")) {
    return [];
  }
  const customer = encodeURIComponent(customerId);
  const actions: Array<CustomerQuickAction & { permission: string }> = [
    {
      key: "contact",
      label: "Tạo liên hệ",
      href: `/app/lien-he/new?customer=${customer}`,
      permission: "contacts.write",
    },
    {
      key: "opportunity",
      label: "Tạo cơ hội",
      href: `/app/co-hoi/new?customer=${customer}`,
      permission: "opportunities.write",
    },
    {
      key: "quotation",
      label: "Tạo báo giá",
      href: `/app/bao-gia/new?customer=${customer}`,
      permission: "quotations.write",
    },
    {
      key: "task",
      label: "Tạo nhiệm vụ",
      href: `/app/hoat-dong/new?customer=${customer}&type=task`,
      permission: "activities.write",
    },
    {
      key: "meeting",
      label: "Tạo lịch hẹn",
      href: `/app/hoat-dong/new?customer=${customer}&type=meeting`,
      permission: "activities.write",
    },
    {
      key: "call",
      label: "Ghi nhận cuộc gọi",
      href: `/app/hoat-dong/new?customer=${customer}&type=call`,
      permission: "activities.write",
    },
    {
      key: "email",
      label: "Email follow-up",
      href: `/app/hoat-dong/new?customer=${customer}&type=email_follow_up`,
      permission: "activities.write",
    },
    {
      key: "care",
      label: "Phiếu chăm sóc",
      href: `/app/hoat-dong/new?customer=${customer}&type=customer_care`,
      permission: "activities.write",
    },
    {
      key: "note",
      label: "Thêm ghi chú",
      href: `/app/khach-hang/${customerId}?tab=notes#customer-note-form`,
      permission: "customers.write",
    },
    {
      key: "file",
      label: "Upload tài liệu",
      href: `/app/tep?entityType=customer&entityId=${customer}`,
      permission: "files.write",
    },
  ];
  return actions
    .filter((action) => hasPermission(context.permissions, action.permission))
    .map((action) => ({
      href: action.href,
      key: action.key,
      label: action.label,
    }));
}
