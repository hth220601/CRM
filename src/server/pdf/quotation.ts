import { PDFDocument, StandardFonts } from "pdf-lib";
import type { QuotationDetail } from "@/src/server/queries/quotations";
import {
  PDF_COLORS,
  drawRightAlignedText,
  drawWrappedPdfText,
  pdfText,
  wrapPdfText,
} from "@/src/server/pdf/core";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 36;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const COLUMN_WIDTHS = [28, 190, 52, 88, 72, 93];

function value(source: Record<string, unknown>, key: string) {
  const result = source[key];
  return typeof result === "string" || typeof result === "number"
    ? String(result)
    : "";
}

function money(amount: string, currency: string) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(amount) || 0);
}

function documentDate(input: string | null) {
  if (!input) return "Khong gioi han";
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(input);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime())
    ? pdfText(input)
    : new Intl.DateTimeFormat("en-GB").format(parsed);
}

export async function renderQuotationPdf(quote: QuotationDetail) {
  const version = quote.currentVersion;
  if (!version) throw new Error("Bao gia chua co phien ban hien hanh.");

  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const sellerName = value(version.seller, "name") || "BioCRM";
  const customerName =
    value(version.customer, "name") || quote.customerName || "Khach hang";
  const pages: ReturnType<typeof document.addPage>[] = [];

  document.setTitle(`Bao gia ${pdfText(quote.number)}`);
  document.setAuthor(pdfText(sellerName));
  document.setSubject(`Bao gia cho ${pdfText(customerName)}`);
  document.setCreator("BioCRM");

  const addPage = (continuation = false) => {
    const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(page);
    page.drawText(pdfText(sellerName), {
      x: MARGIN,
      y: PAGE_HEIGHT - 52,
      size: continuation ? 13 : 19,
      font: bold,
      color: PDF_COLORS.teal,
    });
    drawRightAlignedText({
      page,
      font: bold,
      value: continuation ? "BAO GIA - TIEP THEO" : "BAO GIA",
      right: PAGE_WIDTH - MARGIN,
      y: PAGE_HEIGHT - 52,
      size: continuation ? 12 : 16,
      color: PDF_COLORS.ink,
    });
    page.drawLine({
      start: { x: MARGIN, y: PAGE_HEIGHT - 66 },
      end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - 66 },
      thickness: 1.5,
      color: PDF_COLORS.teal,
    });
    return page;
  };

  const drawTableHeader = (
    page: ReturnType<typeof document.addPage>,
    y: number,
  ) => {
    const height = 25;
    page.drawRectangle({
      x: MARGIN,
      y: y - height,
      width: CONTENT_WIDTH,
      height,
      color: PDF_COLORS.tealSoft,
      borderColor: PDF_COLORS.border,
      borderWidth: 0.7,
    });
    const labels = ["#", "Hang hoa", "SL", "Don gia", "Chiet khau", "Thanh tien"];
    let x = MARGIN;
    labels.forEach((label, index) => {
      const width = COLUMN_WIDTHS[index];
      if (index >= 2) {
        drawRightAlignedText({
          page,
          font: bold,
          value: label,
          right: x + width - 5,
          y: y - 16,
          size: 7.5,
          color: PDF_COLORS.teal,
        });
      } else {
        page.drawText(label, {
          x: x + 5,
          y: y - 16,
          size: 7.5,
          font: bold,
          color: PDF_COLORS.teal,
        });
      }
      x += width;
    });
    return y - height;
  };

  let page = addPage();
  let y = PAGE_HEIGHT - 86;

  page.drawText(pdfText(value(version.seller, "address")), {
    x: MARGIN,
    y,
    size: 8,
    font: regular,
    color: PDF_COLORS.muted,
  });
  drawRightAlignedText({
    page,
    font: regular,
    value: `So: ${quote.number} / V${version.versionNumber}`,
    right: PAGE_WIDTH - MARGIN,
    y,
    size: 9,
  });
  y -= 14;
  page.drawText(
    pdfText(
      [value(version.seller, "phone"), value(version.seller, "email")]
        .filter(Boolean)
        .join(" | "),
    ),
    {
      x: MARGIN,
      y,
      size: 8,
      font: regular,
      color: PDF_COLORS.muted,
    },
  );
  drawRightAlignedText({
    page,
    font: regular,
    value: `Ngay: ${documentDate(version.issueDate)}`,
    right: PAGE_WIDTH - MARGIN,
    y,
    size: 8,
    color: PDF_COLORS.muted,
  });
  y -= 14;
  drawRightAlignedText({
    page,
    font: regular,
    value: `Hieu luc den: ${documentDate(version.validUntil)} | ${version.currencyCode}`,
    right: PAGE_WIDTH - MARGIN,
    y,
    size: 8,
    color: PDF_COLORS.muted,
  });
  y -= 30;

  const partyGap = 12;
  const partyWidth = (CONTENT_WIDTH - partyGap) / 2;
  const partyHeight = 88;
  const drawParty = (
    x: number,
    title: string,
    lines: Array<string | null>,
  ) => {
    page.drawRectangle({
      x,
      y: y - partyHeight,
      width: partyWidth,
      height: partyHeight,
      color: PDF_COLORS.soft,
      borderColor: PDF_COLORS.border,
      borderWidth: 0.7,
    });
    page.drawText(pdfText(title).toUpperCase(), {
      x: x + 10,
      y: y - 17,
      size: 7.5,
      font: bold,
      color: PDF_COLORS.teal,
    });
    let textY = y - 33;
    lines.filter(Boolean).slice(0, 4).forEach((line, index) => {
      const font = index === 0 ? bold : regular;
      const wrapped = wrapPdfText(font, line, 8, partyWidth - 20).slice(0, 1);
      page.drawText(wrapped[0] ?? "", {
        x: x + 10,
        y: textY,
        size: 8,
        font,
        color: index === 0 ? PDF_COLORS.ink : PDF_COLORS.muted,
      });
      textY -= 14;
    });
  };
  drawParty(MARGIN, "Ben ban", [
    sellerName,
    `MST: ${value(version.seller, "tax_id") || "-"}`,
    value(version.seller, "address"),
    value(version.seller, "email"),
  ]);
  drawParty(MARGIN + partyWidth + partyGap, "Khach hang", [
    customerName,
    `MST: ${value(version.customer, "tax_id") || "-"}`,
    `Lien he: ${value(version.contact, "full_name") || "-"}`,
    value(version.contact, "email"),
  ]);
  y -= partyHeight + 18;
  y = drawTableHeader(page, y);

  for (const item of version.items) {
    const nameLines = wrapPdfText(regular, item.name, 8, COLUMN_WIDTHS[1] - 10);
    const rowHeight = Math.max(30, Math.min(58, nameLines.length * 10 + 18));
    if (y - rowHeight < 145) {
      page = addPage(true);
      y = drawTableHeader(page, PAGE_HEIGHT - 86);
    }

    page.drawRectangle({
      x: MARGIN,
      y: y - rowHeight,
      width: CONTENT_WIDTH,
      height: rowHeight,
      borderColor: PDF_COLORS.border,
      borderWidth: 0.5,
    });
    let x = MARGIN;
    page.drawText(String(item.lineNumber), {
      x: x + 7,
      y: y - 16,
      size: 8,
      font: regular,
      color: PDF_COLORS.ink,
    });
    x += COLUMN_WIDTHS[0];
    drawWrappedPdfText({
      page,
      font: regular,
      value: item.name,
      x: x + 5,
      y: y - 14,
      size: 8,
      maxWidth: COLUMN_WIDTHS[1] - 10,
      lineHeight: 10,
      maxLines: 4,
    });
    page.drawText(pdfText([item.sku, item.unit].filter(Boolean).join(" | ")), {
      x: x + 5,
      y: y - rowHeight + 7,
      size: 6.5,
      font: regular,
      color: PDF_COLORS.muted,
    });
    x += COLUMN_WIDTHS[1];
    const numeric = [
      item.quantity,
      money(item.unitPrice, version.currencyCode),
      money(item.discountAmount, version.currencyCode),
      money(item.grossAmount, version.currencyCode),
    ];
    numeric.forEach((text, index) => {
      const width = COLUMN_WIDTHS[index + 2];
      drawRightAlignedText({
        page,
        font: index === numeric.length - 1 ? bold : regular,
        value: text,
        right: x + width - 5,
        y: y - 16,
        size: 7.5,
      });
      x += width;
    });
    y -= rowHeight;
  }

  if (y < 210) {
    page = addPage(true);
    y = PAGE_HEIGHT - 92;
  }

  const totalsX = PAGE_WIDTH - MARGIN - 250;
  const totalRows: Array<[string, string, boolean?]> = [
    ["Tam tinh", money(version.subtotal, version.currencyCode)],
    ["Chiet khau", `-${money(version.discountTotal, version.currencyCode)}`],
    ["Thue", money(version.taxTotal, version.currencyCode)],
    ["Van chuyen", money(version.shippingAmount, version.currencyCode)],
    [
      "TONG CONG",
      `${money(version.grandTotal, version.currencyCode)} ${version.currencyCode}`,
      true,
    ],
  ];
  y -= 16;
  for (const [label, amount, grand] of totalRows) {
    if (grand) {
      page.drawLine({
        start: { x: totalsX, y: y + 7 },
        end: { x: PAGE_WIDTH - MARGIN, y: y + 7 },
        thickness: 1.2,
        color: PDF_COLORS.teal,
      });
    }
    page.drawText(label, {
      x: totalsX,
      y,
      size: grand ? 10 : 8,
      font: grand ? bold : regular,
      color: grand ? PDF_COLORS.teal : PDF_COLORS.ink,
    });
    drawRightAlignedText({
      page,
      font: grand ? bold : regular,
      value: amount,
      right: PAGE_WIDTH - MARGIN,
      y,
      size: grand ? 10 : 8,
      color: grand ? PDF_COLORS.teal : PDF_COLORS.ink,
    });
    y -= grand ? 20 : 16;
  }

  const terms = [
    `Dieu khoan thanh toan: ${version.paymentTerms ?? "Theo thoa thuan"}`,
    `Dieu khoan giao hang: ${version.deliveryTerms ?? "Theo thoa thuan"}`,
    version.notes ? `Ghi chu: ${version.notes}` : "",
  ].filter(Boolean);
  const termLines = terms.flatMap((line) =>
    wrapPdfText(regular, line, 8, CONTENT_WIDTH - 20),
  );
  const termsHeight = Math.max(48, termLines.length * 11 + 20);
  if (y - termsHeight < 48) {
    page = addPage(true);
    y = PAGE_HEIGHT - 92;
  }
  page.drawRectangle({
    x: MARGIN,
    y: y - termsHeight,
    width: CONTENT_WIDTH,
    height: termsHeight,
    color: PDF_COLORS.soft,
  });
  drawWrappedPdfText({
    page,
    font: regular,
    value: terms.join("\n"),
    x: MARGIN + 10,
    y: y - 17,
    size: 8,
    maxWidth: CONTENT_WIDTH - 20,
    lineHeight: 11,
  });

  pages.forEach((pdfPage, index) => {
    pdfPage.drawText("Tai lieu duoc tao tu BioCRM", {
      x: MARGIN,
      y: 22,
      size: 7,
      font: regular,
      color: PDF_COLORS.muted,
    });
    drawRightAlignedText({
      page: pdfPage,
      font: regular,
      value: `Trang ${index + 1}/${pages.length}`,
      right: PAGE_WIDTH - MARGIN,
      y: 22,
      size: 7,
      color: PDF_COLORS.muted,
    });
  });

  return document.save();
}
