import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export interface ProductListFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  brandId?: string;
  categoryId?: string;
  status?: string;
  sort?: string;
  direction?: string;
}

export interface ProductListRow {
  id: string;
  sku: string;
  name: string;
  tradeName: string | null;
  brandId: string | null;
  brandName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  unitId: string | null;
  unitName: string | null;
  productType: string | null;
  packaging: string | null;
  salePrice: string;
  currencyCode: string;
  vatRate: string;
  leadTimeDays: number | null;
  businessStatus: string;
  barcode: string | null;
  updatedAt: string;
}

export interface ProductListResult {
  rows: ProductListRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface CatalogOption {
  id: string;
  code?: string;
  name: string;
  parentId?: string | null;
}

export interface ProductFormOptions {
  brands: CatalogOption[];
  categories: CatalogOption[];
  units: CatalogOption[];
}

export interface ProductPrice {
  id: string;
  priceListId: string;
  priceListName: string | null;
  unitPrice: string;
  minimumQuantity: string;
  currencyCode: string | null;
}

export interface ProductDetail extends ProductListRow {
  description: string | null;
  specifications: Record<string, unknown>;
  storageConditions: string | null;
  shelfLifeDays: number | null;
  salesNotes: string | null;
  prices: ProductPrice[];
}

export interface BrandRow extends CatalogOption {
  website: string | null;
  countryCode: string | null;
  isActive: boolean;
}

export interface CategoryRow extends CatalogOption {
  description: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface PriceListRow extends CatalogOption {
  currencyCode: string;
  validFrom: string | null;
  validTo: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface CatalogManagementData {
  brands: BrandRow[];
  categories: CategoryRow[];
  priceLists: PriceListRow[];
}

export interface ProductOption {
  id: string;
  sku: string;
  name: string;
}

export interface ProductEquivalentRow {
  id: string;
  relationshipType: "equivalent" | "alternative" | "competitor";
  equivalentProductId: string | null;
  equivalentProductSku: string | null;
  equivalentProductName: string | null;
  competitorBrand: string | null;
  competitorProductName: string | null;
  competitorSku: string | null;
  confidence: string | null;
  notes: string | null;
  createdAt: string;
}

export interface ProductPriceHistoryRow {
  id: string;
  priceListId: string | null;
  priceListName: string | null;
  oldPrice: string | null;
  newPrice: string;
  currencyCode: string;
  reason: string | null;
  changedAt: string;
}

export interface ProductCostHistoryRow {
  id: string;
  amount: string;
  currencyCode: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  source: string | null;
  createdAt: string;
}

export interface ProductAttachmentRow {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  categoryName: string | null;
  uploadedAt: string | null;
  createdAt: string;
}

export interface ProductCatalogWorkspace {
  priceLists: PriceListRow[];
  productOptions: ProductOption[];
  equivalents: ProductEquivalentRow[];
  priceHistory: ProductPriceHistoryRow[];
  costHistory: ProductCostHistoryRow[];
  attachments: ProductAttachmentRow[];
  fileCategories: Array<{ id: string; name: string }>;
}

interface RelatedRow {
  [key: string]: unknown;
}

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function stringValue(value: unknown, fallback = "0") {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

function positiveInteger(value: number | undefined, fallback: number) {
  return Number.isSafeInteger(value) && (value ?? 0) > 0 ? value! : fallback;
}

function mapProduct(row: Record<string, unknown>): ProductListRow {
  const brand = relationOne(row.brands as RelatedRow | RelatedRow[] | null);
  const category = relationOne(
    row.product_categories as RelatedRow | RelatedRow[] | null,
  );
  const unit = relationOne(
    row.units_of_measure as RelatedRow | RelatedRow[] | null,
  );

  return {
    id: String(row.id),
    sku: String(row.sku),
    name: String(row.name),
    tradeName: typeof row.trade_name === "string" ? row.trade_name : null,
    brandId: typeof row.brand_id === "string" ? row.brand_id : null,
    brandName: typeof brand?.name === "string" ? brand.name : null,
    categoryId: typeof row.category_id === "string" ? row.category_id : null,
    categoryName:
      typeof category?.name === "string" ? category.name : null,
    unitId:
      typeof row.unit_of_measure_id === "string"
        ? row.unit_of_measure_id
        : null,
    unitName: typeof unit?.name === "string" ? unit.name : null,
    productType:
      typeof row.product_type === "string" ? row.product_type : null,
    packaging: typeof row.packaging === "string" ? row.packaging : null,
    salePrice: stringValue(row.sale_price),
    currencyCode: String(row.currency_code),
    vatRate: stringValue(row.vat_rate),
    leadTimeDays:
      typeof row.lead_time_days === "number" ? row.lead_time_days : null,
    businessStatus: String(row.business_status),
    barcode: typeof row.barcode === "string" ? row.barcode : null,
    updatedAt: String(row.updated_at),
  };
}

const PRODUCT_SELECT = [
  "id",
  "sku",
  "name",
  "trade_name",
  "brand_id",
  "category_id",
  "unit_of_measure_id",
  "product_type",
  "packaging",
  "sale_price",
  "currency_code",
  "vat_rate",
  "lead_time_days",
  "business_status",
  "barcode",
  "updated_at",
  "brands(name)",
  "product_categories(name)",
  "units_of_measure(name)",
].join(",");

export async function getProductList(
  context: ActiveTenantContext,
  filters: ProductListFilters = {},
): Promise<ProductListResult> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const page = positiveInteger(filters.page, 1);
  const pageSize = Math.min(
    positiveInteger(filters.pageSize, DEFAULT_PAGE_SIZE),
    MAX_PAGE_SIZE,
  );
  const from = (page - 1) * pageSize;
  const allowedSort = new Set([
    "name",
    "sku",
    "sale_price",
    "updated_at",
    "business_status",
  ]);
  const sort = allowedSort.has(filters.sort ?? "")
    ? filters.sort!
    : "updated_at";

  let query = supabase
    .from("products")
    .select(PRODUCT_SELECT, { count: "exact" })
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null);
  const search = filters.search?.trim();
  if (search) {
    query = query.textSearch("search_vector", search.slice(0, 120), {
      config: "simple",
      type: "websearch",
    });
  }
  if (filters.brandId) query = query.eq("brand_id", filters.brandId);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  if (filters.status) query = query.eq("business_status", filters.status);

  const { data, error, count } = await query
    .order(sort, {
      ascending: filters.direction === "asc",
      nullsFirst: false,
    })
    .range(from, from + pageSize - 1);
  if (error) throw new Error(`Không thể tải hàng hóa: ${error.message}`);

  const total = count ?? 0;
  return {
    rows: ((data ?? []) as unknown as Record<string, unknown>[]).map(mapProduct),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getProductFormOptions(
  context: ActiveTenantContext,
): Promise<ProductFormOptions> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const [brands, categories, units] = await Promise.all([
    supabase
      .from("brands")
      .select("id,code,name")
      .eq("organization_id", context.organizationId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("name"),
    supabase
      .from("product_categories")
      .select("id,code,name,parent_id")
      .eq("organization_id", context.organizationId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("sort_order"),
    supabase
      .from("units_of_measure")
      .select("id,code,name")
      .eq("organization_id", context.organizationId)
      .eq("is_active", true)
      .order("name"),
  ]);
  const firstError = [brands.error, categories.error, units.error].find(Boolean);
  if (firstError) {
    throw new Error(`Không thể tải dữ liệu hàng hóa: ${firstError.message}`);
  }

  return {
    brands: (brands.data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
    })),
    categories: (categories.data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      parentId: typeof row.parent_id === "string" ? row.parent_id : null,
    })),
    units: (units.data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
    })),
  };
}

