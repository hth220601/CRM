import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderQuotationPdf } from "@/src/server/pdf/quotation";
import { createReportPdf } from "@/src/server/services/reports/export";
import type { QuotationDetail } from "@/src/server/queries/quotations";
import type { ReportCenterData } from "@/src/server/queries/reports";

const quotation: QuotationDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  number: "BG-2026-0001",
  customerId: "22222222-2222-4222-8222-222222222222",
  customerName: "Công ty Tăng Trưởng Bền Vững",
  contactId: null,
  contactName: "Nguyễn Văn An",
  contactEmail: "an@example.com",
  opportunityId: null,
  status: "draft",
  currentVersionId: "33333333-3333-4333-8333-333333333333",
  currentVersion: {
    id: "33333333-3333-4333-8333-333333333333",
    versionNumber: 1,
    lifecycleState: "draft",
    issueDate: "2026-07-25",
    validUntil: "2026-08-25",
    currencyCode: "VND",
    seller: {
      name: "Công ty BioCRM Việt Nam",
      address: "Thành phố Hồ Chí Minh",
      phone: "0900000000",
      email: "sales@biocrm.vn",
      tax_id: "0312345678",
    },
    customer: {
      name: "Công ty Tăng Trưởng Bền Vững",
      tax_id: "0398765432",
    },
    contact: {
      full_name: "Nguyễn Văn An",
      email: "an@example.com",
    },
    billingAddress: {},
    shippingAddress: {},
    subtotal: "12000000",
    discountTotal: "1000000",
    shippingAmount: "200000",
    taxTotal: "1100000",
    grandTotal: "12300000",
    paymentTerms: "Thanh toán trong 15 ngày",
    deliveryTerms: "Giao hàng tận nơi",
    notes: "Cảm ơn Quý khách đã tin tưởng BioCRM.",
    finalizedAt: null,
    items: Array.from({ length: 28 }, (_, index) => ({
      id: `item-${index}`,
      productId: null,
      lineNumber: index + 1,
      sku: `SKU-${index + 1}`,
      name: `Gói giải pháp quản trị quan hệ khách hàng nâng cao số ${index + 1}`,
      unit: "gói",
      quantity: "1",
      unitPrice: "500000",
      discountType: "amount" as const,
      discountValue: "10000",
      discountAmount: "10000",
      vatRate: "10",
      netAmount: "490000",
      taxAmount: "49000",
      grossAmount: "539000",
    })),
  },
  versions: [],
  approvalRequest: null,
  sendHistory: [],
  orderId: null,
};

const report: ReportCenterData = {
  enabled: true,
  filters: {
    range: "custom",
    from: "2026-01-01",
    to: "2026-07-25",
    dimension: "customer",
    inactiveDays: 90,
  },
  currencyCode: "VND",
  summary: {
    orders: 15,
    orderValue: 250000000,
    recognizedRevenue: 220000000,
    collected: 180000000,
    receivable: 40000000,
    pipeline: 500000000,
    weightedForecast: 280000000,
    conversionRate: 32.5,
    quoteAcceptanceRate: 46.2,
    newCustomers: 8,
    repeatCustomers: 4,
    inactiveCustomers: 3,
    completedActivities: 91,
    overdueActivities: 5,
  },
  salesRows: [],
  dimensionRows: Array.from({ length: 40 }, (_, index) => ({
    key: `customer-${index}`,
    label: `Khách hàng chiến lược khu vực miền Nam số ${index + 1}`,
    orders: index + 1,
    amount: 1000000 * (index + 1),
  })),
  pipeline: [],
  lostReasons: [],
  activities: [],
  receivables: [],
  targets: [
    {
      id: "target-1",
      targetType: "team",
      targetId: "team-1",
      targetName: "Đội kinh doanh miền Nam",
      periodType: "year",
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      targetAmount: 1000000000,
      currencyCode: "VND",
      actualAmount: 560000000,
      forecastAmount: 780000000,
      achievementPercentage: 56,
      remainingAmount: 440000000,
    },
  ],
  options: {
    owners: [],
    teams: [],
    customers: [],
    products: [],
    brands: [],
    categories: [],
    provinces: [],
  },
  savedViews: [],
  canExport: true,
  canShare: true,
  canManageTargets: true,
  hasData: true,
};

describe("PDF exports", () => {
  it("renders a multi-page quotation without React PDF", async () => {
    const bytes = await renderQuotationPdf(quotation);
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe("%PDF-");

    const document = await PDFDocument.load(bytes);
    expect(document.getTitle()).toBe("Bao gia BG-2026-0001");
    expect(document.getPageCount()).toBeGreaterThan(1);
  });

  it("renders report details and targets as a valid PDF", async () => {
    const bytes = await createReportPdf(report, {
      organizationName: "BioCRM Việt Nam",
      generatedBy: "Nguyễn Quản trị",
      generatedAt: new Date("2026-07-25T05:00:00.000Z"),
    });
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe("%PDF-");

    const document = await PDFDocument.load(bytes);
    expect(document.getTitle()).toBe("BioCRM Sales Report - BioCRM Viet Nam");
    expect(document.getPageCount()).toBeGreaterThan(2);
  });
});
