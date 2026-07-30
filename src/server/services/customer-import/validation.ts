import {
  normalizeComparableText,
  normalizeEmail,
  normalizePhone,
  normalizeTaxCode,
} from "@/src/lib/duplicates";
import {
  validateCustomerImportRow,
  type CustomerImportData,
  type ImportIssue,
} from "@/src/lib/import";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import type {
  CustomerImportRowRecord,
  ImportDatabaseCandidate,
  ImportDryRunResult,
  ImportMapping,
  ValidatedMappedRow,
} from "./types";

const TARGET_FIELDS = new Set([
  "customerCode",
  "customerName",
  "shortName",
  "customerType",
  "taxCode",
  "email",
  "phone",
  "website",
  "industry",
  "source",
  "status",
  "estimatedRevenue",
  "employeeCount",
  "billingAddress",
  "shippingAddress",
  "country",
  "province",
  "district",
  "ward",
  "postalCode",
  "tags",
  "notes",
  "ownerMembershipId",
]);

export function validateMappings(
  sourceColumns: readonly string[],
  mappings: readonly ImportMapping[],
) {
  const sourceSet = new Set(sourceColumns);
  const seenSources = new Set<string>();
  const seenTargets = new Set<string>();
  for (const mapping of mappings) {
    if (
      !sourceSet.has(mapping.sourceColumn) ||
      !TARGET_FIELDS.has(mapping.targetField)
    ) {
      throw new Error("Ánh xạ cột không hợp lệ.");
    }
    if (
      seenSources.has(mapping.sourceColumn) ||
      seenTargets.has(mapping.targetField)
    ) {
      throw new Error("Mỗi cột nguồn và trường đích chỉ được ánh xạ một lần.");
    }
    seenSources.add(mapping.sourceColumn);
    seenTargets.add(mapping.targetField);
  }
  if (!seenTargets.has("customerName")) {
    throw new Error("Phải ánh xạ trường Tên khách hàng.");
  }
}

function mappedInput(
  rawData: Record<string, unknown>,
  mappings: readonly ImportMapping[],
) {
  return Object.fromEntries(
    mappings.map((mapping) => [
      mapping.targetField,
      rawData[mapping.sourceColumn],
    ]),
  );
}

function validateMappedRows(
  rows: readonly CustomerImportRowRecord[],
  mappings: readonly ImportMapping[],
): ValidatedMappedRow[] {
  const seenKeys = new Map<string, number>();
  return rows.map((row) => {
    const result = validateCustomerImportRow(
      mappedInput(row.rawData, mappings),
      row.rowNumber,
    );
    const allIssues = [...result.issues];
    if (result.valid && result.data) {
      const keys = [
        result.data.taxCode ? `tax:${result.data.taxCode}` : "",
        result.data.email ? `email:${result.data.email}` : "",
        result.data.phone ? `phone:${result.data.phone}` : "",
      ].filter(Boolean);
      const duplicate = keys
        .map((key) => ({ key, rowNumber: seenKeys.get(key) }))
        .find((entry) => entry.rowNumber !== undefined);
      if (duplicate) {
        allIssues.push({
          code: "duplicate_in_file",
          severity: "error",
          row: row.rowNumber,
          message: `Dòng trùng dữ liệu định danh với dòng ${duplicate.rowNumber}.`,
        });
      } else {
        for (const key of keys) seenKeys.set(key, row.rowNumber);
      }
    }
    return {
      rowNumber: row.rowNumber,
      data:
        !allIssues.some((issue) => issue.severity === "error") && result.valid
          ? (result.data ?? null)
          : null,
      errors: allIssues.filter((issue) => issue.severity === "error"),
      warnings: allIssues.filter((issue) => issue.severity === "warning"),
    };
  });
}

