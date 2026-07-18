import { z } from "zod";

const optionalUuid = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Mã bản ghi không hợp lệ.").optional(),
);

const optionalText = (maximum: number) =>
  z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().trim().max(maximum).optional(),
  );

const decimal = (label: string, maximumIntegerDigits: number) =>
  z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{1,${maximumIntegerDigits}}(?:\\.\\d{1,4})?$`),
      `${label} không hợp lệ.`,
    );

export const productPriceItemSchema = z.object({
  productId: z.string().uuid("Hàng hóa không hợp lệ."),
  itemId: optionalUuid,
  priceListId: z.string().uuid("Bảng giá không hợp lệ."),
  unitPrice: decimal("Đơn giá", 16),
  minimumQuantity: decimal("Số lượng tối thiểu", 12).refine(
    (value) => Number(value) > 0,
    "Số lượng tối thiểu phải lớn hơn 0.",
  ),
  reason: optionalText(500),
});

export const deleteProductPriceItemSchema = z.object({
  productId: z.string().uuid("Hàng hóa không hợp lệ."),
  itemId: z.string().uuid("Dòng giá không hợp lệ."),
  reason: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập lý do xóa.")
    .max(500),
});

export const productEquivalentSchema = z
  .object({
    productId: z.string().uuid("Hàng hóa không hợp lệ."),
    equivalentProductId: optionalUuid,
    competitorBrand: optionalText(160),
    competitorProductName: optionalText(240),
    competitorSku: optionalText(120),
    relationshipType: z.enum(["equivalent", "alternative", "competitor"]),
    confidence: z.preprocess(
      (value) => (value === "" || value === null ? undefined : value),
      z.coerce.number().min(0).max(100).optional(),
    ),
    notes: optionalText(2_000),
  })
  .superRefine((value, context) => {
    if (!value.equivalentProductId && !value.competitorProductName) {
      context.addIssue({
        code: "custom",
        path: ["competitorProductName"],
        message: "Chọn hàng hóa nội bộ hoặc nhập tên sản phẩm bên ngoài.",
      });
    }
    if (
      value.equivalentProductId &&
      value.equivalentProductId === value.productId
    ) {
      context.addIssue({
        code: "custom",
        path: ["equivalentProductId"],
        message: "Không thể liên kết hàng hóa với chính nó.",
      });
    }
  });

export const deleteProductEquivalentSchema = z.object({
  productId: z.string().uuid("Hàng hóa không hợp lệ."),
  equivalentId: z.string().uuid("Liên kết tương đương không hợp lệ."),
});

export type ProductPriceItemInput = z.infer<typeof productPriceItemSchema>;
export type ProductEquivalentInput = z.infer<typeof productEquivalentSchema>;
