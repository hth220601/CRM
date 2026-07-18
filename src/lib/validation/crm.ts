import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  value === "" || value === null ? undefined : value;

const optionalText = (max: number) =>
  z.preprocess(
    emptyToUndefined,
    z.string().trim().max(max).optional(),
  );

const optionalEmail = z.preprocess(
  emptyToUndefined,
  z.string().trim().toLowerCase().email("Email không hợp lệ.").max(254).optional(),
);

const optionalUrl = z.preprocess(
  emptyToUndefined,
  z.string().trim().url("URL không hợp lệ.").max(500).optional(),
);

const optionalUuid = z.preprocess(
  emptyToUndefined,
  z.string().uuid("Mã bản ghi không hợp lệ.").optional(),
);

export const decimalInputSchema = z
  .string()
  .trim()
  .regex(/^-?\d{1,15}(?:\.\d{1,4})?$/, "Số tiền không hợp lệ.");

export const nonNegativeDecimalInputSchema = decimalInputSchema.refine(
  (value) => !value.startsWith("-"),
  "Giá trị không được âm.",
);

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Tên khách hàng là bắt buộc.").max(240),
  shortName: optionalText(120),
  tradingName: optionalText(240),
  customerType: z.string().trim().min(1).max(80),
  taxCode: optionalText(32),
  phone: optionalText(32),
  email: optionalEmail,
  website: optionalUrl,
  industry: optionalText(120),
  source: optionalText(80),
  status: z.string().trim().min(1).max(40).default("active"),
  ownerMembershipId: optionalUuid,
  teamId: optionalUuid,
  estimatedRevenue: z.preprocess(
    emptyToUndefined,
    nonNegativeDecimalInputSchema.optional(),
  ),
  employeeCount: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(10_000_000).optional(),
  ),
  notes: optionalText(10_000),
  billingAddress: optionalText(500),
  shippingAddress: optionalText(500),
  country: optionalText(100),
  province: optionalText(100),
  district: optionalText(100),
  ward: optionalText(100),
  postalCode: optionalText(20),
  tags: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
});

export const contactSchema = z.object({
  customerId: z.string().uuid("Khách hàng không hợp lệ."),
  fullName: z.string().trim().min(2, "Họ tên là bắt buộc.").max(160),
  jobTitle: optionalText(120),
  department: optionalText(120),
  phone: optionalText(32),
  secondaryPhone: optionalText(32),
  email: optionalEmail,
  zalo: optionalText(80),
  birthday: z.preprocess(
    emptyToUndefined,
    z.string().date("Ngày sinh không hợp lệ.").optional(),
  ),
  isDecisionMaker: z.coerce.boolean().default(false),
  isInfluencer: z.coerce.boolean().default(false),
  isPrimary: z.coerce.boolean().default(false),
  consentStatus: z.enum(["unknown", "granted", "withdrawn"]).default("unknown"),
  status: z.string().trim().min(1).max(40).default("active"),
  notes: optionalText(5_000),
});

export const opportunitySchema = z.object({
  name: z.string().trim().min(2, "Tên cơ hội là bắt buộc.").max(240),
  customerId: z.string().uuid("Khách hàng không hợp lệ."),
  contactId: optionalUuid,
  pipelineId: z.string().uuid("Pipeline không hợp lệ."),
  stageId: z.string().uuid("Giai đoạn không hợp lệ."),
  value: nonNegativeDecimalInputSchema,
  currency: z.string().length(3).regex(/^[A-Z]{3}$/).default("VND"),
  probability: z.coerce.number().int().min(0).max(100),
  expectedCloseDate: z.preprocess(
    emptyToUndefined,
    z.string().date("Ngày dự kiến chốt không hợp lệ.").optional(),
  ),
  ownerMembershipId: optionalUuid,
  teamId: optionalUuid,
  source: optionalText(80),
  nextStep: optionalText(500),
  lostReason: optionalText(500),
  notes: optionalText(10_000),
});

