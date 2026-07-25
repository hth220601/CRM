import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { sanitizeSpreadsheetCell } from "@/src/lib/import";
import type { ReportCenterData } from "@/src/server/queries/reports";
import {
  PDF_COLORS,
  drawRightAlignedText,
  drawWrappedPdfText,
  pdfText,
  wrapPdfText,
} from "@/src/server/pdf/core";

export interface ReportExportContext {
  organizationName: string;
  generatedBy: string;
  generatedAt: Date;
}

interface ExportRow {
  section: string;
  label: string;
  count: number | string;
  amount: number | string;
  secondary: number | string;
  tertiary: number | string;
  rate: number | string;
}

const HEADERS = ["Nhóm báo cáo", "Nhãn", "Số lượng", "Giá trị", "Giá trị phụ", "Giá trị bổ sung", "Tỷ lệ (%)"];

export function buildReportExportRows(data: ReportCenterData): ExportRow[] {
  const rows: ExportRow[] = [
    { section: "Tổng quan", label: "Đơn hàng", count: data.summary.orders, amount: data.summary.orderValue, secondary: "", tertiary: "", rate: "" },
    { section: "Tổng quan", label: "Doanh thu ghi nhận", count: "", amount: data.summary.recognizedRevenue, secondary: data.summary.collected, tertiary: data.summary.receivable, rate: "" },
    { section: "Tổng quan", label: "Pipeline", count: "", amount: data.summary.pipeline, secondary: data.summary.weightedForecast, tertiary: "", rate: data.summary.conversionRate },
    { section: "Tổng quan", label: "Báo giá chấp nhận", count: "", amount: "", secondary: "", tertiary: "", rate: data.summary.quoteAcceptanceRate },
    { section: "Khách hàng", label: "Khách hàng mới", count: data.summary.newCustomers, amount: "", secondary: "", tertiary: "", rate: "" },
    { section: "Khách hàng", label: "Khách mua lại", count: data.summary.repeatCustomers, amount: "", secondary: "", tertiary: "", rate: "" },
    { section: "Khách hàng", label: "Thiếu tương tác", count: data.summary.inactiveCustomers, amount: "", secondary: "", tertiary: "", rate: "" },
  ];
  for (const item of data.dimensionRows) rows.push({ section: "Phân tích", label: item.label, count: item.orders, amount: item.amount, secondary: "", tertiary: "", rate: data.summary.orderValue ? item.amount * 100 / data.summary.orderValue : 0 });
  for (const item of data.pipeline) rows.push({ section: "Pipeline", label: item.label, count: item.count, amount: item.amount, secondary: item.weighted, tertiary: "", rate: item.amount ? item.weighted * 100 / item.amount : 0 });
  for (const item of data.lostReasons) rows.push({ section: "Lý do thất bại", label: item.label, count: item.count, amount: item.amount, secondary: "", tertiary: "", rate: "" });
  for (const item of data.activities) rows.push({ section: "Hoạt động", label: item.label, count: item.completed, amount: item.open, secondary: item.overdue, tertiary: "", rate: "" });
  for (const item of data.receivables) rows.push({ section: "Tuổi nợ", label: item.key, count: item.count, amount: item.amount, secondary: "", tertiary: "", rate: "" });
  for (const item of data.targets) rows.push({ section: "Chỉ tiêu", label: `${item.targetName} (${item.periodStart} - ${item.periodEnd})`, count: "", amount: item.targetAmount, secondary: item.actualAmount, tertiary: item.forecastAmount, rate: item.achievementPercentage });
  return rows;
}

function csvCell(value: unknown) {
  const safe = String(sanitizeSpreadsheetCell(value ?? ""));
  return `"${safe.replace(/"/g, '""')}"`;
}

export function createReportCsv(data: ReportCenterData) {
  const rows = buildReportExportRows(data);
  return `\uFEFF${[
    HEADERS.map(csvCell).join(","),
    ...rows.map((row) => [row.section, row.label, row.count, row.amount, row.secondary, row.tertiary, row.rate].map(csvCell).join(",")),
  ].join("\r\n")}`;
}