interface ImportMetadata {
  customerTypes: Array<{
    id: string;
    key: string;
    name: string;
    taxCodeSubject: "business" | "individual";
  }>;
  sources: Array<{ id: string; key: string; name: string }>;
  tags: Array<{ id: string; name: string }>;
  membershipIds: Set<string>;
  taxCodePolicy: {
    requireForBusiness: boolean;
    requireForIndividual: boolean;
  };
}

async function loadImportMetadata(
  organizationId: string,
): Promise<ImportMetadata> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const [
    typesResult,
    sourcesResult,
    tagsResult,
    membershipsResult,
    settingsResult,
  ] =
    await Promise.all([
      supabase
        .from("customer_types")
        .select("id, key, name, tax_code_subject")
        .eq("organization_id", organizationId)
        .eq("is_active", true)
        .is("deleted_at", null),
      supabase
        .from("customer_sources")
        .select("id, key, name")
        .eq("organization_id", organizationId)
        .eq("is_active", true)
        .is("deleted_at", null),
      supabase
        .from("tags")
        .select("id, name")
        .eq("organization_id", organizationId)
        .is("deleted_at", null),
      supabase
        .from("memberships")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("status", "active"),
      supabase
        .from("organization_settings")
        .select(
          "require_tax_code_for_business_customer, require_tax_code_for_individual_customer",
        )
        .eq("organization_id", organizationId)
        .single(),
    ]);
  const error =
    typesResult.error ||
    sourcesResult.error ||
    tagsResult.error ||
    membershipsResult.error ||
    settingsResult.error;
  if (error) throw new Error(`Không thể tải danh mục import: ${error.message}`);
  return {
    customerTypes: (typesResult.data ?? []).map((row) => ({
      id: row.id as string,
      key: row.key as string,
      name: row.name as string,
      taxCodeSubject:
        row.tax_code_subject === "individual" ? "individual" : "business",
    })),
    sources: (sourcesResult.data ?? []) as Array<{
      id: string;
      key: string;
      name: string;
    }>,
    tags: (tagsResult.data ?? []) as Array<{ id: string; name: string }>,
    membershipIds: new Set(
      (membershipsResult.data ?? []).map((row) => row.id as string),
    ),
    taxCodePolicy: {
      requireForBusiness:
        settingsResult.data?.require_tax_code_for_business_customer !== false,
      requireForIndividual:
        settingsResult.data?.require_tax_code_for_individual_customer === true,
    },
  };
}

function extendedCell(
  value: unknown,
  row: number,
  column: string,
  maximum: number,
  issues: ImportIssue[],
) {
  if (value === null || value === undefined || value === "") return "";
  if (
    typeof value === "object" &&
    value !== null &&
    "formula" in value
  ) {
    issues.push({
      code: "formula_not_allowed",
      severity: "error",
      row,
      column,
      message: "Không chấp nhận công thức trong tệp import.",
    });
    return "";
  }
  if (
    typeof value !== "string" &&
    typeof value !== "number" &&
    typeof value !== "boolean" &&
    typeof value !== "bigint"
  ) {
    issues.push({
      code: "invalid_type",
      severity: "error",
      row,
      column,
      message: "Kiểu dữ liệu của ô không được hỗ trợ.",
    });
    return "";
  }
  const result = String(value).trim();
  if (result.length > maximum) {
    issues.push({
      code: "max_length",
      severity: "error",
      row,
      column,
      message: `Giá trị vượt quá ${maximum} ký tự.`,
    });
  }
  return result;
}

function findCatalogId(
  value: string,
  catalog: Array<{ id: string; key: string; name: string }>,
) {
  const normalized = normalizeComparableText(value);
  return catalog.find(
    (item) =>
      normalizeComparableText(item.key) === normalized ||
      normalizeComparableText(item.name) === normalized,
  )?.id;
}

