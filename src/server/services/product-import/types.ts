import type { ImportIssue } from "@/src/lib/import";

export type ProductImportTargetField =
  | "sku"
  | "name"
  | "tradeName"
  | "englishName"
  | "brandName"
  | "categoryName"
  | "productType"
  | "description"
  | "packaging"
  | "unitName"
  | "barcode"
  | "model"
  | "partNumber"
  | "origin"
  | "storageConditions"
  | "shelfLifeDays"
  | "leadTimeDays"
  | "costPrice"
  | "salePrice"
  | "currencyCode"
  | "vatRate"
  | "businessStatus"
  | "specifications"
  | "salesNotes"
  | "tags";

export interface ProductImportMapping {
  sourceColumn: string;
  targetField: ProductImportTargetField;
}

export interface ProductSourceSheet {
  name: string;
  headers: string[];
  rows: Array<{ rowNumber: number; rawData: Record<string, unknown> }>;
  suggestedMappings: Array<{
    sourceColumn: string;
    targetField: ProductImportTargetField | null;
  }>;
}

export interface ProductImportRow {
  id: string;
  rowNumber: number;
  rawData: Record<string, unknown>;
  normalizedData: Record<string, unknown> | null;
  status: string;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  matchedEntityId: string | null;
  importedEntityId: string | null;
}

export interface ProductImportRecord {
  id: string;
  fileName: string;
  fileHash: string | null;
  sheetName: string | null;
  availableSheets: Array<{ name: string; rowCount: number }>;
  status: string;
  strategy: string;
  progress: number;
  processedRows: number;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  warningRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  committedRows: number;
  dryRunSummary: Record<string, unknown>;
  rollbackReason: string | null;
  startedAt: string;
  completedAt: string | null;
  sourceColumns: string[];
  mappings: Array<{
    id: string;
    sourceColumn: string;
    targetField: ProductImportTargetField;
  }>;
  rows: ProductImportRow[];
}