export async function createReportWorkbook(
  data: ReportCenterData,
  context: ReportExportContext,
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "BioCRM";
  workbook.created = context.generatedAt;
  const sheet = workbook.addWorksheet("Báo cáo", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  sheet.mergeCells("A1:G1");
  sheet.getCell("A1").value = "BIOCRM - BÁO CÁO KINH DOANH";
  sheet.getCell("A1").font = { bold: true, color: { argb: "FFFFFFFF" }, size: 17 };
  sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3344CC" } };
  sheet.getCell("A1").alignment = { vertical: "middle" };
  sheet.getRow(1).height = 30;
  sheet.mergeCells("A2:G2");
  sheet.getCell("A2").value = context.organizationName;
  sheet.getCell("A2").font = { bold: true, color: { argb: "FF334155" }, size: 12 };
  sheet.mergeCells("A3:G3");
  sheet.getCell("A3").value = `Kỳ báo cáo: ${data.filters.from} - ${data.filters.to} | Người xuất: ${context.generatedBy}`;
  sheet.getCell("A3").font = { color: { argb: "FF64748B" }, size: 10 };
  sheet.addRow([]);
  sheet.addRow(HEADERS);
  const header = sheet.getRow(5);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF5B6CFF" } };
  header.alignment = { vertical: "middle", wrapText: true };
  header.height = 25;
  const sectionColors = new Map<string, string>();
  const palette = ["FFEFF1FF", "FFF3F0FF", "FFEAFBF5", "FFFFF7E6", "FFFFEFEA", "FFEAF8FF"];
  for (const row of buildReportExportRows(data)) {
    const values = [row.section, row.label, row.count, row.amount, row.secondary, row.tertiary, row.rate].map((value) => sanitizeSpreadsheetCell(value));
    const excelRow = sheet.addRow(values);
    if (!sectionColors.has(row.section)) sectionColors.set(row.section, palette[sectionColors.size % palette.length]);
    excelRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: sectionColors.get(row.section)! } };
    excelRow.getCell(1).font = { bold: true, color: { argb: "FF334155" } };
    for (const column of [4, 5, 6]) excelRow.getCell(column).numFmt = "#,##0";
    excelRow.getCell(3).numFmt = "#,##0";
    excelRow.getCell(7).numFmt = "0.0";
  }
  sheet.columns = [
    { width: 21 }, { width: 38 }, { width: 14 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 14 },
  ];
  sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(5, sheet.rowCount), column: HEADERS.length } };
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber >= 5) row.alignment = { vertical: "middle", wrapText: rowNumber === 5 };
  });
  return workbook.xlsx.writeBuffer();
}

