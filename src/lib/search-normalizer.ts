import {
  normalizeEmail,
  normalizePhone,
  normalizeTaxCode,
} from "@/src/lib/duplicates";

export interface NormalizedSearchQuery {
  compact: string;
  email: string;
  phone: string;
  taxCode: string;
  text: string;
  tokens: readonly string[];
}

export function normalizeSearchText(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[Đđ]/g, "d")
    .replace(/\p{M}+/gu, "")
    .normalize("NFKC")
    .toLocaleLowerCase("vi")
    .replace(/[‐‑‒–—−﹣－]/g, "-")
    .replace(/[^\p{L}\p{N}@.+-]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizeSearchQuery(value: string): NormalizedSearchQuery {
  const text = normalizeSearchText(value);
  return Object.freeze({
    compact: text.replace(/[^a-z0-9]+/g, ""),
    email: value.includes("@") ? normalizeEmail(value) : "",
    phone: normalizePhone(value),
    taxCode: normalizeTaxCode(value),
    text,
    tokens: Object.freeze(text.split(" ").filter(Boolean)),
  });
}
