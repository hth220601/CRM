import path from "node:path";
import {
  Document,
  Font,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import type { QuotationDetail } from "@/src/server/queries/quotations";

Font.register({
  family: "BioSans",
  src: path.join(
    process.cwd(),
    "node_modules",
    "next",
    "dist",
    "compiled",
    "@vercel",
    "og",
    "Geist-Regular.ttf",
  ),
});

const styles = StyleSheet.create({
  page: {
    paddingTop: 282,
    paddingBottom: 42,
    paddingHorizontal: 36,
    fontFamily: "BioSans",
    fontSize: 9,
    color: "#17324d",
  },
  documentHeader: {
    position: "absolute",
    top: 34,
    left: 36,
    right: 36,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 2,
    borderBottomColor: "#0f766e",
    paddingBottom: 14,
  },
  brand: { fontSize: 19, color: "#0f766e" },
  title: { fontSize: 16, textAlign: "right" },
  muted: { color: "#64748b" },
  parties: { flexDirection: "row", gap: 16, marginTop: 18 },
  party: {
    flexGrow: 1,
    width: "50%",
    borderWidth: 1,
    borderColor: "#dbe5ea",
    borderRadius: 5,
    padding: 10,
  },
  partyTitle: {
    color: "#0f766e",
    fontSize: 8,
    marginBottom: 5,
    textTransform: "uppercase",
  },
  table: { marginTop: 18, borderWidth: 1, borderColor: "#dbe5ea" },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#e9f7f5",
    borderBottomWidth: 1,
    borderBottomColor: "#b6d8d3",
    paddingVertical: 7,
  },
  row: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#edf2f4",
    paddingVertical: 7,
    minHeight: 28,
  },
  number: { width: "6%", paddingHorizontal: 4, textAlign: "center" },
  item: { width: "36%", paddingHorizontal: 5 },
  quantity: { width: "10%", paddingHorizontal: 4, textAlign: "right" },
  price: { width: "17%", paddingHorizontal: 4, textAlign: "right" },
  discount: { width: "14%", paddingHorizontal: 4, textAlign: "right" },
  total: { width: "17%", paddingHorizontal: 4, textAlign: "right" },
  totals: { marginTop: 12, marginLeft: "53%" },
  totalLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
  },
  grand: {
    marginTop: 4,
    paddingTop: 7,
    borderTopWidth: 1.5,
    borderTopColor: "#0f766e",
    fontSize: 12,
    color: "#0f766e",
  },
  terms: {
    marginTop: 20,
    padding: 12,
    backgroundColor: "#f8fafc",
    borderRadius: 5,
    lineHeight: 1.5,
  },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    flexDirection: "row",
    justifyContent: "space-between",
    color: "#64748b",
    fontSize: 7,
  },
});

function value(source: Record<string, unknown>, key: string) {
  const result = source[key];
  return typeof result === "string" || typeof result === "number"
    ? String(result)
    : "";
}

function money(amount: string, currency: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "decimal",
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(amount) || 0);
}

function documentDate(value: string | null) {
  if (!value) return "Không giới hạn";
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat("vi-VN").format(parsed);
}