function pdfMoney(value: number, currency: string) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} ${pdfText(currency)}`;
}

export async function createReportPdf(
  data: ReportCenterData,
  context: ReportExportContext,
) {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const width = 841.89;
  const height = 595.28;
  const margin = 38;
  const contentWidth = width - margin * 2;
  const pages: ReturnType<typeof document.addPage>[] = [];
  const columnWidths = [260, 100, 145, 100, contentWidth - 605];

  document.setTitle(`BioCRM Sales Report - ${pdfText(context.organizationName)}`);
  document.setAuthor("BioCRM");
  document.setCreator("BioCRM");

  const addPage = (section: string) => {
    const page = document.addPage([width, height]);
    pages.push(page);
    page.drawText(`BIOCRM / ${pdfText(section).toUpperCase()}`, {
      x: margin,
      y: height - 27,
      size: 8,
      font: bold,
      color: PDF_COLORS.indigo,
    });
    drawRightAlignedText({
      page,
      font: bold,
      value: context.organizationName,
      right: width - margin,
      y: height - 27,
      size: 8,
      color: PDF_COLORS.indigo,
    });
    return page;
  };

  const drawTableHeader = (
    page: ReturnType<typeof document.addPage>,
    y: number,
    labels: string[],
  ) => {
    const rowHeight = 24;
    page.drawRectangle({
      x: margin,
      y: y - rowHeight,
      width: contentWidth,
      height: rowHeight,
      color: PDF_COLORS.indigo,
    });
    let x = margin;
    labels.forEach((label, index) => {
      const cellWidth = columnWidths[index];
      if (index > 0) {
        drawRightAlignedText({
          page,
          font: bold,
          value: label,
          right: x + cellWidth - 7,
          y: y - 16,
          size: 7.5,
          color: PDF_COLORS.white,
        });
      } else {
        page.drawText(pdfText(label), {
          x: x + 7,
          y: y - 16,
          size: 7.5,
          font: bold,
          color: PDF_COLORS.white,
        });
      }
      x += cellWidth;
    });
    return y - rowHeight;
  };

  const drawDataRow = (
    page: ReturnType<typeof document.addPage>,
    y: number,
    cells: unknown[],
  ) => {
    const nameLines = wrapPdfText(regular, cells[0], 7.5, columnWidths[0] - 14);
    const rowHeight = Math.max(22, Math.min(42, nameLines.length * 9 + 8));
    page.drawRectangle({
      x: margin,
      y: y - rowHeight,
      width: contentWidth,
      height: rowHeight,
      borderColor: PDF_COLORS.border,
      borderWidth: 0.5,
    });
    let x = margin;
    drawWrappedPdfText({
      page,
      font: regular,
      value: cells[0],
      x: x + 7,
      y: y - 14,
      size: 7.5,
      maxWidth: columnWidths[0] - 14,
      lineHeight: 9,
      maxLines: 3,
    });
    x += columnWidths[0];
    cells.slice(1).forEach((cell, index) => {
      const cellWidth = columnWidths[index + 1];
      drawRightAlignedText({
        page,
        font: regular,
        value: cell,
        right: x + cellWidth - 7,
        y: y - 14,
        size: 7.5,
      });
      x += cellWidth;
    });
    return y - rowHeight;
  };

  let page = addPage("Sales intelligence");
  page.drawText("Sales Performance Report", {
    x: margin,
    y: height - 62,
    size: 19,
    font: bold,
    color: PDF_COLORS.indigoDark,
  });
  page.drawText(
    pdfText(
      `Period: ${data.filters.from} - ${data.filters.to} | Dimension: ${data.filters.dimension} | Generated: ${context.generatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    ),
    {
      x: margin,
      y: height - 79,
      size: 8,
      font: regular,
      color: PDF_COLORS.muted,
    },
  );

  const metrics: Array<[string, number]> = [
    ["Order value", data.summary.orderValue],
    ["Recognized revenue", data.summary.recognizedRevenue],
    ["Collected", data.summary.collected],
    ["Receivable", data.summary.receivable],
    ["Weighted forecast", data.summary.weightedForecast],
  ];
  const metricGap = 8;
  const metricWidth = (contentWidth - metricGap * (metrics.length - 1)) / metrics.length;
  metrics.forEach(([label, amount], index) => {
    const x = margin + index * (metricWidth + metricGap);
    page.drawRectangle({
      x,
      y: height - 145,
      width: metricWidth,
      height: 48,
      color: PDF_COLORS.indigoSoft,
      borderColor: PDF_COLORS.border,
      borderWidth: 0.5,
    });
    page.drawText(label, {
      x: x + 8,
      y: height - 113,
      size: 6.8,
      font: regular,
      color: PDF_COLORS.muted,
    });
    drawWrappedPdfText({
      page,
      font: bold,
      value: pdfMoney(Number(amount), data.currencyCode),
      x: x + 8,
      y: height - 133,
      size: 9,
      maxWidth: metricWidth - 16,
      maxLines: 1,
      color: PDF_COLORS.indigoDark,
    });
  });

  page.drawText("Performance by selected dimension", {
    x: margin,
    y: height - 174,
    size: 11,
    font: bold,
    color: PDF_COLORS.ink,
  });
  let y = drawTableHeader(page, height - 186, [
    "Group",
    "Orders",
    "Sales",
    "Share",
    "Currency",
  ]);
  const dimensionRows = data.dimensionRows.length
    ? data.dimensionRows
    : [{ key: "empty", label: "No matching data", orders: 0, amount: 0 }];

  for (const row of dimensionRows) {
    if (y < 65) {
      page = addPage("Sales performance");
      y = drawTableHeader(page, height - 52, [
        "Group",
        "Orders",
        "Sales",
        "Share",
        "Currency",
      ]);
    }
    y = drawDataRow(page, y, [
      row.label,
      row.orders.toLocaleString("en-US"),
      new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(row.amount),
      `${data.summary.orderValue ? ((row.amount * 100) / data.summary.orderValue).toFixed(1) : "0.0"}%`,
      data.currencyCode,
    ]);
  }

  if (data.targets.length) {
    page = addPage("Target performance");
    page.drawText("Targets vs Actual", {
      x: margin,
      y: height - 62,
      size: 19,
      font: bold,
      color: PDF_COLORS.indigoDark,
    });
    page.drawText(
      "Actual and probability-weighted forecast for active targets overlapping the selected period.",
      {
        x: margin,
        y: height - 79,
        size: 8,
        font: regular,
        color: PDF_COLORS.muted,
      },
    );
    y = drawTableHeader(page, height - 106, [
      "Target",
      "Goal",
      "Actual",
      "Forecast",
      "Achievement",
    ]);
    for (const target of data.targets) {
      if (y < 65) {
        page = addPage("Target performance");
        y = drawTableHeader(page, height - 52, [
          "Target",
          "Goal",
          "Actual",
          "Forecast",
          "Achievement",
        ]);
      }
      y = drawDataRow(page, y, [
        `${target.targetName} (${target.periodStart} - ${target.periodEnd})`,
        new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
          target.targetAmount,
        ),
        new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
          target.actualAmount,
        ),
        new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
          target.forecastAmount,
        ),
        `${target.achievementPercentage.toFixed(1)}%`,
      ]);
    }
  }

  pages.forEach((pdfPage, index) => {
    pdfPage.drawText(`Generated by ${pdfText(context.generatedBy)}`, {
      x: margin,
      y: 18,
      size: 7,
      font: regular,
      color: PDF_COLORS.muted,
    });
    drawRightAlignedText({
      page: pdfPage,
      font: regular,
      value: `Page ${index + 1} / ${pages.length}`,
      right: width - margin,
      y: 18,
      size: 7,
      color: PDF_COLORS.muted,
    });
  });

  return document.save();
}
