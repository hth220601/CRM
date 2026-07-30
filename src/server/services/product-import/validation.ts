import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import type { ImportIssue } from "@/src/lib/import";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import type {
  ProductImportMapping,
  ProductImportRow,
  ProductImportTargetField,
} from "./types";

const requiredFields: ProductImportTargetField[] = ["sku", "name"];
const clean = (value: unknown, maximum = 10_000) =>
  String(value ?? "").trim().replace(/\s+/g, " ").slice(0, maximum);
const normalizeSku = (value: unknown) => clean(value, 80).replace(/\s+/g, "").toUpperCase();

function issue(
  code: ImportIssue["code"],
  message: string,
  row: number,
  column?: string,
  severity: "error" | "warning" = "error",
): ImportIssue {
  return { code, message, row, column, severity };
}

export function parseImportDecimal(
  input: unknown,
  locale: "vi-VN" | "en-US",
): string | null {
  const original = clean(input, 100);
  if (!original) return null;
  let value = original.replace(/\s/g, "").replace(/[₫$€£]/g, "");
  if (!/^-?[\d.,]+$/.test(value)) return null;
  const lastComma = value.lastIndexOf(",");
  const lastDot = value.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? "," : ".";
    const thousandsSeparator = decimalSeparator === "," ? "." : ",";
    value = value.split(thousandsSeparator).join("").replace(decimalSeparator, ".");
  } else if (value.includes(",") || value.includes(".")) {
    const separator = value.includes(",") ? "," : ".";
    const parts = value.split(separator);
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      value = parts.join("");
    } else if (
      parts.length === 2 &&
      ((locale === "vi-VN" && separator === ",") ||
        (locale === "en-US" && separator === "."))
    ) {
      value = `${parts[0]}.${parts[1]}`;
    } else if (parts.length === 2 && parts[1].length <= 2) {
      return null;
    }
  }
  if (!/^-?\d+(?:\.\d{1,4})?$/.test(value)) return null;
  return value.replace(/^(-?)0+(?=\d)/, "$1");
}

export function parseImportTaxRate(input: unknown): string | null {
  const value = clean(input, 50);
  if (!value) return "0";
  const percent = value.endsWith("%");
  const parsed = Number(value.replace("%", "").replace(",", "."));
  if (!Number.isFinite(parsed)) return null;
  const rate = !percent && parsed > 0 && parsed <= 1 ? parsed * 100 : parsed;
  if (rate < 0 || rate > 100) return null;
  return String(rate);
}

export function validateProductMappings(
  sourceColumns: string[],
  mappings: ProductImportMapping[],
) {
  const sources = new Set(sourceColumns);
  const targets = new Set<ProductImportTargetField>();
  for (const mapping of mappings) {
    if (!sources.has(mapping.sourceColumn)) throw new Error("Cột nguồn không tồn tại.");
    if (targets.has(mapping.targetField)) throw new Error("Một trường CRM chỉ được ánh xạ một lần.");
    targets.add(mapping.targetField);
  }
  for (const field of requiredFields) {
    if (!targets.has(field)) throw new Error(`Thiếu ánh xạ bắt buộc: ${field}.`);
  }
}

