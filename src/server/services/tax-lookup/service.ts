import { getServerEnvironment } from "@/src/lib/env";
import { parseTaxCode } from "@/src/lib/tax-code";
import {
  createDisabledTaxLookupProvider,
  createHttpJsonTaxLookupProvider,
} from "./provider";
import type { TaxLookupProvider, TaxLookupResult } from "./types";

export class TaxLookupService {
  constructor(
    private readonly provider: TaxLookupProvider,
    private readonly timeoutMs: number,
  ) {}

  get providerName() {
    return this.provider.providerName;
  }

  getProviderHealth() {
    return this.provider.healthCheck();
  }

  async lookupByTaxCode(value: string): Promise<TaxLookupResult> {
    const parsed = parseTaxCode(value);
    if (!parsed.isValid || parsed.type === "empty") {
      return {
        company: null,
        message:
          "Mã số thuế phải gồm 10 chữ số hoặc 13 chữ số đối với đơn vị phụ thuộc.",
        provider: this.provider.providerName,
        referenceId: null,
        status: "invalid",
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.provider.lookup(
        parsed.displayValue,
        controller.signal,
      );
    } catch {
      return {
        company: null,
        message:
          "Dịch vụ tra cứu tạm thời không khả dụng. Bạn có thể tiếp tục nhập thủ công.",
        provider: this.provider.providerName,
        referenceId: null,
        status: "unavailable",
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function createTaxLookupService() {
  const environment = getServerEnvironment();
  const provider =
    environment.TAX_LOOKUP_PROVIDER === "http_json" &&
    environment.TAX_LOOKUP_API_URL
      ? createHttpJsonTaxLookupProvider({
          apiKey: environment.TAX_LOOKUP_API_KEY,
          apiUrl: environment.TAX_LOOKUP_API_URL,
        })
      : createDisabledTaxLookupProvider();
  return new TaxLookupService(provider, environment.TAX_LOOKUP_TIMEOUT_MS);
}
