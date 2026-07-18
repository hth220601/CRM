import { z } from "zod";
import { SUPPORTED_UPLOAD_MIME_TYPES } from "@/src/lib/constants";

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export const organizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Tên doanh nghiệp cần ít nhất 2 ký tự.")
    .max(160, "Tên doanh nghiệp quá dài."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Đường dẫn cần ít nhất 3 ký tự.")
    .max(48, "Đường dẫn tối đa 48 ký tự.")
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Chỉ dùng chữ thường không dấu, số và dấu gạch ngang.",
    ),
  industry: z.string().trim().min(2).max(100),
  taxCode: z.string().trim().max(32).optional(),
  phone: z.string().trim().max(32).optional(),
  email: z.string().trim().email("Email doanh nghiệp không hợp lệ.").optional(),
  currency: z
    .string()
    .length(3)
    .regex(/^[A-Z]{3}$/)
    .default("VND"),
  timezone: z.string().trim().min(3).max(64).default("Asia/Ho_Chi_Minh"),
  defaultTaxRate: z.coerce
    .number()
    .min(0, "Thuế suất không được âm.")
    .max(100, "Thuế suất không vượt quá 100."),
});

export function validateLogoFile(value: FormDataEntryValue | null) {
  if (!(value instanceof File) || value.size === 0) return null;

  if (value.size > MAX_LOGO_BYTES) {
    return "Ảnh thương hiệu vượt quá dung lượng cho phép 2 MB.";
  }

  if (!SUPPORTED_UPLOAD_MIME_TYPES.has(value.type) || !value.type.startsWith("image/")) {
    return "Logo chỉ chấp nhận PNG, JPEG hoặc WebP.";
  }

  return null;
}

export const invitationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email không hợp lệ.").max(254),
  roleKey: z.enum([
    "admin",
    "sales_manager",
    "sales_representative",
    "accountant",
    "warehouse",
    "viewer",
  ]),
  dataScope: z.enum(["own", "team", "organization"]),
  teamId: z.string().uuid().optional(),
});
