import type {
  CustomerImportData,
  ImportIssue,
} from "@/src/lib/import";

export type CustomerImportTargetField =
  | "customerCode"
  | "customerName"
  | "shortName"
  | "customerType"
  | "taxCode"
  | "email"
  | "phone"
  | "website"
  | "industry"
  | "source"
  | "status"
  | "estimatedRevenue"
  | "employeeCount"
  | "billingAddress"
  | "shippingAddress"
  | "country"
  | "province"
  | "district"
  | "ward"
  | "postalCode"
  | "tags"
  | "notes"
  | "ownerMembershipId";

export interface ParsedImportFile {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: Array<{
    rowNumber: number;
    rawData: Record<string, unknown>;
  }>;
  suggestedMappings: Array<{
    sourceColumn: string;
    targetField: CustomerImportTargetField | null;
  }>;
  headerIssues: ImportIssue[];
}

export interface ImportMapping {
  sourceColumn: string;
  targetField: CustomerImportTargetField;
}

export interface ImportDryRunRow {
  id: string;
  rowNumber: number;
  rawData: Record<string, unknown>;
  normalizedData: Record<string, unknown> | null;
  status: "valid" | "invalid" | "duplicate";
  errors: ImportIssue[];
  warnings: ImportIssue[];
  matchedEntityId: string | null;
}

export interface ImportDryRunResult {
  rows: ImportDryRunRow[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  summary: {
    validatedAt: string;
    mappings: ImportMapping[];
    issueCount: number;
  };
}

export interface ImportDatabaseCandidate {
  id: string;
  code: string;
  name: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
}

export interface CustomerImportRowRecord {
  id: string;
  rowNumber: number;
  rawData: Record<string, unknown>;
}

export interface ValidatedMappedRow {
  rowNumber: number;
  data: CustomerImportData | null;
  errors: ImportIssue[];
  warnings: ImportIssue[];
}
