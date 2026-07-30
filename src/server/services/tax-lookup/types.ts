export type TaxLookupStatus =
  | "found"
  | "invalid"
  | "not_found"
  | "unavailable";

export interface TaxLookupCompany {
  readonly address: string | null;
  readonly countryCode: string | null;
  readonly district: string | null;
  readonly email: string | null;
  readonly establishedAt: string | null;
  readonly industry: string | null;
  readonly legalRepresentative: string | null;
  readonly name: string;
  readonly phone: string | null;
  readonly postalCode: string | null;
  readonly province: string | null;
  readonly representativeTitle: string | null;
  readonly shortName: string | null;
  readonly status: string | null;
  readonly taxCode: string;
  readonly tradingName: string | null;
  readonly ward: string | null;
  readonly website: string | null;
}

export interface TaxLookupResult {
  readonly company: TaxLookupCompany | null;
  readonly fromCache?: boolean;
  readonly message: string;
  readonly provider: string;
  readonly referenceId: string | null;
  readonly status: TaxLookupStatus;
}

export interface TaxLookupProvider {
  readonly providerName: string;
  healthCheck(): Promise<boolean>;
  lookup(taxCode: string, signal: AbortSignal): Promise<TaxLookupResult>;
}
