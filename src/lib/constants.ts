export const APP_NAME = "BioCRM";
export const APP_DESCRIPTION =
  "CRM B2B đa doanh nghiệp cho đội ngũ kinh doanh, vận hành và tài chính.";

export const DEFAULT_LOCALE = "vi-VN";
export const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";
export const DEFAULT_CURRENCY = "VND";
export const DEFAULT_DATE_FORMAT = "dd/MM/yyyy";

export const CUSTOMER_PAGE_SIZE = 25;
export const MAX_IMPORT_ROWS = 10_000;
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export const SUPPORTED_UPLOAD_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  "bat",
  "cmd",
  "com",
  "dll",
  "exe",
  "hta",
  "jar",
  "js",
  "msi",
  "ps1",
  "scr",
  "sh",
  "vbs",
]);
