"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import { sanitizePlainText } from "@/src/lib/security/content";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import {
  resolveTenantSession,
  type ActiveTenantContext,
} from "@/src/lib/tenant/context";
import {
  deleteProductEquivalentSchema,
  deleteProductPriceItemSchema,
  productEquivalentSchema,
  productPriceItemSchema,
} from "@/src/lib/validation/product-catalog";

export type ProductActionState = ActionResult<{ productId: string }>;
export type CatalogActionState = ActionResult<{ id: string }>;
export type ProductCatalogActionState = ActionResult<{ id: string }>;
type ProductActionFailure = Extract<ProductActionState, { ok: false }>;

type AuthorizedProductMutation = {
  context: ActiveTenantContext;
  supabase: NonNullable<
    Awaited<ReturnType<typeof createServerSupabaseClient>>
  >;
};
type ProductAuthorization =
  | AuthorizedProductMutation
  | { error: ProductActionFailure };

const optionalUuid = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Mã bản ghi không hợp lệ.").optional(),
);
const optionalText = (maximum: number) =>
  z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().trim().max(maximum).optional(),
  );
const optionalNonnegativeInteger = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.coerce.number().int().min(0).max(100_000).optional(),
);

const productSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, "SKU là bắt buộc.")
    .max(80)
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2, "Tên hàng hóa là bắt buộc.").max(240),
  tradeName: optionalText(240),
  brandId: optionalUuid,
  categoryId: optionalUuid,
  unitId: optionalUuid,
  productType: optionalText(100),
  description: optionalText(10_000),
  packaging: optionalText(240),
  storageConditions: optionalText(500),
  shelfLifeDays: optionalNonnegativeInteger,
  leadTimeDays: optionalNonnegativeInteger,
  salePrice: z
    .string()
    .trim()
    .regex(/^\d{1,16}(?:\.\d{1,4})?$/, "Giá bán không hợp lệ."),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Mã tiền tệ không hợp lệ."),
  vatRate: z.coerce.number().min(0).max(100),
  businessStatus: z.enum(["active", "inactive", "discontinued"]),
  barcode: optionalText(120),
  salesNotes: optionalText(5_000),
});

const brandSchema = z.object({
  code: z.string().trim().min(1).max(50).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(160),
  website: optionalText(500),
  countryCode: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  ),
});

const categorySchema = z.object({
  code: z.string().trim().min(1).max(50).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(160),
  parentId: optionalUuid,
  description: optionalText(2_000),
});

const priceListSchema = z.object({
  code: z.string().trim().min(1).max(50).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(160),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  validFrom: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().date().optional(),
  ),
  validTo: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().date().optional(),
  ),
  isDefault: z.boolean(),
});

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseProduct(formData: FormData) {
  return productSchema.safeParse({
    sku: text(formData, "sku"),
    name: text(formData, "name"),
    tradeName: text(formData, "tradeName"),
    brandId: text(formData, "brandId"),
    categoryId: text(formData, "categoryId"),
    unitId: text(formData, "unitId"),
    productType: text(formData, "productType"),
    description: text(formData, "description"),
    packaging: text(formData, "packaging"),
    storageConditions: text(formData, "storageConditions"),
    shelfLifeDays: text(formData, "shelfLifeDays"),
    leadTimeDays: text(formData, "leadTimeDays"),
    salePrice: text(formData, "salePrice") || "0",
    currencyCode: text(formData, "currencyCode") || "VND",
    vatRate: text(formData, "vatRate") || "0",
    businessStatus: text(formData, "businessStatus") || "active",
    barcode: text(formData, "barcode"),
    salesNotes: text(formData, "salesNotes"),
  });
}

async function requireProductMutation(
  permission = "products.write",
): Promise<ProductAuthorization> {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return {
      error: {
        ok: false,
        code: "AUTH_REQUIRED",
        error: "Phiên đăng nhập hoặc workspace không còn hợp lệ.",
      },
    };
  }
  if (!hasPermission(session.context.permissions, permission)) {
    return {
      error: {
        ok: false,
        code: "FORBIDDEN",
        error: "Bạn không có quyền quản lý hàng hóa.",
      },
    };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      error: {
        ok: false,
        code: "CONFIGURATION",
        error: "Supabase chưa được cấu hình.",
      },
    };
  }
  return { context: session.context, supabase };
}

