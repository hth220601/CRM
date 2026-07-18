import { describe, expect, it } from "vitest";
import {
  sanitizeRichText,
  validateUploadMetadata,
  validateUploadedFile,
} from "@/src/lib/security/content";

describe("rich text sanitization", () => {
  it("removes executable markup while preserving safe formatting", () => {
    const sanitized = sanitizeRichText(
      '<p>Hợp đồng <strong>số 01</strong></p><script>alert(1)</script><a href="javascript:alert(2)">Mở</a>',
    );

    expect(sanitized).toContain("<strong>số 01</strong>");
    expect(sanitized).not.toContain("<script");
    expect(sanitized).not.toContain("javascript:");
  });
});

describe("file upload validation", () => {
  it("rejects mismatched extensions before issuing an upload token", () => {
    const result = validateUploadMetadata({
      name: "hop-dong.exe.pdf.exe",
      type: "application/pdf",
      size: 100,
    });

    expect(result.ok).toBe(false);
  });

  it("rejects a declared PDF without a PDF signature", async () => {
    const file = new File(["not a pdf"], "hop-dong.pdf", {
      type: "application/pdf",
    });

    await expect(validateUploadedFile(file)).resolves.toMatchObject({
      ok: false,
    });
  });

  it("accepts a PDF with a valid signature and sanitizes its name", async () => {
    const file = new File(
      [new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])],
      "Hợp đồng #01.pdf",
      { type: "application/pdf" },
    );

    await expect(validateUploadedFile(file)).resolves.toEqual({
      ok: true,
      extension: "pdf",
      mimeType: "application/pdf",
      safeFileName: "Hợp đồng -01.pdf",
    });
  });
});