export async function getProductDetail(
  context: ActiveTenantContext,
  productId: string,
): Promise<ProductDetail | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const { data, error } = await supabase
    .from("products")
    .select(
      `${PRODUCT_SELECT},description,specifications,storage_conditions,shelf_life_days,sales_notes,price_list_items(id,price_list_id,unit_price,minimum_quantity,price_lists(name,currency_code))`,
    )
    .eq("organization_id", context.organizationId)
    .eq("id", productId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(`Không thể tải hàng hóa: ${error.message}`);
  if (!data) return null;

  const raw = data as unknown as Record<string, unknown>;
  const priceLinks = Array.isArray(raw.price_list_items)
    ? raw.price_list_items
    : [];

  return {
    ...mapProduct(raw),
    description: typeof raw.description === "string" ? raw.description : null,
    specifications:
      raw.specifications &&
      typeof raw.specifications === "object" &&
      !Array.isArray(raw.specifications)
        ? (raw.specifications as Record<string, unknown>)
        : {},
    storageConditions:
      typeof raw.storage_conditions === "string"
        ? raw.storage_conditions
        : null,
    shelfLifeDays:
      typeof raw.shelf_life_days === "number" ? raw.shelf_life_days : null,
    salesNotes:
      typeof raw.sales_notes === "string" ? raw.sales_notes : null,
    prices: priceLinks.flatMap((value) => {
      const link = value as Record<string, unknown>;
      const priceList = relationOne(
        link.price_lists as RelatedRow | RelatedRow[] | null,
      );
      if (typeof link.id !== "string" || typeof link.price_list_id !== "string") {
        return [];
      }
      return [
        {
          id: link.id,
          priceListId: link.price_list_id,
          priceListName:
            typeof priceList?.name === "string" ? priceList.name : null,
          unitPrice: stringValue(link.unit_price),
          minimumQuantity: stringValue(link.minimum_quantity, "1"),
          currencyCode:
            typeof priceList?.currency_code === "string"
              ? priceList.currency_code
              : null,
        },
      ];
    }),
  };
}