function failure(
  fallback: string,
  code?: string,
): ProductActionState {
  return {
    ok: false,
    code:
      code === "23505"
        ? "CONFLICT"
        : code === "42501"
          ? "FORBIDDEN"
          : "INTERNAL",
    error:
      code === "23505"
        ? "SKU hoặc mã danh mục đã tồn tại."
        : code === "42501"
          ? "Bạn không có quyền thực hiện thao tác này."
          : fallback,
  };
}

function payload(
  data: z.infer<typeof productSchema>,
  specifications: Record<string, unknown>,
) {
  return {
    sku: sanitizePlainText(data.sku, 80),
    name: sanitizePlainText(data.name, 240),
    trade_name: data.tradeName
      ? sanitizePlainText(data.tradeName, 240)
      : null,
    brand_id: data.brandId ?? null,
    category_id: data.categoryId ?? null,
    unit_of_measure_id: data.unitId ?? null,
    product_type: data.productType
      ? sanitizePlainText(data.productType, 100)
      : null,
    description: data.description
      ? sanitizePlainText(data.description, 10_000)
      : null,
    packaging: data.packaging
      ? sanitizePlainText(data.packaging, 240)
      : null,
    specifications,
    storage_conditions: data.storageConditions
      ? sanitizePlainText(data.storageConditions, 500)
      : null,
    shelf_life_days: data.shelfLifeDays ?? null,
    lead_time_days: data.leadTimeDays ?? null,
    sale_price: data.salePrice,
    currency_code: data.currencyCode,
    vat_rate: data.vatRate,
    business_status: data.businessStatus,
    barcode: data.barcode ? sanitizePlainText(data.barcode, 120) : null,
    sales_notes: data.salesNotes
      ? sanitizePlainText(data.salesNotes, 5_000)
      : null,
  };
}

function parseSpecifications(formData: FormData) {
  const value = text(formData, "specifications").trim();
  if (!value) return { value: {} as Record<string, unknown> };
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { error: "Thông số kỹ thuật phải là một JSON object." };
    }
    return { value: parsed as Record<string, unknown> };
  } catch {
    return { error: "JSON thông số kỹ thuật không hợp lệ." };
  }
}

async function validateProductRelations(
  authorized: AuthorizedProductMutation,
  data: z.infer<typeof productSchema>,
) {
  const checks = [
    data.brandId
      ? authorized.supabase
          .from("brands")
          .select("id")
          .eq("organization_id", authorized.context.organizationId)
          .eq("id", data.brandId)
          .eq("is_active", true)
          .is("deleted_at", null)
          .maybeSingle()
      : Promise.resolve({ data: { id: null }, error: null }),
    data.categoryId
      ? authorized.supabase
          .from("product_categories")
          .select("id")
          .eq("organization_id", authorized.context.organizationId)
          .eq("id", data.categoryId)
          .eq("is_active", true)
          .is("deleted_at", null)
          .maybeSingle()
      : Promise.resolve({ data: { id: null }, error: null }),
    data.unitId
      ? authorized.supabase
          .from("units_of_measure")
          .select("id")
          .eq("organization_id", authorized.context.organizationId)
          .eq("id", data.unitId)
          .eq("is_active", true)
          .maybeSingle()
      : Promise.resolve({ data: { id: null }, error: null }),
  ];
  const results = await Promise.all(checks);
  return results.every((result) => !result.error && result.data);
}

export async function createProductAction(
  _previousState: ProductActionState,
  formData: FormData,
): Promise<ProductActionState> {
  const parsed = parseProduct(formData);
  const specifications = parseSpecifications(formData);
  if (!parsed.success || "error" in specifications) {
    return {
      ok: false,
      code: "VALIDATION",
      error:
        specifications.error ?? "Vui lòng kiểm tra thông tin hàng hóa.",
      fieldErrors: parsed.success
        ? undefined
        : parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  if (!(await validateProductRelations(authorized, parsed.data))) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Hãng, danh mục hoặc đơn vị tính không hợp lệ.",
    };
  }

  const { data, error } = await authorized.supabase
    .from("products")
    .insert({
      organization_id: authorized.context.organizationId,
      ...payload(parsed.data, specifications.value),
      created_by: authorized.context.userId,
      updated_by: authorized.context.userId,
    })
    .select("id")
    .single();
  if (error || !data) return failure("Chưa thể tạo hàng hóa.", error?.code);

  revalidatePath("/app/hang-hoa");
  redirect(`/app/hang-hoa/${data.id}?created=1`);
}