function extendedNormalization(
  rawData: Record<string, unknown>,
  mappings: readonly ImportMapping[],
  metadata: ImportMetadata,
  defaultOwnerMembershipId: string,
  rowNumber: number,
) {
  const input = mappedInput(rawData, mappings);
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const read = (key: string, maximum: number) =>
    extendedCell(input[key], rowNumber, key, maximum, errors);

  const shortName = read("shortName", 120);
  const customerType = read("customerType", 160);
  const industry = read("industry", 120);
  const source = read("source", 160);
  const status = read("status", 40) || "prospect";
  const estimatedRevenue = read("estimatedRevenue", 30) || "0";
  const employeeCount = read("employeeCount", 20);
  const billingAddress = read("billingAddress", 500);
  const shippingAddress = read("shippingAddress", 500);
  const country = read("country", 100);
  const province = read("province", 100);
  const district = read("district", 100);
  const ward = read("ward", 100);
  const postalCode = read("postalCode", 20);
  const tags = read("tags", 1_000);
  const notes = read("notes", 10_000);
  const requestedOwner = read("ownerMembershipId", 36);

  if (!["prospect", "active", "inactive"].includes(status)) {
    errors.push({
      code: "invalid_type",
      severity: "error",
      row: rowNumber,
      column: "status",
      message: "Trạng thái phải là prospect, active hoặc inactive.",
    });
  }
  if (!/^\d{1,16}(?:\.\d{1,4})?$/.test(estimatedRevenue)) {
    errors.push({
      code: "invalid_type",
      severity: "error",
      row: rowNumber,
      column: "estimatedRevenue",
      message: "Doanh thu dự kiến không hợp lệ.",
    });
  }
  if (
    employeeCount &&
    (!/^\d+$/.test(employeeCount) || Number(employeeCount) > 10_000_000)
  ) {
    errors.push({
      code: "invalid_type",
      severity: "error",
      row: rowNumber,
      column: "employeeCount",
      message: "Số nhân viên không hợp lệ.",
    });
  }

  const customerTypeId = customerType
    ? findCatalogId(customerType, metadata.customerTypes)
    : undefined;
  if (customerType && !customerTypeId) {
    errors.push({
      code: "invalid_type",
      severity: "error",
      row: rowNumber,
      column: "customerType",
      message: `Loại khách hàng "${customerType}" không tồn tại trong workspace.`,
    });
  }
  const customerTypeRecord = metadata.customerTypes.find(
    (item) => item.id === customerTypeId,
  );
  const taxCodeSubject =
    customerTypeRecord?.taxCodeSubject === "individual"
      ? "individual"
      : "business";
  const taxCodeRequired =
    taxCodeSubject === "individual"
      ? metadata.taxCodePolicy.requireForIndividual
      : metadata.taxCodePolicy.requireForBusiness;
  const rawTaxCode =
    typeof input.taxCode === "string" || typeof input.taxCode === "number"
      ? String(input.taxCode).trim()
      : "";
  if (taxCodeRequired && !normalizeTaxCode(rawTaxCode)) {
    errors.push({
      code: "missing_required_value",
      severity: "error",
      row: rowNumber,
      column: "taxCode",
      message: "Vui lòng nhập mã số thuế của khách hàng.",
    });
  }
  const sourceId = source
    ? findCatalogId(source, metadata.sources)
    : undefined;
  if (source && !sourceId) {
    errors.push({
      code: "invalid_type",
      severity: "error",
      row: rowNumber,
      column: "source",
      message: `Nguồn "${source}" không tồn tại trong workspace.`,
    });
  }

  let ownerMembershipId = defaultOwnerMembershipId;
  if (requestedOwner) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        requestedOwner,
      ) ||
      !metadata.membershipIds.has(requestedOwner)
    ) {
      errors.push({
        code: "invalid_type",
        severity: "error",
        row: rowNumber,
        column: "ownerMembershipId",
        message: "Mã người phụ trách không thuộc thành viên đang hoạt động.",
      });
    } else {
      ownerMembershipId = requestedOwner;
    }
  }

  let countryCode = "VN";
  if (country) {
    const normalizedCountry = normalizeComparableText(country);
    if (["vn", "viet nam", "vietnam"].includes(normalizedCountry)) {
      countryCode = "VN";
    } else if (/^[a-z]{2}$/i.test(country)) {
      countryCode = country.toUpperCase();
    } else {
      errors.push({
        code: "invalid_type",
        severity: "error",
        row: rowNumber,
        column: "country",
        message: "Quốc gia phải là mã ISO hai ký tự (ví dụ VN).",
      });
    }
  }

  const tagByName = new Map(
    metadata.tags.map((tag) => [normalizeComparableText(tag.name), tag]),
  );
  const tagIds: string[] = [];
  if (tags) {
    const requestedTags = [
      ...new Set(
        tags
          .split(/[;,]/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      ),
    ].slice(0, 50);
    for (const tagName of requestedTags) {
      const tag = tagByName.get(normalizeComparableText(tagName));
      if (tag) {
        tagIds.push(tag.id);
      } else {
        warnings.push({
          code: "unknown_header",
          severity: "warning",
          row: rowNumber,
          column: "tags",
          message: `Thẻ "${tagName}" chưa tồn tại và sẽ được bỏ qua.`,
        });
      }
    }
  }

  return {
    errors,
    warnings,
    data: {
      short_name: shortName || null,
      customer_type_id: customerTypeId ?? null,
      industry: industry || null,
      source_id: sourceId ?? null,
      status,
      estimated_revenue: estimatedRevenue,
      company_size: employeeCount || null,
      notes: notes || null,
      country_code: countryCode,
      province: province || null,
      district: district || null,
      ward: ward || null,
      postal_code: postalCode || null,
      owner_membership_id: ownerMembershipId,
      tag_ids: tagIds,
      ...(billingAddress
        ? {
            billing_address: {
              line1: billingAddress,
              ward: ward || null,
              district: district || null,
              province: province || null,
              postal_code: postalCode || null,
              country_code: countryCode,
            },
          }
        : {}),
      ...(shippingAddress
        ? {
            shipping_address_id: crypto.randomUUID(),
            shipping_address: {
              line1: shippingAddress,
              ward: ward || null,
              district: district || null,
              province: province || null,
              postal_code: postalCode || null,
              country_code: countryCode,
            },
          }
        : {}),
    },
  };
}

