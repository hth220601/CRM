import { z } from "zod";

function emptyStringToNull(value: unknown) {
  if (typeof value === "string" && value.trim() === "") return null;
  return value;
}

function nullableNumber(schema: z.ZodNumber) {
  return z.preprocess((value) => {
    const normalized = emptyStringToNull(value);
    if (normalized === null) return null;
    if (typeof normalized === "string") return Number(normalized);
    return normalized;
  }, schema.nullable());
}

export const quotationApprovalStepSchema = z
  .object({
    approverType: z.enum(["role", "membership"]),
    approverId: z.string().uuid("Người duyệt không hợp lệ."),
    requiredApprovals: z.coerce.number().int().min(1).max(50),
  })
  .superRefine((step, context) => {
    if (step.approverType === "membership" && step.requiredApprovals !== 1) {
      context.addIssue({
        code: "custom",
        path: ["requiredApprovals"],
        message: "Bước gán cho một thành viên chỉ cần đúng 1 lượt duyệt.",
      });
    }
  });

export const quotationApprovalRuleSchema = z.object({
  ruleId: z.preprocess(
    emptyStringToNull,
    z.string().uuid("Quy tắc không hợp lệ.").nullable(),
  ),
  name: z
    .string()
    .trim()
    .min(2, "Tên quy tắc cần ít nhất 2 ký tự.")
    .max(160, "Tên quy tắc tối đa 160 ký tự."),
  minimumDiscountPercentage: nullableNumber(
    z.number().min(0).max(100),
  ),
  maximumMarginPercentage: nullableNumber(
    z.number().min(-1000).max(1000),
  ),
  minimumTotal: nullableNumber(z.number().min(0).max(999_999_999_999_999)),
  currencyCode: z.preprocess(
    (value) => {
      const normalized = emptyStringToNull(value);
      return typeof normalized === "string"
        ? normalized.trim().toUpperCase()
        : normalized;
    },
    z.string().regex(/^[A-Z]{3}$/, "Mã tiền tệ phải gồm 3 chữ cái.").nullable(),
  ),
  priority: z.coerce.number().int().min(-10_000).max(10_000),
  isActive: z.boolean(),
  steps: z
    .array(quotationApprovalStepSchema)
    .min(1, "Cần ít nhất một bước duyệt.")
    .max(10, "Mỗi quy tắc có tối đa 10 bước duyệt."),
});

export type QuotationApprovalRuleInput = z.infer<
  typeof quotationApprovalRuleSchema
>;