export async function updateProductAction(
  productId: string,
  _previousState: ProductActionState,
  formData: FormData,
): Promise<ProductActionState> {
  if (!z.string().uuid().safeParse(productId).success) {
    return { ok: false, code: "VALIDATION", error: "Hàng hóa không hợp lệ." };
  }
  const parsed = parseProduct(formData);
  const specifications = parseSpecifications(formData);
  if (!parsed.success || "error" in specifications) {
    return {
      ok: false,
      code: "VALIDATION",
      error:
        specifications.error ?? "Vui lòng kiểm tra thông tin hàng hóa.",
      fieldErrors: parsed.success
        ? undefined
        : parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  if (!(await validateProductRelations(authorized, parsed.data))) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Hãng, danh mục hoặc đơn vị tính không hợp lệ.",
    };
  }

  const { data, error } = await authorized.supabase
    .from("products")
    .update({
      ...payload(parsed.data, specifications.value),
      updated_by: authorized.context.userId,
    })
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", productId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    return failure(
      data ? "Chưa thể cập nhật hàng hóa." : "Không tìm thấy hàng hóa.",
      error?.code,
    );
  }

  revalidatePath("/app/hang-hoa");
  revalidatePath(`/app/hang-hoa/${productId}`);
  redirect(`/app/hang-hoa/${productId}?updated=1`);
}

export async function archiveProductAction(formData: FormData) {
  const productId = text(formData, "productId");
  if (!z.string().uuid().safeParse(productId).success) {
    throw new Error("Hàng hóa không hợp lệ.");
  }
  const authorized = await requireProductMutation("products.delete");
  if ("error" in authorized) throw new Error(authorized.error.error);

  const { data, error } = await authorized.supabase
    .from("products")
    .update({
      deleted_at: new Date().toISOString(),
      updated_by: authorized.context.userId,
    })
    .eq("organization_id", authorized.context.organizationId)
    .eq("id", productId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) throw new Error("Không thể lưu trữ hàng hóa.");

  revalidatePath("/app/hang-hoa");
  redirect("/app/hang-hoa?action=archived");
}

function catalogFailure(message: string, code?: string): CatalogActionState {
  return {
    ok: false,
    code: code === "23505" ? "CONFLICT" : "INTERNAL",
    error:
      code === "23505" ? "Mã đã tồn tại trong danh mục." : message,
  };
}

