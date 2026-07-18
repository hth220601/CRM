import sanitizeHtml from "sanitize-html";
import {
  BLOCKED_UPLOAD_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  SUPPORTED_UPLOAD_MIME_TYPES,
} from "@/src/lib/constants";

const SAFE_RICH_TEXT_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "br",
    "strong",
    "em",
    "u",
    "s",
    "blockquote",
    "ul",
    "ol",
    "li",
    "h2",
    "h3",
    "h4",
    "a",
    "code",
    "pre",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: {},
  allowProtocolRelative: false,
  enforceHtmlBoundary: true,
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", {
      rel: "noopener noreferrer nofollow",
      target: "_blank",
    }),
  },
};

export function sanitizeRichText(value: string) {
  return sanitizeHtml(value, SAFE_RICH_TEXT_OPTIONS).trim();
}

export function sanitizePlainText(value: string, maximumLength = 10_000) {
  return sanitizeHtml(value, {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximumLength);
}

function extensionOf(fileName: string) {
  const match = /\.([a-z0-9]+)$/i.exec(fileName);
  return match?.[1]?.toLowerCase() ?? "";
}

function startsWith(bytes: Uint8Array, signature: number[]) {
  return signature.every((byte, index) => bytes[index] === byte);
}

function hasExpectedMagicBytes(mimeType: string, bytes: Uint8Array) {
  switch (mimeType) {
    case "application/pdf":
      return startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    case "image/png":
      return startsWith(bytes, [
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
    case "image/jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "image/webp":
      return (
        startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
    case "text/csv":
    case "text/plain":
      return !bytes.slice(0, 512).includes(0);
    default:
      return false;
  }
}

export type FileValidationResult =
  | {
      ok: true;
      extension: string;
      mimeType: string;
      safeFileName: string;
    }
  | { ok: false; error: string };

const EXTENSIONS_BY_MIME_TYPE: Readonly<Record<string, readonly string[]>> = {
  "application/pdf": ["pdf"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    "docx",
  ],
  "text/csv": ["csv"],
  "text/plain": ["txt"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
};

export function validateUploadMetadata(
  file: Pick<File, "name" | "size" | "type">,
  maximumBytes = MAX_UPLOAD_BYTES,
): FileValidationResult {
  if (file.size <= 0) return { ok: false, error: "Tệp rỗng." };
  if (file.size > maximumBytes) {
    return {
      ok: false,
      error: `Tệp vượt quá giới hạn ${Math.floor(maximumBytes / 1024 / 1024)} MB.`,
    };
  }

  const extension = extensionOf(file.name);
  if (!extension || BLOCKED_UPLOAD_EXTENSIONS.has(extension)) {
    return { ok: false, error: "Định dạng tệp không được phép." };
  }

  if (!SUPPORTED_UPLOAD_MIME_TYPES.has(file.type)) {
    return { ok: false, error: "MIME type của tệp không được phép." };
  }

  if (!EXTENSIONS_BY_MIME_TYPE[file.type]?.includes(extension)) {
    return {
      ok: false,
      error: "Phần mở rộng tệp không khớp với MIME type đã khai báo.",
    };
  }

  const baseName =
    file.name
      .replace(/\.[^.]+$/, "")
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}._ -]+/gu, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "file";

  return {
    ok: true,
    extension,
    mimeType: file.type,
    safeFileName: `${baseName}.${extension}`,
  };
}

export async function validateUploadedFile(
  file: File,
  maximumBytes = MAX_UPLOAD_BYTES,
): Promise<FileValidationResult> {
  const metadata = validateUploadMetadata(file, maximumBytes);
  if (!metadata.ok) return metadata;

  const bytes = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  if (!hasExpectedMagicBytes(file.type, bytes)) {
    return {
      ok: false,
      error: "Nội dung tệp không khớp với định dạng đã khai báo.",
    };
  }
  return metadata;
}

export function neutralizeSpreadsheetFormula(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