function chunks<T>(values: readonly T[], size = 100): T[][] {
  const output: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    output.push(values.slice(index, index + size));
  }
  return output;
}

async function findDatabaseDuplicates(
  organizationId: string,
  rows: readonly CustomerImportData[],
) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");

  const candidates = new Map<string, ImportDatabaseCandidate>();
  const queries = [
    {
      column: "normalized_tax_id",
      values: rows.flatMap((row) =>
        row.taxCode ? [normalizeTaxCode(row.taxCode)] : [],
      ),
    },
    {
      column: "normalized_email",
      values: rows.flatMap((row) =>
        row.email ? [normalizeEmail(row.email)] : [],
      ),
    },
    {
      column: "normalized_phone",
      values: rows.flatMap((row) =>
        row.phone ? [normalizePhone(row.phone)] : [],
      ),
    },
  ];

  for (const query of queries) {
    for (const values of chunks([...new Set(query.values.filter(Boolean))])) {
      if (values.length === 0) continue;
      const { data, error } = await supabase
        .from("customers")
        .select("id, code, name, tax_id, email, phone")
        .eq("organization_id", organizationId)
        .is("deleted_at", null)
        .in(query.column, values);
      if (error) {
        throw new Error(`Không thể đối soát dữ liệu trùng: ${error.message}`);
      }
      for (const row of data ?? []) {
        candidates.set(row.id as string, {
          id: row.id as string,
          code: row.code as string,
          name: row.name as string,
          taxId: (row.tax_id as string | null) ?? null,
          email: (row.email as string | null) ?? null,
          phone: (row.phone as string | null) ?? null,
        });
      }
    }
  }
  return [...candidates.values()];
}