export async function createBrandAction(
  _previousState: CatalogActionState,
  formData: FormData,
): Promise<CatalogActionState> {
  const parsed = brandSchema.safeParse({
    code: text(formData, "code"),
    name: text(formData, "name"),
    website: text(formData, "website"),
    countryCode: text(formData, "countryCode"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin hãng.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  const { data, error } = await authorized.supabase
    .from("brands")
    .insert({
      organization_id: authorized.context.organizationId,
      code: parsed.data.code,
      name: sanitizePlainText(parsed.data.name, 160),
      website: parsed.data.website ?? null,
      country_code: parsed.data.countryCode ?? null,
      created_by: authorized.context.userId,
      updated_by: authorized.context.userId,
    })
    .select("id")
    .single();
  if (error || !data) return catalogFailure("Chưa thể tạo hãng.", error?.code);
  revalidatePath("/app/hang-hoa");
  return { ok: true, data: { id: data.id }, message: "Đã tạo hãng." };
}

export async function createCategoryAction(
  _previousState: CatalogActionState,
  formData: FormData,
): Promise<CatalogActionState> {
  const parsed = categorySchema.safeParse({
    code: text(formData, "code"),
    name: text(formData, "name"),
    parentId: text(formData, "parentId"),
    description: text(formData, "description"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin danh mục.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  if (parsed.data.parentId) {
    const { data: parent } = await authorized.supabase
      .from("product_categories")
      .select("id")
      .eq("organization_id", authorized.context.organizationId)
      .eq("id", parsed.data.parentId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!parent) {
      return {
        ok: false,
        code: "VALIDATION",
        error: "Danh mục cha không hợp lệ.",
      };
    }
  }
  const { data, error } = await authorized.supabase
    .from("product_categories")
    .insert({
      organization_id: authorized.context.organizationId,
      code: parsed.data.code,
      name: sanitizePlainText(parsed.data.name, 160),
      parent_id: parsed.data.parentId ?? null,
      description: parsed.data.description
        ? sanitizePlainText(parsed.data.description, 2_000)
        : null,
      created_by: authorized.context.userId,
      updated_by: authorized.context.userId,
    })
    .select("id")
    .single();
  if (error || !data) {
    return catalogFailure("Chưa thể tạo danh mục.", error?.code);
  }
  revalidatePath("/app/hang-hoa");
  return { ok: true, data: { id: data.id }, message: "Đã tạo danh mục." };
}

export async function createPriceListAction(
  _previousState: CatalogActionState,
  formData: FormData,
): Promise<CatalogActionState> {
  const parsed = priceListSchema.safeParse({
    code: text(formData, "code"),
    name: text(formData, "name"),
    currencyCode: text(formData, "currencyCode") || "VND",
    validFrom: text(formData, "validFrom"),
    validTo: text(formData, "validTo"),
    isDefault: formData.get("isDefault") === "on",
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra thông tin bảng giá.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  if (
    parsed.data.validFrom &&
    parsed.data.validTo &&
    parsed.data.validTo < parsed.data.validFrom
  ) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Ngày kết thúc phải sau ngày bắt đầu.",
    };
  }
  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  const { data, error } = await authorized.supabase
    .from("price_lists")
    .insert({
      organization_id: authorized.context.organizationId,
      code: parsed.data.code,
      name: sanitizePlainText(parsed.data.name, 160),
      currency_code: parsed.data.currencyCode,
      valid_from: parsed.data.validFrom ?? null,
      valid_to: parsed.data.validTo ?? null,
      is_default: parsed.data.isDefault,
      created_by: authorized.context.userId,
      updated_by: authorized.context.userId,
    })
    .select("id")
    .single();
  if (error || !data) {
    return catalogFailure("Chưa thể tạo bảng giá.", error?.code);
  }
  revalidatePath("/app/hang-hoa");
  return { ok: true, data: { id: data.id }, message: "Đã tạo bảng giá." };
}

function productCatalogFailure(
  fallback: string,
  error?: { code?: string; message?: string } | null,
): ProductCatalogActionState {
  const message = error?.message?.toLowerCase() ?? "";
  if (
    error?.code === "23505" ||
    message.includes("already exists") ||
    message.includes("duplicate")
  ) {
    return {
      ok: false,
      code: "CONFLICT",
      error: "Liên kết này đã tồn tại trong danh mục.",
    };
  }
  if (error?.code === "42501" || message.includes("permission denied")) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền thay đổi danh mục sản phẩm.",
    };
  }
  if (message.includes("not found")) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Không tìm thấy dữ liệu sản phẩm trong workspace hiện tại.",
    };
  }
  return { ok: false, code: "INTERNAL", error: fallback };
}

export async function upsertProductPriceItemAction(
  _previousState: ProductCatalogActionState,
  formData: FormData,
): Promise<ProductCatalogActionState> {
  const parsed = productPriceItemSchema.safeParse({
    productId: text(formData, "productId"),
    itemId: text(formData, "itemId"),
    priceListId: text(formData, "priceListId"),
    unitPrice: text(formData, "unitPrice"),
    minimumQuantity: text(formData, "minimumQuantity") || "1",
    reason: text(formData, "reason"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Vui lòng kiểm tra đơn giá và số lượng tối thiểu.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  const { data, error } = await authorized.supabase.rpc(
    "upsert_product_price_item",
    {
      p_organization_id: authorized.context.organizationId,
      p_product_id: parsed.data.productId,
      p_price_list_id: parsed.data.priceListId,
      p_unit_price: parsed.data.unitPrice,
      p_minimum_quantity: parsed.data.minimumQuantity,
      p_item_id: parsed.data.itemId ?? null,
      p_reason: parsed.data.reason
        ? sanitizePlainText(parsed.data.reason, 500)
        : null,
    },
  );
  if (error || typeof data !== "string") {
    return productCatalogFailure("Chưa thể lưu dòng bảng giá.", error);
  }

  revalidatePath("/app/hang-hoa");
  revalidatePath(`/app/hang-hoa/${parsed.data.productId}`);
  return {
    ok: true,
    data: { id: data },
    message: parsed.data.itemId
      ? "Đã cập nhật dòng bảng giá."
      : "Đã thêm giá cho sản phẩm.",
  };
}

export async function deleteProductPriceItemAction(
  _previousState: ProductCatalogActionState,
  formData: FormData,
): Promise<ProductCatalogActionState> {
  const parsed = deleteProductPriceItemSchema.safeParse({
    productId: text(formData, "productId"),
    itemId: text(formData, "itemId"),
    reason: text(formData, "reason"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Cần nhập lý do xóa dòng giá.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  const { error } = await authorized.supabase.rpc(
    "delete_product_price_item",
    {
      p_organization_id: authorized.context.organizationId,
      p_product_id: parsed.data.productId,
      p_item_id: parsed.data.itemId,
      p_reason: sanitizePlainText(parsed.data.reason, 500),
    },
  );
  if (error) {
    return productCatalogFailure("Chưa thể xóa dòng bảng giá.", error);
  }

  revalidatePath("/app/hang-hoa");
  revalidatePath(`/app/hang-hoa/${parsed.data.productId}`);
  return {
    ok: true,
    data: { id: parsed.data.itemId },
    message: "Đã xóa dòng bảng giá.",
  };
}

export async function addProductEquivalentAction(
  _previousState: ProductCatalogActionState,
  formData: FormData,
): Promise<ProductCatalogActionState> {
  const parsed = productEquivalentSchema.safeParse({
    productId: text(formData, "productId"),
    equivalentProductId: text(formData, "equivalentProductId"),
    competitorBrand: text(formData, "competitorBrand"),
    competitorProductName: text(formData, "competitorProductName"),
    competitorSku: text(formData, "competitorSku"),
    relationshipType: text(formData, "relationshipType") || "equivalent",
    confidence: text(formData, "confidence"),
    notes: text(formData, "notes"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Chọn hàng hóa nội bộ hoặc nhập tên sản phẩm bên ngoài.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  const { data, error } = await authorized.supabase.rpc(
    "add_product_equivalent",
    {
      p_organization_id: authorized.context.organizationId,
      p_product_id: parsed.data.productId,
      p_relationship_type: parsed.data.relationshipType,
      p_equivalent_product_id: parsed.data.equivalentProductId ?? null,
      p_competitor_brand: parsed.data.competitorBrand
        ? sanitizePlainText(parsed.data.competitorBrand, 160)
        : null,
      p_competitor_product_name: parsed.data.competitorProductName
        ? sanitizePlainText(parsed.data.competitorProductName, 240)
        : null,
      p_competitor_sku: parsed.data.competitorSku
        ? sanitizePlainText(parsed.data.competitorSku, 120)
        : null,
      p_confidence: parsed.data.confidence ?? null,
      p_notes: parsed.data.notes
        ? sanitizePlainText(parsed.data.notes, 2_000)
        : null,
      p_comparison: {},
    },
  );
  if (error || typeof data !== "string") {
    return productCatalogFailure(
      "Chưa thể thêm sản phẩm tương đương.",
      error,
    );
  }

  revalidatePath(`/app/hang-hoa/${parsed.data.productId}`);
  return {
    ok: true,
    data: { id: data },
    message: "Đã thêm liên kết sản phẩm.",
  };
}

export async function deleteProductEquivalentAction(
  _previousState: ProductCatalogActionState,
  formData: FormData,
): Promise<ProductCatalogActionState> {
  const parsed = deleteProductEquivalentSchema.safeParse({
    productId: text(formData, "productId"),
    equivalentId: text(formData, "equivalentId"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Liên kết sản phẩm không hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const authorized = await requireProductMutation();
  if ("error" in authorized) return authorized.error;
  const { error } = await authorized.supabase.rpc(
    "delete_product_equivalent",
    {
      p_organization_id: authorized.context.organizationId,
      p_product_id: parsed.data.productId,
      p_equivalent_id: parsed.data.equivalentId,
    },
  );
  if (error) {
    return productCatalogFailure(
      "Chưa thể xóa liên kết sản phẩm.",
      error,
    );
  }

  revalidatePath(`/app/hang-hoa/${parsed.data.productId}`);
  return {
    ok: true,
    data: { id: parsed.data.equivalentId },
    message: "Đã xóa liên kết sản phẩm.",
  };
}
