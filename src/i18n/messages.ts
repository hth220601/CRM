export type Locale = "vi" | "en";

type Messages = {
  common: {
    save: string;
    cancel: string;
    create: string;
    search: string;
    filter: string;
    export: string;
    import: string;
    loading: string;
    noData: string;
  };
  nav: {
    overview: string;
    work: string;
    customers: string;
    contacts: string;
    opportunities: string;
    quotations: string;
    orders: string;
    payments: string;
    activities: string;
    calendar: string;
    products: string;
    categories: string;
    reports: string;
    files: string;
    admin: string;
    ai: string;
  };
};

const vi: Messages = {
  common: {
    save: "Lưu",
    cancel: "Hủy",
    create: "Tạo mới",
    search: "Tìm kiếm",
    filter: "Bộ lọc",
    export: "Xuất dữ liệu",
    import: "Nhập dữ liệu",
    loading: "Đang tải",
    noData: "Chưa có dữ liệu",
  },
  nav: {
    overview: "Tổng quan",
    work: "Bàn làm việc",
    customers: "Khách hàng",
    contacts: "Liên hệ",
    opportunities: "Cơ hội",
    quotations: "Báo giá",
    orders: "Đơn hàng",
    payments: "Thanh toán & công nợ",
    activities: "Hoạt động",
    calendar: "Lịch làm việc",
    products: "Hàng hóa",
    categories: "Danh mục hàng hóa",
    reports: "Báo cáo",
    files: "Tệp & tài liệu",
    admin: "Quản trị",
    ai: "Trợ lý AI",
  },
};

const en: Messages = {
  common: {
    save: "Save",
    cancel: "Cancel",
    create: "Create",
    search: "Search",
    filter: "Filters",
    export: "Export",
    import: "Import",
    loading: "Loading",
    noData: "No data yet",
  },
  nav: {
    overview: "Overview",
    work: "My work",
    customers: "Customers",
    contacts: "Contacts",
    opportunities: "Opportunities",
    quotations: "Quotations",
    orders: "Orders",
    payments: "Payments & receivables",
    activities: "Activities",
    calendar: "Calendar",
    products: "Products",
    categories: "Product categories",
    reports: "Reports",
    files: "Files & documents",
    admin: "Administration",
    ai: "AI assistant",
  },
};

export const messages = { vi, en };

export function getMessages(locale: Locale = "vi") {
  return messages[locale];
}
