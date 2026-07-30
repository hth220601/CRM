import { z } from "zod";

const emptyToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value;

const nullableText = (max: number) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).nullable());

const codePrefix = z
  .string()
  .trim()
  .toUpperCase()
  .min(2)
  .max(12)
  .regex(/^[A-Z0-9-]+$/, "Prefix chỉ gồm chữ hoa, số và dấu gạch ngang.");

export const organizationSettingsSchema = z.object({
  workspaceName: z.string().trim().min(2).max(160),
  legalName: nullableText(240),
  industry: nullableText(120),
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Màu thương hiệu không hợp lệ."),
  addressLine1: nullableText(300),
  addressLine2: nullableText(300),
  province: nullableText(120),
  country: nullableText(120),
  taxId: nullableText(40),
  email: z.preprocess(
    emptyToNull,
    z.string().trim().toLowerCase().email().max(254).nullable(),
  ),
  phone: nullableText(40),
  customerCodePrefix: codePrefix,
  quotationCodePrefix: codePrefix,
  orderCodePrefix: codePrefix,
  locale: z.enum(["vi-VN", "en-US"]),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  timezone: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
        return true;
      } catch {
        return false;
      }
    }, "Múi giờ không hợp lệ."),
  defaultVatRate: z.coerce.number().min(0).max(100),
  requireTaxCodeForBusiness: z.boolean(),
  requireTaxCodeForIndividual: z.boolean(),
  pdfTemplateKey: z.enum(["standard", "compact", "formal"]),
  emailSenderName: nullableText(120),
});

export const membershipAccessSchema = z.object({
  membershipId: z.string().uuid(),
  roleId: z.string().uuid(),
  dataScope: z.enum(["own", "team", "all"]),
  status: z.enum(["active", "suspended"]),
});

export const teamSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(24)
    .regex(/^[A-Z0-9-]+$/),
  name: z.string().trim().min(2).max(160),
});

export const teamMemberSchema = z.object({
  teamId: z.string().uuid(),
  membershipId: z.string().uuid(),
});

export const rolePermissionsSchema = z.object({
  roleId: z.string().uuid(),
  permissionKeys: z
    .array(
      z
        .string()
        .trim()
        .regex(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/),
    )
    .max(200),
});

export const featureFlagSchema = z.object({
  key: z.enum(["ai", "exports", "custom_fields", "advanced_reports"]),
  enabled: z.enum(["true", "false"]).transform((value) => value === "true"),
});
