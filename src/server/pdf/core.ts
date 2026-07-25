import { rgb, type PDFFont, type PDFPage } from "pdf-lib";

export const PDF_COLORS = {
  ink: rgb(0.09, 0.18, 0.29),
  muted: rgb(0.39, 0.47, 0.58),
  border: rgb(0.84, 0.88, 0.92),
  soft: rgb(0.96, 0.97, 0.99),
  teal: rgb(0.06, 0.46, 0.43),
  tealSoft: rgb(0.91, 0.97, 0.96),
  indigo: rgb(0.28, 0.35, 0.95),
  indigoDark: rgb(0.14, 0.2, 0.66),
  indigoSoft: rgb(0.94, 0.95, 1),
  white: rgb(1, 1, 1),
};

export function pdfText(value: unknown) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/đ/gu, "d")
    .replace(/Đ/gu, "D")
    .replace(/[^\x20-\x7E]/gu, "?");
}

export function wrapPdfText(
  font: PDFFont,
  value: unknown,
  size: number,
  maxWidth: number,
) {
  const paragraphs = String(value ?? "")
    .split(/\r?\n/u)
    .map((paragraph) => pdfText(paragraph));
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/u).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word;
        continue;
      }

      let fragment = "";
      for (const character of word) {
        const next = `${fragment}${character}`;
        if (fragment && font.widthOfTextAtSize(next, size) > maxWidth) {
          lines.push(fragment);
          fragment = character;
        } else {
          fragment = next;
        }
      }
      current = fragment;
    }
    if (current) lines.push(current);
  }

  return lines.length ? lines : [""];
}

export function drawWrappedPdfText({
  page,
  font,
  value,
  x,
  y,
  size,
  maxWidth,
  lineHeight = size * 1.3,
  color = PDF_COLORS.ink,
  maxLines,
}: {
  page: PDFPage;
  font: PDFFont;
  value: unknown;
  x: number;
  y: number;
  size: number;
  maxWidth: number;
  lineHeight?: number;
  color?: ReturnType<typeof rgb>;
  maxLines?: number;
}) {
  const wrapped = wrapPdfText(font, value, size, maxWidth);
  const lines = maxLines ? wrapped.slice(0, maxLines) : wrapped;
  if (maxLines && wrapped.length > maxLines && lines.length) {
    const last = lines.length - 1;
    let text = lines[last];
    while (
      text.length > 1 &&
      font.widthOfTextAtSize(`${text}...`, size) > maxWidth
    ) {
      text = text.slice(0, -1);
    }
    lines[last] = `${text}...`;
  }

  lines.forEach((line, index) => {
    page.drawText(line, {
      x,
      y: y - index * lineHeight,
      size,
      font,
      color,
    });
  });

  return {
    lines,
    nextY: y - lines.length * lineHeight,
    height: lines.length * lineHeight,
  };
}

export function drawRightAlignedText({
  page,
  font,
  value,
  right,
  y,
  size,
  color = PDF_COLORS.ink,
}: {
  page: PDFPage;
  font: PDFFont;
  value: unknown;
  right: number;
  y: number;
  size: number;
  color?: ReturnType<typeof rgb>;
}) {
  const text = pdfText(value);
  page.drawText(text, {
    x: Math.max(0, right - font.widthOfTextAtSize(text, size)),
    y,
    size,
    font,
    color,
  });
}