function QuotationDocument({ quote }: { quote: QuotationDetail }) {
  const version = quote.currentVersion;
  if (!version) throw new Error("Báo giá chưa có phiên bản hiện hành.");
  const sellerName = value(version.seller, "name") || "BioCRM";
  const customerName = value(version.customer, "name") || quote.customerName;
  return (
    <Document
      title={`Báo giá ${quote.number}`}
      author={sellerName}
      subject={`Báo giá cho ${customerName}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.documentHeader} fixed>
          <View style={styles.header}>
            <View>
              <Text style={styles.brand}>{sellerName}</Text>
              <Text style={styles.muted}>
                {value(version.seller, "address")}
              </Text>
              <Text style={styles.muted}>
                {value(version.seller, "phone")}{" "}
                {value(version.seller, "email")}
              </Text>
            </View>
            <View>
              <Text style={styles.title}>BÁO GIÁ</Text>
              <Text style={{ textAlign: "right", marginTop: 4 }}>
                Số: {quote.number} / V{version.versionNumber}
              </Text>
              <Text
                style={[styles.muted, { textAlign: "right", marginTop: 2 }]}
              >
                Ngày: {documentDate(version.issueDate)}
              </Text>
              <Text style={[styles.muted, { textAlign: "right" }]}>
                Hiệu lực đến: {documentDate(version.validUntil)}
              </Text>
              <Text style={[styles.muted, { textAlign: "right" }]}>
                Tiền tệ: {version.currencyCode}
              </Text>
            </View>
          </View>

          <View style={styles.parties}>
            <View style={styles.party}>
              <Text style={styles.partyTitle}>Bên bán</Text>
              <Text>{sellerName}</Text>
              <Text>MST: {value(version.seller, "tax_id") || "-"}</Text>
              <Text>{value(version.seller, "address")}</Text>
            </View>
            <View style={styles.party}>
              <Text style={styles.partyTitle}>Khách hàng</Text>
              <Text>{customerName}</Text>
              <Text>MST: {value(version.customer, "tax_id") || "-"}</Text>
              <Text>
                Liên hệ: {value(version.contact, "full_name") || "-"}
              </Text>
              <Text>{value(version.contact, "email")}</Text>
            </View>
          </View>

          <View style={styles.table}>
            <View style={styles.tableHeader}>
              <Text style={styles.number}>#</Text>
              <Text style={styles.item}>Hàng hóa</Text>
              <Text style={styles.quantity}>SL</Text>
              <Text style={styles.price}>Đơn giá</Text>
              <Text style={styles.discount}>Chiết khấu</Text>
              <Text style={styles.total}>Thành tiền</Text>
            </View>
          </View>
        </View>

        <View
          style={[styles.table, { marginTop: 0, borderTopWidth: 0 }]}
        >
          {version.items.map((item) => (
            <View key={item.id} style={styles.row} wrap={false}>
              <Text style={styles.number}>{item.lineNumber}</Text>
              <View style={styles.item}>
                <Text>{item.name}</Text>
                <Text style={styles.muted}>
                  {[item.sku, item.unit].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Text style={styles.quantity}>{item.quantity}</Text>
              <Text style={styles.price}>
                {money(item.unitPrice, version.currencyCode)}
              </Text>
              <Text style={styles.discount}>
                {money(item.discountAmount, version.currencyCode)}
              </Text>
              <Text style={styles.total}>
                {money(item.grossAmount, version.currencyCode)}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.totals}>
          <View style={styles.totalLine}>
            <Text>Tạm tính</Text>
            <Text>{money(version.subtotal, version.currencyCode)}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Chiết khấu</Text>
            <Text>-{money(version.discountTotal, version.currencyCode)}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Thuế</Text>
            <Text>{money(version.taxTotal, version.currencyCode)}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Vận chuyển</Text>
            <Text>{money(version.shippingAmount, version.currencyCode)}</Text>
          </View>
          <View style={[styles.totalLine, styles.grand]}>
            <Text>TỔNG CỘNG</Text>
            <Text>
              {money(version.grandTotal, version.currencyCode)}{" "}
              {version.currencyCode}
            </Text>
          </View>
        </View>

        <View style={styles.terms}>
          <Text>Điều khoản thanh toán: {version.paymentTerms ?? "Theo thỏa thuận"}</Text>
          <Text>Điều khoản giao hàng: {version.deliveryTerms ?? "Theo thỏa thuận"}</Text>
          {version.notes ? <Text>Ghi chú: {version.notes}</Text> : null}
        </View>

        <View style={styles.footer} fixed>
          <Text>Tài liệu được tạo từ BioCRM</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Trang ${pageNumber}/${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}

export async function renderQuotationPdf(quote: QuotationDetail) {
  return renderToBuffer(<QuotationDocument quote={quote} />);
}
