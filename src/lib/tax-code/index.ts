const VIETNAM_PRIMARY_TAX_CODE_LENGTH = 10;
const VIETNAM_BRANCH_TAX_CODE_LENGTH = 13;

export type TaxCodeType = "branch" | "empty" | "invalid" | "primary";

export interface ParsedTaxCode {
  readonly branchSuffix: string | null;
  readonly displayValue: string;
  readonly isValid: boolean;
  readonly normalizedValue: string;
  readonly primaryTaxCode: string | null;
  readonly type: TaxCodeType;
}

function normalizedInput(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-")
    .replace(/\s+/g, "");
}

/**
 * Parses Vietnamese tax codes without discarding the branch relationship.
 * A primary tax code has 10 digits; a branch code has 13 digits and is
 * displayed canonically as `0123456789-001`.
 */
export function parseTaxCode(
  value: string | null | undefined,
): ParsedTaxCode {
  const input = normalizedInput(value ?? "");
  if (!input) {
    return Object.freeze({
      branchSuffix: null,
      displayValue: "",
      isValid: true,
      normalizedValue: "",
      primaryTaxCode: null,
      type: "empty" as const,
    });
  }

  const hasInvalidCharacters = /[^\d-]/.test(input);
  const normalizedValue = input.replace(/\D/g, "");
  const isPrimary =
    !hasInvalidCharacters &&
    normalizedValue.length === VIETNAM_PRIMARY_TAX_CODE_LENGTH;
  const isBranch =
    !hasInvalidCharacters &&
    normalizedValue.length === VIETNAM_BRANCH_TAX_CODE_LENGTH;

  if (!isPrimary && !isBranch) {
    return Object.freeze({
      branchSuffix: null,
      displayValue: input,
      isValid: false,
      normalizedValue,
      primaryTaxCode:
        normalizedValue.length >= VIETNAM_PRIMARY_TAX_CODE_LENGTH
          ? normalizedValue.slice(0, VIETNAM_PRIMARY_TAX_CODE_LENGTH)
          : null,
      type: "invalid" as const,
    });
  }

  const primaryTaxCode = normalizedValue.slice(
    0,
    VIETNAM_PRIMARY_TAX_CODE_LENGTH,
  );
  const branchSuffix = isBranch
    ? normalizedValue.slice(VIETNAM_PRIMARY_TAX_CODE_LENGTH)
    : null;

  return Object.freeze({
    branchSuffix,
    displayValue: branchSuffix
      ? `${primaryTaxCode}-${branchSuffix}`
      : primaryTaxCode,
    isValid: true,
    normalizedValue,
    primaryTaxCode,
    type: branchSuffix ? ("branch" as const) : ("primary" as const),
  });
}

export function normalizeTaxCode(
  value: string | null | undefined,
): string {
  return parseTaxCode(value).normalizedValue;
}

export function taxCodeValidationMessage(
  value: string | null | undefined,
): string | null {
  const parsed = parseTaxCode(value);
  if (parsed.type === "empty") return null;
  return parsed.isValid
    ? null
    : "Mã số thuế phải gồm 10 chữ số hoặc 13 chữ số đối với đơn vị phụ thuộc.";
}
