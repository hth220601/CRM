export interface DuplicateCustomer {
  readonly address?: string | null;
  readonly name?: string | null;
  readonly shortName?: string | null;
  readonly taxCode?: string | null;
  readonly tradingName?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly website?: string | null;
}

export type DuplicateConfidence = "exact" | "likely" | "none" | "possible";

export interface DuplicateScore {
  readonly score: number;
  readonly confidence: DuplicateConfidence;
  readonly matchedFields: readonly string[];
  readonly conflictingFields: readonly string[];
  readonly nameSimilarity: number;
}

function optionalNormalized(
  value: string | null | undefined,
  normalizer: (input: string) => string,
): string {
  return value ? normalizer(value) : "";
}

export function foldVietnameseText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[Đđ]/g, "d")
    .replace(/\p{M}+/gu, "");
}

export function normalizeComparableText(value: string): string {
  return foldVietnameseText(value)
    .normalize("NFKC")
    .toLocaleLowerCase("vi")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizeCustomerName(value: string): string {
  return normalizeComparableText(value);
}

export function normalizeEmail(value: string): string {
  return value.trim().normalize("NFKC").toLowerCase();
}

export function normalizePhone(value: string): string {
  let digits = value.normalize("NFKC").replace(/\D/g, "");
  if (digits.startsWith("0084")) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith("84") && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

export { normalizeTaxCode };

export function normalizeWebsite(value: string): string {
  const trimmed = value.trim().normalize("NFKC");
  if (!trimmed) return "";

  try {
    const url = new URL(
      /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    return url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  } catch {
    return trimmed
      .toLowerCase()
      .replace(/^[a-z][a-z\d+.-]*:\/\//i, "")
      .replace(/^www\./, "")
      .split(/[/?#]/, 1)[0]
      .replace(/\.$/, "");
  }
}

function bigrams(value: string): Map<string, number> {
  const compact = value.replace(/\s+/g, " ");
  const result = new Map<string, number>();
  if (compact.length < 2) {
    if (compact) result.set(compact, 1);
    return result;
  }

  for (let index = 0; index < compact.length - 1; index += 1) {
    const gram = compact.slice(index, index + 2);
    result.set(gram, (result.get(gram) ?? 0) + 1);
  }
  return result;
}

export function duplicateTextSimilarity(left: string, right: string): number {
  const normalizedLeft = normalizeComparableText(left);
  const normalizedRight = normalizeComparableText(right);
  if (!normalizedLeft || !normalizedRight) return 0;
  if (normalizedLeft === normalizedRight) return 100;

  const leftBigrams = bigrams(normalizedLeft);
  const rightBigrams = bigrams(normalizedRight);
  let overlap = 0;
  let leftCount = 0;
  let rightCount = 0;

  for (const count of leftBigrams.values()) leftCount += count;
  for (const count of rightBigrams.values()) rightCount += count;
  for (const [gram, count] of leftBigrams) {
    overlap += Math.min(count, rightBigrams.get(gram) ?? 0);
  }

  return Math.floor((2 * overlap * 100) / (leftCount + rightCount));
}

export function customerDuplicateKeys(customer: DuplicateCustomer): readonly string[] {
  const keys: string[] = [];
  const taxCode = optionalNormalized(customer.taxCode, normalizeTaxCode);
  const email = optionalNormalized(customer.email, normalizeEmail);
  const phone = optionalNormalized(customer.phone, normalizePhone);
  const website = optionalNormalized(customer.website, normalizeWebsite);
  const name = optionalNormalized(customer.name, normalizeCustomerName);

  if (taxCode) keys.push(`tax:${taxCode}`);
  if (email) keys.push(`email:${email}`);
  if (phone) keys.push(`phone:${phone}`);
  if (website) keys.push(`website:${website}`);
  if (name) keys.push(`name:${name}`);

  return Object.freeze(keys);
}

export function scoreCustomerDuplicate(
  left: DuplicateCustomer,
  right: DuplicateCustomer,
): DuplicateScore {
  const matchedFields: string[] = [];
  const conflictingFields: string[] = [];
  let score = 0;

  const normalizedLeft = {
    taxCode: optionalNormalized(left.taxCode, normalizeTaxCode),
    email: optionalNormalized(left.email, normalizeEmail),
    phone: optionalNormalized(left.phone, normalizePhone),
    website: optionalNormalized(left.website, normalizeWebsite),
  };
  const normalizedRight = {
    taxCode: optionalNormalized(right.taxCode, normalizeTaxCode),
    email: optionalNormalized(right.email, normalizeEmail),
    phone: optionalNormalized(right.phone, normalizePhone),
    website: optionalNormalized(right.website, normalizeWebsite),
  };

  const leftPrimaryTaxCode =
    normalizedLeft.taxCode.length === 10 || normalizedLeft.taxCode.length === 13
      ? normalizedLeft.taxCode.slice(0, 10)
      : "";
  const rightPrimaryTaxCode =
    normalizedRight.taxCode.length === 10 ||
    normalizedRight.taxCode.length === 13
      ? normalizedRight.taxCode.slice(0, 10)
      : "";

  const compareIdentifier = (
    field: keyof typeof normalizedLeft,
    weight: number,
  ): void => {
    const leftValue = normalizedLeft[field];
    const rightValue = normalizedRight[field];
    if (!leftValue || !rightValue) return;
    if (leftValue === rightValue) {
      score += weight;
      matchedFields.push(field);
    } else if (
      field === "taxCode" &&
      leftPrimaryTaxCode &&
      leftPrimaryTaxCode === rightPrimaryTaxCode
    ) {
      score += 45;
      matchedFields.push("primaryTaxCode");
    } else if (field === "taxCode") {
      conflictingFields.push(field);
    }
  };

  compareIdentifier("taxCode", 55);
  compareIdentifier("email", 35);
  compareIdentifier("phone", 25);
  compareIdentifier("website", 15);

  const nameSimilarity =
    left.name && right.name ? duplicateTextSimilarity(left.name, right.name) : 0;
  if (nameSimilarity === 100) {
    score += 30;
    matchedFields.push("name");
  } else if (nameSimilarity >= 85) {
    score += 25;
    matchedFields.push("name");
  } else if (nameSimilarity >= 70) {
    score += 15;
  } else if (nameSimilarity >= 50) {
    score += 8;
  }

  const shortNameSimilarity =
    left.shortName && right.shortName
      ? duplicateTextSimilarity(left.shortName, right.shortName)
      : 0;
  if (shortNameSimilarity === 100) {
    score += 15;
    matchedFields.push("shortName");
  }

  const tradingNameSimilarity =
    left.tradingName && right.tradingName
      ? duplicateTextSimilarity(left.tradingName, right.tradingName)
      : 0;
  if (tradingNameSimilarity >= 85) {
    score += tradingNameSimilarity === 100 ? 20 : 15;
    matchedFields.push("tradingName");
  }

  const addressSimilarity =
    left.address && right.address
      ? duplicateTextSimilarity(left.address, right.address)
      : 0;
  if (addressSimilarity >= 80) {
    score += addressSimilarity === 100 ? 15 : 10;
    matchedFields.push("address");
  }

  const hasTaxConflict = conflictingFields.includes("taxCode");
  score = Math.min(score, hasTaxConflict ? 44 : 100);

  let confidence: DuplicateConfidence = "none";
  if (hasTaxConflict) confidence = score >= 30 ? "possible" : "none";
  else if (
    score >= 90 ||
    (matchedFields.includes("taxCode") && nameSimilarity >= 80)
  ) {
    confidence = "exact";
  } else if (score >= 65) confidence = "likely";
  else if (score >= 30) confidence = "possible";

  return Object.freeze({
    score,
    confidence,
    matchedFields: Object.freeze(matchedFields),
    conflictingFields: Object.freeze(conflictingFields),
    nameSimilarity,
  });
}
import { normalizeTaxCode } from "@/src/lib/tax-code";