export async function dryRunProductImport({
  context,
  rows,
  mappings,
  locale,
  strategy,
  canCreateBrand,
  canCreateCategory,
}: {
  context: ActiveTenantContext;
  rows: Array<Pick<ProductImportRow, "id" | "rowNumber" | "rawData">>;
  mappings: ProductImportMapping[];
  locale: "vi-VN" | "en-US";
  strategy: string;
  canCreateBrand: boolean;
  canCreateCategory: boolean;
}) {
  validateProductMappings(Object.keys(rows[0]?.rawData ?? {}), mappings);
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const [productsResult, brandsResult, categoriesResult, unitsResult] = await Promise.all([
    supabase.from("products").select("id,sku,barcode,part_number,name,brand_id")
      .eq("organization_id", context.organizationId).is("deleted_at", null).limit(20_000),
    supabase.from("brands").select("id,name").eq("organization_id", context.organizationId)
      .is("deleted_at", null).limit(5_000),
    supabase.from("product_categories").select("id,name").eq("organization_id", context.organizationId)
      .is("deleted_at", null).limit(5_000),
    supabase.from("units_of_measure").select("id,name,code").eq("organization_id", context.organizationId)
      .eq("is_active", true).limit(1_000),
  ]);
  const error = productsResult.error ?? brandsResult.error ?? categoriesResult.error ?? unitsResult.error;
  if (error) throw new Error(error.message);
  const products = productsResult.data ?? [];
  const bySku = new Map(products.map((item) => [normalizeSku(item.sku), item]));
  const byBarcode = new Map(products.flatMap((item) => item.barcode ? [[clean(item.barcode), item] as const] : []));
  const byPart = new Map(products.flatMap((item) => item.part_number ? [[clean(item.part_number).toUpperCase(), item] as const] : []));
  const normalizeName = (value: unknown) =>
    clean(value).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const brandNames = new Set((brandsResult.data ?? []).map((item) => normalizeName(item.name)));
  const categoryNames = new Set((categoriesResult.data ?? []).map((item) => normalizeName(item.name)));
  const unitNames = new Set((unitsResult.data ?? []).flatMap((item) => [normalizeName(item.name), normalizeName(item.code)]));
  const seenSku = new Set<string>();

  let validRows = 0;
  let invalidRows = 0;
  let duplicateRows = 0;
  let warningRows = 0;
  let newRows = 0;
  let updateRows = 0;
  let skippedRows = 0;
  const resultRows = rows.map((row) => {
    const mapped = Object.fromEntries(
      mappings.map((mapping) => [mapping.targetField, row.rawData[mapping.sourceColumn]]),
    ) as Record<ProductImportTargetField, unknown>;
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    for (const [source, value] of Object.entries(row.rawData)) {
      if (value && typeof value === "object" && "formula" in value) {
        errors.push(issue("formula_not_allowed", "Không chấp nhận công thức spreadsheet.", row.rowNumber, source));
      }
    }
    const sku = normalizeSku(mapped.sku);
    const name = clean(mapped.name, 240);
    if (!sku) errors.push(issue("missing_required_value", "SKU là bắt buộc.", row.rowNumber, "sku"));
    if (!name) errors.push(issue("missing_required_value", "Tên sản phẩm là bắt buộc.", row.rowNumber, "name"));
    if (seenSku.has(sku)) errors.push(issue("duplicate_in_file", "SKU bị lặp trong tệp.", row.rowNumber, "sku"));
    seenSku.add(sku);
    const salePrice = parseImportDecimal(mapped.salePrice, locale) ?? (clean(mapped.salePrice) ? null : "0");
    const costPrice = parseImportDecimal(mapped.costPrice, locale);
    if (salePrice === null || Number(salePrice) < 0) {
      errors.push(issue("invalid_price", "Giá bán không hợp lệ hoặc đang âm.", row.rowNumber, "salePrice"));
    }
    if (clean(mapped.costPrice) && (costPrice === null || Number(costPrice) < 0)) {
      errors.push(issue("invalid_price", "Giá vốn không hợp lệ hoặc đang âm.", row.rowNumber, "costPrice"));
    }
    if (salePrice && costPrice && Number(salePrice) < Number(costPrice)) {
      warnings.push(issue("price_below_cost", "Giá bán thấp hơn giá vốn.", row.rowNumber, "salePrice", "warning"));
    }
    const vatRate = parseImportTaxRate(mapped.vatRate);
    if (vatRate === null) errors.push(issue("invalid_tax_rate", "Thuế suất không hợp lệ.", row.rowNumber, "vatRate"));
    const statusAliases: Record<string, string> = {
      active: "active", "đang kinh doanh": "active", inactive: "inactive",
      "tạm ngưng": "inactive", discontinued: "discontinued", "ngừng kinh doanh": "discontinued",
    };
    const rawStatus = normalizeName(mapped.businessStatus);
    const businessStatus = rawStatus ? statusAliases[rawStatus] : "active";
    if (!businessStatus) errors.push(issue("invalid_status", "Trạng thái kinh doanh không hợp lệ.", row.rowNumber, "businessStatus"));
    const brandName = clean(mapped.brandName, 160);
    const categoryName = clean(mapped.categoryName, 160);
    const unitName = clean(mapped.unitName, 100);
    if (brandName && !brandNames.has(normalizeName(brandName)) && !canCreateBrand) {
      errors.push(issue("unknown_brand", "Hãng chưa tồn tại và bạn không có quyền tạo.", row.rowNumber, "brandName"));
    } else if (brandName && !brandNames.has(normalizeName(brandName))) {
      warnings.push(issue("unknown_brand", "Hãng mới sẽ được tạo khi xác nhận.", row.rowNumber, "brandName", "warning"));
    }
    if (categoryName && !categoryNames.has(normalizeName(categoryName)) && !canCreateCategory) {
      errors.push(issue("unknown_category", "Danh mục chưa tồn tại và bạn không có quyền tạo.", row.rowNumber, "categoryName"));
    } else if (categoryName && !categoryNames.has(normalizeName(categoryName))) {
      warnings.push(issue("unknown_category", "Danh mục mới sẽ được tạo khi xác nhận.", row.rowNumber, "categoryName", "warning"));
    }
    if (unitName && !unitNames.has(normalizeName(unitName))) {
      warnings.push(issue("unknown_unit", "Không tìm thấy đơn vị tính; trường này sẽ để trống.", row.rowNumber, "unitName", "warning"));
    }
    const existing = bySku.get(sku);
    const barcodeMatch = clean(mapped.barcode) ? byBarcode.get(clean(mapped.barcode)) : undefined;
    const partMatch = clean(mapped.partNumber) ? byPart.get(clean(mapped.partNumber).toUpperCase()) : undefined;
    if (!existing && (barcodeMatch || partMatch)) {
      warnings.push(issue("duplicate_sku", "Barcode hoặc part number trùng một sản phẩm khác; cần kiểm tra.", row.rowNumber, "sku", "warning"));
    }
    if (existing) {
      if (strategy === "create_only") {
        errors.push(issue("existing_sku", "SKU đã tồn tại; chiến lược hiện tại chỉ tạo mới.", row.rowNumber, "sku"));
      } else if (strategy === "skip_existing") skippedRows += 1;
      else updateRows += 1;
    } else newRows += 1;
    let status = errors.length ? "invalid" : existing ? "duplicate" : "valid";
    if (existing && strategy === "skip_existing" && !errors.length) status = "duplicate";
    if (status === "invalid") invalidRows += 1;
    else if (status === "duplicate") duplicateRows += 1;
    else validRows += 1;
    if (warnings.length) warningRows += 1;
    let specifications: Record<string, unknown> = {};
    const specText = clean(mapped.specifications);
    if (specText) {
      try {
        const parsed: unknown = JSON.parse(specText);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) specifications = parsed as Record<string, unknown>;
        else throw new Error();
      } catch {
        specifications = { raw: specText };
        warnings.push(issue("invalid_type", "Thông số được lưu dưới dạng nội dung thô.", row.rowNumber, "specifications", "warning"));
      }
    }
    return {
      ...row,
      normalizedData: {
        sku, name, trade_name: clean(mapped.tradeName, 240), english_name: clean(mapped.englishName, 240),
        brand_name: brandName, category_name: categoryName, unit_name: unitName,
        product_type: clean(mapped.productType, 100), description: clean(mapped.description),
        packaging: clean(mapped.packaging, 240), barcode: clean(mapped.barcode, 120),
        model: clean(mapped.model, 120), part_number: clean(mapped.partNumber, 120),
        origin: clean(mapped.origin, 160), storage_conditions: clean(mapped.storageConditions, 500),
        shelf_life_days: clean(mapped.shelfLifeDays, 20), lead_time_days: clean(mapped.leadTimeDays, 20),
        cost_price: costPrice, sale_price: salePrice, currency_code: clean(mapped.currencyCode, 3).toUpperCase() || context.currencyCode,
        vat_rate: vatRate, business_status: businessStatus,
        specifications: {
          ...specifications,
          ...(clean(mapped.englishName, 240) ? { english_name: clean(mapped.englishName, 240) } : {}),
          ...(clean(mapped.model, 120) ? { model: clean(mapped.model, 120) } : {}),
          ...(clean(mapped.origin, 160) ? { origin: clean(mapped.origin, 160) } : {}),
          ...(clean(mapped.tags, 1_000)
            ? { tags: clean(mapped.tags, 1_000).split(/[,;]/).map((tag) => tag.trim()).filter(Boolean) }
            : {}),
        },
        sales_notes: clean(mapped.salesNotes, 5_000), tags: clean(mapped.tags, 1_000),
      },
      status,
      errors,
      warnings,
      matchedEntityId: existing?.id ?? barcodeMatch?.id ?? partMatch?.id ?? null,
      importedEntityId: null,
    };
  });
  return {
    rows: resultRows,
    totalRows: rows.length,
    validRows,
    invalidRows,
    duplicateRows,
    warningRows,
    summary: {
      validatedAt: new Date().toISOString(),
      locale,
      strategy,
      newRows,
      updateRows,
      skippedRows,
      issueCount: resultRows.reduce((count, row) => count + row.errors.length + row.warnings.length, 0),
    },
  };
}
