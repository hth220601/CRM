import type {
  TaxLookupCompany,
  TaxLookupProvider,
  TaxLookupResult,
} from "./types";

function text(
  record: Record<string, unknown>,
  ...keys: string[]
): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function responseRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const root = value as Record<string, unknown>;
  const nested = root.data;
  return nested && typeof nested === "object" && !Array.isArray(nested)
    ? (nested as Record<string, unknown>)
    : root;
}

export function mapHttpJsonCompany(
  value: unknown,
  fallbackTaxCode: string,
): TaxLookupCompany | null {
  const record = responseRecord(value);
  if (!record) return null;
  const name = text(
    record,
    "name",
    "company_name",
    "companyName",
    "legal_name",
  );
  if (!name) return null;
  return Object.freeze({
    address: text(record, "address", "registered_address", "registeredAddress"),
    countryCode: text(record, "country_code", "countryCode") ?? "VN",
    district: text(record, "district"),
    email: text(record, "email"),
    establishedAt: text(
      record,
      "established_at",
      "establishedAt",
      "registration_date",
    ),
    industry: text(record, "industry", "main_business"),
    legalRepresentative: text(
      record,
      "legal_representative",
      "legalRepresentative",
      "representative",
    ),
    name,
    phone: text(record, "phone", "telephone"),
    postalCode: text(record, "postal_code", "postalCode"),
    province: text(record, "province", "city"),
    representativeTitle: text(
      record,
      "representative_title",
      "representativeTitle",
    ),
    shortName: text(record, "short_name", "shortName", "abbreviation"),
    status: text(record, "status", "business_status", "businessStatus"),
    taxCode:
      text(record, "tax_code", "taxCode", "tax_id", "taxId") ??
      fallbackTaxCode,
    tradingName: text(record, "trading_name", "tradingName"),
    ward: text(record, "ward"),
    website: text(record, "website", "url"),
  });
}

export function createDisabledTaxLookupProvider(): TaxLookupProvider {
  return {
    providerName: "disabled",
    async healthCheck() {
      return false;
    },
    async lookup(): Promise<TaxLookupResult> {
      return {
        company: null,
        message:
          "Dịch vụ tra cứu chưa được cấu hình. Bạn có thể tiếp tục nhập thủ công.",
        provider: "disabled",
        referenceId: null,
        status: "unavailable",
      };
    },
  };
}

export function createHttpJsonTaxLookupProvider({
  apiKey,
  apiUrl,
}: {
  apiKey?: string;
  apiUrl: string;
}): TaxLookupProvider {
  const requestUrl = (taxCode: string) =>
    apiUrl.includes("{taxCode}")
      ? apiUrl.replace("{taxCode}", encodeURIComponent(taxCode))
      : `${apiUrl}${apiUrl.includes("?") ? "&" : "?"}taxCode=${encodeURIComponent(taxCode)}`;

  return {
    providerName: "http_json",
    async healthCheck() {
      return true;
    },
    async lookup(taxCode, signal) {
      const response = await fetch(requestUrl(taxCode), {
        cache: "no-store",
        headers: {
          accept: "application/json",
          ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        },
        signal,
      });
      if (response.status === 404) {
        return {
          company: null,
          message:
            "Không tìm thấy thông tin doanh nghiệp. Bạn có thể tiếp tục nhập thủ công.",
          provider: "http_json",
          referenceId: null,
          status: "not_found",
        };
      }
      if (!response.ok) {
        throw new Error(`tax lookup provider returned ${response.status}`);
      }
      const payload = (await response.json()) as unknown;
      const company = mapHttpJsonCompany(payload, taxCode);
      if (!company) {
        return {
          company: null,
          message:
            "Dữ liệu trả về chưa đầy đủ. Bạn có thể tiếp tục nhập thủ công.",
          provider: "http_json",
          referenceId: null,
          status: "not_found",
        };
      }
      const root = responseRecord(payload);
      return {
        company,
        message: "Đã tìm thấy thông tin doanh nghiệp.",
        provider: "http_json",
        referenceId: root ? text(root, "reference_id", "referenceId", "id") : null,
        status: "found",
      };
    },
  };
}
