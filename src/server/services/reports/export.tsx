import React from "react";
import ExcelJS from "exceljs";
import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import { sanitizeSpreadsheetCell } from "@/src/lib/import";
import type { ReportCenterData } from "@/src/server/queries/reports";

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

function ascii(value: unknown) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^\x20-\x7E]/g, "?");
}

const styles = StyleSheet.create({
  page: { paddingTop: 42, paddingBottom: 38, paddingHorizontal: 38, fontFamily: "Helvetica", fontSize: 8, color: "#24324A" },
  header: { position: "absolute", top: 18, left: 38, right: 38, flexDirection: "row", justifyContent: "space-between", color: "#5B6CFF", fontSize: 8, fontWeight: 700 },
  footer: { position: "absolute", bottom: 16, left: 38, right: 38, flexDirection: "row", justifyContent: "space-between", color: "#758198", fontSize: 7 },
  title: { fontSize: 19, fontWeight: 700, color: "#2433A8" },
  subtitle: { marginTop: 4, color: "#667085", fontSize: 8.5 },
  metrics: { marginTop: 18, flexDirection: "row", gap: 8 },
  metric: { flexGrow: 1, borderRadius: 7, padding: 9, backgroundColor: "#EFF1FF", border: "1 solid #DCE1FF" },
  metricLabel: { color: "#667085", fontSize: 7 },
  metricValue: { marginTop: 4, fontSize: 11, fontWeight: 700, color: "#2433A8" },
  sectionTitle: { marginTop: 18, marginBottom: 7, fontSize: 11, fontWeight: 700, color: "#24324A" },
  table: { border: "1 solid #DDE3EC", borderRadius: 5 },
  tableRow: { flexDirection: "row", borderBottom: "1 solid #E7EAF1", minHeight: 21, alignItems: "center" },
  tableHeader: { backgroundColor: "#5B6CFF", color: "white", fontWeight: 700 },
  cellLabel: { width: "31%", paddingHorizontal: 7, paddingVertical: 5 },
  cell: { width: "17.25%", paddingHorizontal: 6, paddingVertical: 5, textAlign: "right" },
  note: { marginTop: 10, color: "#758198", fontSize: 7.5, lineHeight: 1.45 },
});

function pdfMoney(value: number, currency: string) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} ${ascii(currency)}`;
}

function ReportPdfDocument({ data, context }: { data: ReportCenterData; context: ReportExportContext }) {
  const details = data.dimensionRows.slice(0, 24);
  const targets = data.targets.slice(0, 20);
  return (
    <Document title={`BioCRM Sales Report - ${ascii(context.organizationName)}`} author="BioCRM">
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View fixed style={styles.header}><Text>BIOCRM / SALES INTELLIGENCE</Text><Text>{ascii(context.organizationName)}</Text></View>
        <View fixed style={styles.footer}><Text>Generated by {ascii(context.generatedBy)}</Text><Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} / ${totalPages}`} /></View>
        <Text style={styles.title}>Sales Performance Report</Text>
        <Text style={styles.subtitle}>Period: {data.filters.from} - {data.filters.to} | Dimension: {ascii(data.filters.dimension)} | Generated: {context.generatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC</Text>
        <View style={styles.metrics}>
          {[ ["Order value", data.summary.orderValue], ["Recognized revenue", data.summary.recognizedRevenue], ["Collected", data.summary.collected], ["Receivable", data.summary.receivable], ["Weighted forecast", data.summary.weightedForecast] ].map(([label, value]) => <View key={String(label)} style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{pdfMoney(Number(value), data.currencyCode)}</Text></View>)}
        </View>
        <Text style={styles.sectionTitle}>Performance by selected dimension</Text>
        <View style={styles.table}>
          <View style={[styles.tableRow, styles.tableHeader]}><Text style={styles.cellLabel}>Group</Text><Text style={styles.cell}>Orders</Text><Text style={styles.cell}>Sales</Text><Text style={styles.cell}>Share</Text><Text style={styles.cell}>Currency</Text></View>
          {details.length ? details.map((row) => <View key={row.key} style={styles.tableRow} wrap={false}><Text style={styles.cellLabel}>{ascii(row.label).slice(0, 58)}</Text><Text style={styles.cell}>{row.orders.toLocaleString("en-US")}</Text><Text style={styles.cell}>{new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(row.amount)}</Text><Text style={styles.cell}>{data.summary.orderValue ? (row.amount * 100 / data.summary.orderValue).toFixed(1) : "0.0"}%</Text><Text style={styles.cell}>{ascii(data.currencyCode)}</Text></View>) : <View style={styles.tableRow}><Text style={styles.cellLabel}>No matching data</Text></View>}
        </View>
        <Text style={styles.note}>Definitions: actual sales use non-cancelled order values. Weighted forecast uses open opportunities multiplied by their probability. Receivables show current outstanding balances as of the report end date.</Text>
      </Page>
      {targets.length ? <Page size="A4" orientation="landscape" style={styles.page}><View fixed style={styles.header}><Text>BIOCRM / TARGET PERFORMANCE</Text><Text>{ascii(context.organizationName)}</Text></View><View fixed style={styles.footer}><Text>Confidential - workspace scoped</Text><Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} / ${totalPages}`} /></View><Text style={styles.title}>Targets vs Actual</Text><Text style={styles.subtitle}>Actual and probability-weighted forecast for active targets overlapping the selected period.</Text><Text style={styles.sectionTitle}>Target performance</Text><View style={styles.table}><View style={[styles.tableRow, styles.tableHeader]}><Text style={styles.cellLabel}>Target</Text><Text style={styles.cell}>Goal</Text><Text style={styles.cell}>Actual</Text><Text style={styles.cell}>Forecast</Text><Text style={styles.cell}>Achievement</Text></View>{targets.map((target) => <View key={target.id} style={styles.tableRow} wrap={false}><Text style={styles.cellLabel}>{ascii(target.targetName).slice(0, 46)} ({target.periodStart} - {target.periodEnd})</Text><Text style={styles.cell}>{new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(target.targetAmount)}</Text><Text style={styles.cell}>{new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(target.actualAmount)}</Text><Text style={styles.cell}>{new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(target.forecastAmount)}</Text><Text style={styles.cell}>{target.achievementPercentage.toFixed(1)}%</Text></View>)}</View></Page> : null}
    </Document>
  );
}

export async function createReportPdf(data: ReportCenterData, context: ReportExportContext) {
  return renderToBuffer(<ReportPdfDocument data={data} context={context} />);
}