export const activitySchema = z
  .object({
    type: z.string().trim().min(1).max(60),
    title: z.string().trim().min(2, "Tiêu đề là bắt buộc.").max(240),
    content: optionalText(20_000),
    priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
    status: z
      .enum(["open", "in_progress", "completed", "cancelled"])
      .default("open"),
    startsAt: z.string().datetime({ offset: true }),
    dueAt: z.preprocess(
      emptyToUndefined,
      z.string().datetime({ offset: true }).optional(),
    ),
    customerId: optionalUuid,
    contactId: optionalUuid,
    opportunityId: optionalUuid,
    quotationId: optionalUuid,
    orderId: optionalUuid,
    assigneeIds: z.array(z.string().uuid()).min(1).max(50),
    watcherIds: z.array(z.string().uuid()).max(50).default([]),
    reminderMinutes: z.coerce.number().int().min(0).max(525_600).optional(),
  })
  .refine(
    (value) => !value.dueAt || new Date(value.dueAt) >= new Date(value.startsAt),
    {
      path: ["dueAt"],
      message: "Hạn hoàn thành không được trước thời gian bắt đầu.",
    },
  );

export const productSchema = z.object({
  sku: z.string().trim().min(1, "SKU là bắt buộc.").max(80),
  name: z.string().trim().min(2, "Tên hàng hóa là bắt buộc.").max(300),
  brandId: optionalUuid,
  categoryId: optionalUuid,
  productType: z.string().trim().min(1).max(80),
  description: optionalText(20_000),
  specification: optionalText(20_000),
  packaging: optionalText(200),
  unit: z.string().trim().min(1).max(40),
  storageCondition: optionalText(500),
  shelfLifeMonths: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(1_200).optional(),
  ),
  leadTimeDays: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(3_650).optional(),
  ),
  costPrice: z.preprocess(
    emptyToUndefined,
    nonNegativeDecimalInputSchema.optional(),
  ),
  listPrice: nonNegativeDecimalInputSchema,
  vatRate: z.coerce.number().min(0).max(100),
  barcode: optionalText(100),
  status: z.enum(["active", "inactive", "discontinued"]).default("active"),
});

export const quotationItemSchema = z.object({
  productId: optionalUuid,
  sku: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(300),
  description: optionalText(5_000),
  unit: z.string().trim().min(1).max(40),
  quantity: z
    .string()
    .trim()
    .regex(/^\d{1,12}(?:\.\d{1,6})?$/)
    .refine((value) => Number(value) > 0, "Số lượng phải lớn hơn 0."),
  unitPrice: nonNegativeDecimalInputSchema,
  discountType: z.enum(["percent", "amount"]).default("percent"),
  discountValue: nonNegativeDecimalInputSchema.default("0"),
  vatRate: z.coerce.number().min(0).max(100),
});

export const quotationSchema = z.object({
  customerId: z.string().uuid(),
  contactId: optionalUuid,
  opportunityId: optionalUuid,
  issueDate: z.string().date(),
  expiryDate: z.preprocess(emptyToUndefined, z.string().date().optional()),
  currency: z.string().length(3).regex(/^[A-Z]{3}$/).default("VND"),
  exchangeRate: nonNegativeDecimalInputSchema.default("1"),
  shippingAmount: nonNegativeDecimalInputSchema.default("0"),
  paymentTerms: optionalText(5_000),
  deliveryTerms: optionalText(5_000),
  notes: optionalText(10_000),
  items: z.array(quotationItemSchema).min(1, "Báo giá cần ít nhất một sản phẩm.").max(500),
});

export const paymentSchema = z.object({
  customerId: z.string().uuid(),
  orderId: optionalUuid,
  paymentScheduleId: optionalUuid,
  paymentDate: z.string().date(),
  amount: nonNegativeDecimalInputSchema.refine(
    (value) => value !== "0" && value !== "0.0" && value !== "0.00",
    "Số tiền phải lớn hơn 0.",
  ),
  currency: z.string().length(3).regex(/^[A-Z]{3}$/).default("VND"),
  method: z.enum(["bank_transfer", "cash", "card", "other"]),
  reference: optionalText(160),
  notes: optionalText(5_000),
});

export type CustomerInput = z.infer<typeof customerSchema>;
export type ContactInput = z.infer<typeof contactSchema>;
export type OpportunityInput = z.infer<typeof opportunitySchema>;
export type ActivityInput = z.infer<typeof activitySchema>;
export type ProductInput = z.infer<typeof productSchema>;
export type QuotationInput = z.infer<typeof quotationSchema>;
export type PaymentInput = z.infer<typeof paymentSchema>;
