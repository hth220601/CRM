import { describe, expect, it } from "vitest";

import {
  createDisabledTaxLookupProvider,
  mapHttpJsonCompany,
} from "@/src/server/services/tax-lookup/provider";
import { TaxLookupService } from "@/src/server/services/tax-lookup/service";
import type { TaxLookupProvider } from "@/src/server/services/tax-lookup/types";

describe("tax lookup provider mapping", () => {
  it("maps common provider field names without retaining the raw payload", () => {
    expect(
      mapHttpJsonCompany(
        {
          data: {
            company_name: "Công ty TNHH Bio Việt Nam",
            tax_id: "0101234567",
            registered_address: "Hà Nội",
            representative: "Nguyễn Văn A",
          },
        },
        "0101234567",
      ),
    ).toMatchObject({
      address: "Hà Nội",
      legalRepresentative: "Nguyễn Văn A",
      name: "Công ty TNHH Bio Việt Nam",
      taxCode: "0101234567",
    });
  });

  it("rejects a provider payload without a company name", () => {
    expect(mapHttpJsonCompany({ tax_id: "0101234567" }, "0101234567")).toBeNull();
  });
});

describe("TaxLookupService", () => {
  it("returns a successful result from an injected provider", async () => {
    const provider: TaxLookupProvider = {
      providerName: "mock",
      async healthCheck() {
        return true;
      },
      async lookup(taxCode) {
        return {
          company: {
            address: null,
            countryCode: "VN",
            district: null,
            email: null,
            establishedAt: null,
            industry: null,
            legalRepresentative: null,
            name: "BioCRM",
            phone: null,
            postalCode: null,
            province: null,
            representativeTitle: null,
            shortName: null,
            status: "active",
            taxCode,
            tradingName: null,
            ward: null,
            website: null,
          },
          message: "found",
          provider: "mock",
          referenceId: "ref-1",
          status: "found",
        };
      },
    };
    const result = await new TaxLookupService(provider, 100).lookupByTaxCode(
      "0101234567",
    );
    expect(result).toMatchObject({
      provider: "mock",
      referenceId: "ref-1",
      status: "found",
    });
  });

  it("falls back to manual entry when the provider is disabled", async () => {
    const result = await new TaxLookupService(
      createDisabledTaxLookupProvider(),
      100,
    ).lookupByTaxCode("0101234567");
    expect(result).toMatchObject({
      company: null,
      provider: "disabled",
      status: "unavailable",
    });
  });

  it("returns unavailable when the provider exceeds its timeout", async () => {
    const provider: TaxLookupProvider = {
      providerName: "slow-mock",
      async healthCheck() {
        return true;
      },
      async lookup(_taxCode, signal) {
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        });
        throw new Error("unreachable");
      },
    };
    const result = await new TaxLookupService(provider, 5).lookupByTaxCode(
      "0101234567",
    );
    expect(result).toMatchObject({
      company: null,
      provider: "slow-mock",
      status: "unavailable",
    });
  });

  it("does not call the provider for an invalid tax code", async () => {
    let called = false;
    const provider: TaxLookupProvider = {
      providerName: "mock",
      async healthCheck() {
        return true;
      },
      async lookup() {
        called = true;
        throw new Error("must not run");
      },
    };
    const result = await new TaxLookupService(provider, 100).lookupByTaxCode(
      "123",
    );
    expect(result.status).toBe("invalid");
    expect(called).toBe(false);
  });
});