export async function getCatalogManagementData(
  context: ActiveTenantContext,
): Promise<CatalogManagementData> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const [brands, categories, priceLists] = await Promise.all([
    supabase
      .from("brands")
      .select("id,code,name,website,country_code,is_active")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name"),
    supabase
      .from("product_categories")
      .select("id,code,name,parent_id,description,is_active,sort_order")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("sort_order"),
    supabase
      .from("price_lists")
      .select("id,code,name,currency_code,valid_from,valid_to,is_default,is_active")
      .eq("organization_id", context.organizationId)
      .is("deleted_at", null)
      .order("name"),
  ]);
  const firstError = [brands.error, categories.error, priceLists.error].find(
    Boolean,
  );
  if (firstError) {
    throw new Error(`Không thể tải danh mục: ${firstError.message}`);
  }

  return {
    brands: (brands.data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      website: typeof row.website === "string" ? row.website : null,
      countryCode:
        typeof row.country_code === "string" ? row.country_code : null,
      isActive: Boolean(row.is_active),
    })),
    categories: (categories.data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      parentId: typeof row.parent_id === "string" ? row.parent_id : null,
      description:
        typeof row.description === "string" ? row.description : null,
      isActive: Boolean(row.is_active),
      sortOrder: Number(row.sort_order ?? 0),
    })),
    priceLists: (priceLists.data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      currencyCode: String(row.currency_code),
      validFrom: typeof row.valid_from === "string" ? row.valid_from : null,
      validTo: typeof row.valid_to === "string" ? row.valid_to : null,
      isDefault: Boolean(row.is_default),
      isActive: Boolean(row.is_active),
    })),
  };
}