function matchedCandidate(
  row: CustomerImportData,
  candidates: readonly ImportDatabaseCandidate[],
) {
  const taxCode = row.taxCode ? normalizeTaxCode(row.taxCode) : "";
  const email = row.email ? normalizeEmail(row.email) : "";
  const phone = row.phone ? normalizePhone(row.phone) : "";
  return candidates.find(
    (candidate) =>
      (taxCode &&
        candidate.taxId &&
        normalizeTaxCode(candidate.taxId) === taxCode) ||
      (email &&
        candidate.email &&
        normalizeEmail(candidate.email) === email) ||
      (phone &&
        candidate.phone &&
        normalizePhone(candidate.phone) === phone),
  );
}

export async function dryRunCustomerImport({
  organizationId,
  ownerMembershipId,
  rows,
  mappings,
}: {
  organizationId: string;
  ownerMembershipId: string;
  rows: readonly CustomerImportRowRecord[];
  mappings: readonly ImportMapping[];
}): Promise<ImportDryRunResult> {
  if (rows.length === 0) throw new Error("Import không có dòng dữ liệu.");
  validateMappings(Object.keys(rows[0].rawData), mappings);
  const validated = validateMappedRows(rows, mappings);
  const metadata = await loadImportMetadata(organizationId);
  const validData = validated.flatMap((row) => (row.data ? [row.data] : []));
  const candidates = await findDatabaseDuplicates(organizationId, validData);
  const validatedByNumber = new Map(
    validated.map((row) => [row.rowNumber, row]),
  );

  const dryRunRows = rows.map((row) => {
    const validation = validatedByNumber.get(row.rowNumber)!;
    const extended = extendedNormalization(
      row.rawData,
      mappings,
      metadata,
      ownerMembershipId,
      row.rowNumber,
    );
    const candidate = validation.data
      ? matchedCandidate(validation.data, candidates)
      : undefined;
    const duplicateWarning: ImportIssue[] = candidate
      ? [
          {
            code: "duplicate_in_file",
            severity: "warning",
            row: row.rowNumber,
            message: `Có thể trùng ${candidate.code} · ${candidate.name}.`,
          },
        ]
      : [];
    const normalizedData =
      validation.data && extended.errors.length === 0
      ? {
          code: validation.data.customerCode ?? null,
          name: validation.data.customerName,
          tax_id: validation.data.taxCode ?? null,
          email: validation.data.email ?? null,
          phone: validation.data.phone ?? null,
          website: validation.data.website ?? null,
          ...extended.data,
        }
      : null;
    return {
      id: rows.find((item) => item.rowNumber === row.rowNumber)!.id,
      rowNumber: row.rowNumber,
      rawData: row.rawData,
      normalizedData,
      status: validation.errors.length || extended.errors.length
        ? ("invalid" as const)
        : candidate
          ? ("duplicate" as const)
          : ("valid" as const),
      errors: [...validation.errors, ...extended.errors],
      warnings: [
        ...validation.warnings,
        ...extended.warnings,
        ...duplicateWarning,
      ],
      matchedEntityId: candidate?.id ?? null,
    };
  });

  return {
    rows: dryRunRows,
    totalRows: dryRunRows.length,
    validRows: dryRunRows.filter((row) => row.status === "valid").length,
    invalidRows: dryRunRows.filter((row) => row.status === "invalid").length,
    duplicateRows: dryRunRows.filter((row) => row.status === "duplicate").length,
    summary: {
      validatedAt: new Date().toISOString(),
      mappings: [...mappings],
      issueCount: dryRunRows.reduce(
        (total, row) => total + row.errors.length + row.warnings.length,
        0,
      ),
    },
  };
}