export async function getProductCatalogWorkspace(
  context: ActiveTenantContext,
  productId: string,
  options: {
    includeCosts?: boolean;
    includeFiles?: boolean;
  } = {},
): Promise<ProductCatalogWorkspace> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const [
    priceListsResult,
    productOptionsResult,
    equivalentsResult,
    priceHistoryResult,
  ] = await Promise.all([
    supabase
      .from("price_lists")
      .select(
        "id,code,name,currency_code,valid_from,valid_to,is_default,is_active",
      )
      .eq("organization_id", context.organizationId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("is_default", { ascending: false })
      .order("name")
      .limit(200),
    supabase
      .from("products")
      .select("id,sku,name")
      .eq("organization_id", context.organizationId)
      .neq("id", productId)
      .eq("business_status", "active")
      .is("deleted_at", null)
      .order("name")
      .limit(500),
    supabase
      .from("product_equivalents")
      .select(
        "id,equivalent_product_id,competitor_brand,competitor_product_name,competitor_sku,relationship_type,confidence,notes,created_at",
      )
      .eq("organization_id", context.organizationId)
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("product_price_history")
      .select(
        "id,price_list_id,old_price,new_price,currency_code,reason,changed_at,price_lists(name)",
      )
      .eq("organization_id", context.organizationId)
      .eq("product_id", productId)
      .order("changed_at", { ascending: false })
      .limit(100),
  ]);
  const coreError = [
    priceListsResult.error,
    productOptionsResult.error,
    equivalentsResult.error,
    priceHistoryResult.error,
  ].find(Boolean);
  if (coreError) {
    throw new Error(`Không thể tải danh mục sản phẩm: ${coreError.message}`);
  }

  const linkedProductIds = [
    ...new Set(
      (equivalentsResult.data ?? []).flatMap((row) =>
        typeof row.equivalent_product_id === "string"
          ? [row.equivalent_product_id]
          : [],
      ),
    ),
  ];
  let linkedProductRows: ProductOption[] = [];
  if (linkedProductIds.length) {
    const { data, error } = await supabase
      .from("products")
      .select("id,sku,name")
      .eq("organization_id", context.organizationId)
      .in("id", linkedProductIds.slice(0, 200));
    if (error) {
      throw new Error(`Không thể tải hàng hóa liên kết: ${error.message}`);
    }
    linkedProductRows = (data ?? []).map((row) => ({
      id: String(row.id),
      sku: String(row.sku),
      name: String(row.name),
    }));
  }

  let costRows: Record<string, unknown>[] = [];
  if (options.includeCosts) {
    const { data, error } = await supabase
      .from("product_costs")
      .select(
        "id,amount,currency_code,effective_from,effective_to,source,created_at",
      )
      .eq("organization_id", context.organizationId)
      .eq("product_id", productId)
      .order("effective_from", { ascending: false })
      .limit(100);
    if (error) {
      throw new Error(`Không thể tải lịch sử giá vốn: ${error.message}`);
    }
    costRows = (data ?? []) as unknown as Record<string, unknown>[];
  }

  let attachmentRows: Record<string, unknown>[] = [];
  let categoryRows: Record<string, unknown>[] = [];
  if (options.includeFiles) {
    const [linksResult, categoriesResult] = await Promise.all([
      supabase
        .from("attachment_links")
        .select(
          "attachment_id,attachments!inner(id,original_file_name,mime_type,size_bytes,status,uploaded_at,created_at,file_categories(name))",
        )
        .eq("organization_id", context.organizationId)
        .eq("entity_type", "product")
        .eq("entity_id", productId)
        .eq("attachments.status", "available")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("file_categories")
        .select("id,name")
        .eq("organization_id", context.organizationId)
        .eq("is_active", true)
        .order("name")
        .limit(100),
    ]);
    const fileError = linksResult.error ?? categoriesResult.error;
    if (fileError) {
      throw new Error(`Không thể tải tài liệu sản phẩm: ${fileError.message}`);
    }
    attachmentRows = (linksResult.data ?? []) as unknown as Record<
      string,
      unknown
    >[];
    categoryRows = (categoriesResult.data ?? []) as unknown as Record<
      string,
      unknown
    >[];
  }

  const productOptions: ProductOption[] = (productOptionsResult.data ?? []).map(
    (row) => ({
      id: String(row.id),
      sku: String(row.sku),
      name: String(row.name),
    }),
  );
  const productById = new Map(
    [...productOptions, ...linkedProductRows].map((product) => [
      product.id,
      product,
    ]),
  );

  return {
    priceLists: (priceListsResult.data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      currencyCode: String(row.currency_code),
      validFrom: typeof row.valid_from === "string" ? row.valid_from : null,
      validTo: typeof row.valid_to === "string" ? row.valid_to : null,
      isDefault: Boolean(row.is_default),
      isActive: Boolean(row.is_active),
    })),
    productOptions,
    equivalents: (equivalentsResult.data ?? []).map((row) => {
      const equivalentProductId =
        typeof row.equivalent_product_id === "string"
          ? row.equivalent_product_id
          : null;
      const equivalentProduct = equivalentProductId
        ? productById.get(equivalentProductId)
        : undefined;
      return {
        id: String(row.id),
        relationshipType: row.relationship_type as
          | "equivalent"
          | "alternative"
          | "competitor",
        equivalentProductId,
        equivalentProductSku: equivalentProduct?.sku ?? null,
        equivalentProductName: equivalentProduct?.name ?? null,
        competitorBrand:
          typeof row.competitor_brand === "string"
            ? row.competitor_brand
            : null,
        competitorProductName:
          typeof row.competitor_product_name === "string"
            ? row.competitor_product_name
            : null,
        competitorSku:
          typeof row.competitor_sku === "string" ? row.competitor_sku : null,
        confidence:
          row.confidence === null || row.confidence === undefined
            ? null
            : stringValue(row.confidence),
        notes: typeof row.notes === "string" ? row.notes : null,
        createdAt: String(row.created_at),
      };
    }),
    priceHistory: (priceHistoryResult.data ?? []).map((row) => {
      const priceList = relationOne(
        row.price_lists as RelatedRow | RelatedRow[] | null,
      );
      return {
        id: String(row.id),
        priceListId:
          typeof row.price_list_id === "string" ? row.price_list_id : null,
        priceListName:
          typeof priceList?.name === "string" ? priceList.name : null,
        oldPrice:
          row.old_price === null || row.old_price === undefined
            ? null
            : stringValue(row.old_price),
        newPrice: stringValue(row.new_price),
        currencyCode: String(row.currency_code),
        reason: typeof row.reason === "string" ? row.reason : null,
        changedAt: String(row.changed_at),
      };
    }),
    costHistory: costRows.map((row) => ({
      id: String(row.id),
      amount: stringValue(row.amount),
      currencyCode: String(row.currency_code),
      effectiveFrom: String(row.effective_from),
      effectiveTo:
        typeof row.effective_to === "string" ? row.effective_to : null,
      source: typeof row.source === "string" ? row.source : null,
      createdAt: String(row.created_at),
    })),
    attachments: attachmentRows.flatMap((row) => {
      const attachment = relationOne(
        row.attachments as RelatedRow | RelatedRow[] | null,
      );
      if (!attachment || typeof attachment.id !== "string") return [];
      const category = relationOne(
        attachment.file_categories as RelatedRow | RelatedRow[] | null,
      );
      return [
        {
          id: attachment.id,
          fileName: String(attachment.original_file_name),
          mimeType: String(attachment.mime_type),
          sizeBytes: Number(attachment.size_bytes ?? 0),
          categoryName:
            typeof category?.name === "string" ? category.name : null,
          uploadedAt:
            typeof attachment.uploaded_at === "string"
              ? attachment.uploaded_at
              : null,
          createdAt: String(attachment.created_at),
        },
      ];
    }),
    fileCategories: categoryRows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
    })),
  };
}
