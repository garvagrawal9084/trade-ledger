import { createElement } from "react";
import { Text, View, type ViewStyle } from "react-native";
import { formatBusinessDate } from "@/features/purchases/business-date";
import type { PurchaseDetail } from "@/features/purchases/purchase-api";
import { formatMoney, formatSignedMoney } from "@/utils/money";
import { formatCrateBreakdown } from "@/utils/quantity";
import type { PaperSizePreset } from "./paper-sizes";
import type { PrintSettings } from "./print-settings";
import {
  formatDamageDetail,
  formatDamagedQuantity,
  formatInvoiceStatus,
  formatLessDetail,
  getPurchasePrintHints,
  getDamagedSuppliers,
  getDamageTotalRows,
  purchasePrintDocumentLabels,
  type PurchasePrintDocument,
} from "./purchase-invoice-html";

type Props = {
  invoice: PurchaseDetail;
  settings: PrintSettings;
  preset: PaperSizePreset;
  html: string;
  document: PurchasePrintDocument;
};

const tabular = { fontVariant: ["tabular-nums"] as ("tabular-nums")[] };

function PaperRow({
  label,
  value,
  strong,
  muted,
  compact,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
  compact?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "baseline",
        gap: 8,
        paddingTop: strong ? 5 : 1,
        marginTop: strong ? 4 : 0,
        borderTopWidth: strong ? 1 : 0,
        borderTopColor: "#111111",
      }}
    >
      <Text
        style={{
          flex: 1,
          fontSize: compact ? (strong ? 11 : 10) : (strong ? 12.5 : 11),
          fontWeight: strong ? "700" : "400",
          color: muted ? "#444444" : "#111111",
        }}
      >
        {label}
      </Text>
      <Text
        style={[
          {
            fontSize: compact ? (strong ? 11 : 10) : (strong ? 12.5 : 11),
            fontWeight: strong ? "700" : "500",
            color: muted ? "#444444" : "#111111",
            textAlign: "right",
          },
          tabular,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

export function InvoicePaperPreview({ invoice, settings, preset, html, document }: Props) {
  if (process.env.EXPO_OS === "web") {
    const isNarrow = preset.id === "thermal58";
    const height = preset.layout === "slip" ? (isNarrow ? 500 : 540) : 640;
    return (
      <View
        className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
        style={{ borderCurve: "continuous", height }}
      >
        {createElement("iframe", {
          title: `${purchasePrintDocumentLabels[document]} preview (${preset.label})`,
          srcDoc: html,
          sandbox: "",
          style: {
            width: "100%",
            height: "100%",
            border: "0",
            backgroundColor: "#f2f2f0",
          },
        })}
      </View>
    );
  }

  const displayNumber = invoice.supplierInvoiceNumber ?? invoice.invoiceNumber;
  const businessName = settings.businessName.trim() || "TradeLedger";
  const currency = invoice.currency;
  const hints = getPurchasePrintHints(invoice, settings);
  const isSlip = preset.layout === "slip";
  const isNarrow = preset.id === "thermal58";
  const maxWidth = preset.id === "thermal58" ? 236 : preset.id === "thermal80" ? 316 : preset.id === "a5" ? 440 : 620;
  const paperStyle: ViewStyle = {
    width: "100%",
    maxWidth,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: isNarrow ? 12 : isSlip ? 16 : 18,
    paddingVertical: isNarrow ? 14 : 18,
    borderWidth: 1,
    borderColor: "#D4D7D2",
    gap: isSlip ? 8 : 12,
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
  };
  const damagedSuppliers = getDamagedSuppliers(invoice);
  const showGrandPayments =
    invoice.status === "finalized" &&
    invoice.payableMinor !== null &&
    invoice.outstandingMinor !== null &&
    (invoice.paidMinor > 0 || invoice.outstandingMinor === 0 || invoice.payments.length > 0);

  return (
    <View
      className="items-center gap-4 rounded-2xl border border-line bg-surface px-3 py-4 dark:border-line-dark dark:bg-surface-dark"
      style={{ borderCurve: "continuous" }}
    >
      {document !== "damage" ? <View style={paperStyle}>
        {/* Header */}
        <View
          style={{
            gap: 3,
            alignItems: isSlip ? "center" : "stretch",
            flexDirection: isSlip ? "column" : "row",
            justifyContent: isSlip ? "center" : "space-between",
            paddingBottom: isSlip ? 8 : 10,
            borderBottomWidth: isSlip ? 1 : 2,
            borderStyle: isSlip ? "dashed" : "solid",
            borderBottomColor: "#111111",
          }}
        >
          <View style={{ flex: isSlip ? undefined : 1, gap: 2, alignItems: isSlip ? "center" : "flex-start" }}>
            <Text style={{ fontSize: isNarrow ? 14 : isSlip ? 16 : 18, fontWeight: "700", color: "#111111", textAlign: isSlip ? "center" : "left" }}>
              {businessName}
            </Text>
            {settings.address.trim() ? (
              <Text style={{ fontSize: isNarrow ? 9.5 : 10.5, color: "#444444", textAlign: isSlip ? "center" : "left" }}>
                {settings.address.trim()}
              </Text>
            ) : null}
            {settings.phone.trim() ? (
              <Text style={{ fontSize: isNarrow ? 9.5 : 10.5, color: "#444444", textAlign: isSlip ? "center" : "left" }}>
                {isSlip ? `Tel: ${settings.phone.trim()}` : `Phone: ${settings.phone.trim()}`}
              </Text>
            ) : null}
          </View>
          <View style={{ alignItems: isSlip ? "center" : "flex-end", gap: 1 }}>
            <Text style={{ fontSize: isNarrow ? 10 : 11, fontWeight: "700", letterSpacing: 0.8, color: "#111111" }}>
              PURCHASE INVOICE
            </Text>
            {!isSlip ? (
              <Text style={[{ fontSize: 12, fontWeight: "700", color: "#111111" }, tabular]}>
                {displayNumber}
              </Text>
            ) : null}
            {!isSlip && invoice.supplierInvoiceNumber ? (
              <Text style={{ fontSize: 9.5, color: "#444444" }}>
                System ref · {invoice.invoiceNumber}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Metadata */}
        {isSlip ? (
          <View style={{ gap: 2 }}>
            <PaperRow label="Invoice" value={displayNumber} compact />
            {invoice.supplierInvoiceNumber ? (
              <PaperRow label="System ref" value={invoice.invoiceNumber} muted compact />
            ) : null}
            <PaperRow label="Date" value={formatBusinessDate(invoice.businessDate)} compact />
            <PaperRow label="Status" value={formatInvoiceStatus(invoice.status)} compact />
            <PaperRow label="Currency" value={currency} compact />
            <PaperRow label="Items" value={String(hints.itemCount)} compact />
          </View>
        ) : (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 14,
              paddingBottom: 8,
              borderBottomWidth: 1,
              borderBottomColor: "#CCCCCC",
            }}
          >
            {[
              ["Business date", formatBusinessDate(invoice.businessDate)],
              ["Status", formatInvoiceStatus(invoice.status)],
              ["Suppliers", String(invoice.supplierCount)],
              ["Items", String(hints.itemCount)],
              ["Currency", currency],
            ].map(([label, value]) => (
              <View key={label} style={{ gap: 1 }}>
                <Text style={{ fontSize: 8.5, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.4, color: "#555555" }}>
                  {label}
                </Text>
                <Text style={[{ fontSize: 10.5, fontWeight: "600", color: "#111111" }, tabular]}>
                  {value}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Suppliers & items */}
        {invoice.suppliers.map(supplier => {
          const hasCredits =
            supplier.creditAppliedMinor > 0 ||
            supplier.creditEarnedMinor > 0 ||
            supplier.creditBalanceMinor !== null;
          const hasAdjustments =
            supplier.tradeDiscount1Minor > 0 ||
            supplier.tradeDiscount2Minor > 0 ||
            supplier.roundOffMinor !== 0;
          const supplierLineNet =
            supplier.netTotalMinor !== null
              ? supplier.netTotalMinor + supplier.tradeDiscount1Minor + supplier.tradeDiscount2Minor - supplier.roundOffMinor
              : null;
          const supplierSubTotal =
            supplier.netTotalMinor !== null ? supplier.netTotalMinor - supplier.roundOffMinor : null;
          const showSupplierPayments =
            invoice.status === "finalized" &&
            supplier.payableMinor !== null &&
            supplier.outstandingMinor !== null &&
            (supplier.paidMinor > 0 || supplier.outstandingMinor === 0);

          return (
            <View
              key={supplier.supplierId ?? supplier.supplierName}
              style={{
                borderTopWidth: isSlip ? 1 : 0,
                borderStyle: isSlip ? "dashed" : "solid",
                borderTopColor: "#111111",
                paddingTop: isSlip ? 7 : 0,
                gap: isSlip ? 4 : 6,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  gap: 8,
                  paddingHorizontal: isSlip ? 0 : 8,
                  paddingVertical: isSlip ? 0 : 5,
                  backgroundColor: isSlip ? "transparent" : "#F4F4F4",
                  borderWidth: isSlip ? 0 : 1,
                  borderColor: "#CCCCCC",
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: isNarrow ? 10.5 : 11.5, fontWeight: "700", color: "#111111" }}>
                    {supplier.supplierName}
                  </Text>
                  {supplier.supplierInvoiceNumber && supplier.supplierInvoiceNumber !== invoice.supplierInvoiceNumber ? (
                    <Text style={{ fontSize: 9.5, color: "#444444" }}>
                      Ref {supplier.supplierInvoiceNumber}
                    </Text>
                  ) : null}
                </View>
                {!isSlip && supplier.payableMinor !== null ? (
                  <Text style={[{ fontSize: 11.5, fontWeight: "700", color: "#111111" }, tabular]}>
                    {formatMoney(supplier.payableMinor, currency)}
                  </Text>
                ) : null}
              </View>

              {supplier.items.map((line, index) => {
                const lessText = formatLessDetail(line.less, line.discountAmountMinor, currency, formatMoney);
                const damageText = formatDamageDetail(line, currency, formatMoney);
                return (
                  <View
                    key={line.productId}
                    style={{
                      paddingVertical: isSlip ? 3 : 5,
                      paddingHorizontal: isSlip ? 0 : 6,
                      borderBottomWidth: index < supplier.items.length - 1 ? 1 : 0,
                      borderBottomColor: "#DCDCDC",
                      gap: 1.5,
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <Text style={{ flex: 1, fontSize: isNarrow ? 10 : 11, fontWeight: "600", color: "#111111" }}>
                        {isSlip ? line.productName : `${index + 1}. ${line.productName}`}
                      </Text>
                      <Text style={[{ fontSize: isNarrow ? 10 : 11, fontWeight: "600", color: "#111111" }, tabular]}>
                        {line.totalAmountMinor !== null ? formatMoney(line.totalAmountMinor, currency) : "—"}
                      </Text>
                    </View>
                    <Text style={[{ fontSize: isNarrow ? 9 : 10, color: "#333333" }, tabular]}>
                      {formatCrateBreakdown(line)} × {formatMoney(line.unitPriceMinor, currency)}
                    </Text>
                    {lessText !== "—" && lessText !== "None" ? (
                      <Text style={{ fontSize: isNarrow ? 9 : 9.5, color: "#333333" }}>
                        LESS: {lessText}
                      </Text>
                    ) : null}
                    {damageText !== "—" ? (
                      <Text style={{ fontSize: isNarrow ? 9 : 9.5, color: "#333333" }}>
                        {damageText}
                      </Text>
                    ) : null}
                  </View>
                );
              })}

              <View
                style={{
                  borderTopWidth: 1,
                  borderTopColor: "#CCCCCC",
                  paddingTop: 5,
                  paddingHorizontal: isSlip ? 0 : 8,
                  paddingBottom: isSlip ? 0 : 4,
                  backgroundColor: isSlip ? "transparent" : "#FAFAFA",
                  gap: 1,
                }}
              >
                {(hasCredits || hasAdjustments) && supplierLineNet !== null ? (
                  <PaperRow label="Subtotal" value={formatMoney(supplierLineNet, currency)} compact={isSlip} />
                ) : null}
                {supplier.tradeDiscount1Minor > 0 ? (
                  <PaperRow label="Trade Discount (1)" value={`−${formatMoney(supplier.tradeDiscount1Minor, currency)}`} compact={isSlip} />
                ) : null}
                {supplier.tradeDiscount2Minor > 0 ? (
                  <PaperRow label="Trade Discount (2)" value={`−${formatMoney(supplier.tradeDiscount2Minor, currency)}`} compact={isSlip} />
                ) : null}
                {supplier.roundOffMinor !== 0 && supplierSubTotal !== null ? (
                  <>
                    <PaperRow label="Sub total" value={formatMoney(supplierSubTotal, currency)} compact={isSlip} />
                    <PaperRow label="Round off (R/O)" value={formatSignedMoney(supplier.roundOffMinor, currency)} compact={isSlip} />
                  </>
                ) : null}
                {hasCredits && hasAdjustments && supplier.netTotalMinor !== null ? (
                  <PaperRow label="Invoice total" value={formatMoney(supplier.netTotalMinor, currency)} compact={isSlip} />
                ) : null}
                {supplier.creditAppliedMinor > 0 ? (
                  <PaperRow label="Prior credit applied" value={`−${formatMoney(supplier.creditAppliedMinor, currency)}`} compact={isSlip} />
                ) : null}
                {supplier.creditEarnedMinor > 0 ? (
                  <PaperRow label="Damage credit earned" value={`+${formatMoney(supplier.creditEarnedMinor, currency)}`} compact={isSlip} />
                ) : null}
                {supplier.creditBalanceMinor !== null ? (
                  <PaperRow label="Remaining credit" value={formatMoney(supplier.creditBalanceMinor, currency)} muted compact={isSlip} />
                ) : null}
                <PaperRow
                  label="Supplier payable"
                  value={supplier.payableMinor !== null ? formatMoney(supplier.payableMinor, currency) : "—"}
                  strong
                  compact={isSlip}
                />
                {showSupplierPayments ? (
                  <>
                    <PaperRow label="Paid" value={formatMoney(supplier.paidMinor, currency)} muted compact={isSlip} />
                    <PaperRow
                      label="Balance due"
                      value={supplier.outstandingMinor === 0 ? "Paid in full" : formatMoney(supplier.outstandingMinor!, currency)}
                      compact={isSlip}
                    />
                  </>
                ) : null}
              </View>
            </View>
          );
        })}

        {/* Grand Summary */}
        <View
          style={{
            borderTopWidth: isSlip ? 1 : 1.5,
            borderRightWidth: isSlip ? 0 : 1.5,
            borderBottomWidth: isSlip ? 0 : 1.5,
            borderLeftWidth: isSlip ? 0 : 1.5,
            borderStyle: isSlip ? "dashed" : "solid",
            borderColor: "#111111",
            padding: isSlip ? 0 : 10,
            paddingTop: isSlip ? 7 : 10,
            gap: 1,
          }}
        >
          <Text style={{ fontSize: 9.5, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, color: "#333333", marginBottom: 3 }}>
            {isSlip ? "Summary" : "Invoice summary"}
          </Text>
          {invoice.grossTotalMinor !== null ? (
            <PaperRow label="Gross purchase" value={formatMoney(invoice.grossTotalMinor, currency)} compact={isSlip} />
          ) : null}
          {invoice.discountTotalMinor !== null && invoice.discountTotalMinor > 0 ? (
            <PaperRow label="Company LESS" value={`−${formatMoney(invoice.discountTotalMinor, currency)}`} compact={isSlip} />
          ) : null}
          {invoice.tradeDiscount1TotalMinor > 0 ? (
            <PaperRow label="Trade Discount (1)" value={`−${formatMoney(invoice.tradeDiscount1TotalMinor, currency)}`} compact={isSlip} />
          ) : null}
          {invoice.tradeDiscount2TotalMinor > 0 ? (
            <PaperRow label="Trade Discount (2)" value={`−${formatMoney(invoice.tradeDiscount2TotalMinor, currency)}`} compact={isSlip} />
          ) : null}
          {invoice.roundOffTotalMinor !== 0 && invoice.netTotalMinor !== null ? (
            <>
              <PaperRow label="Sub total" value={formatMoney(invoice.netTotalMinor - invoice.roundOffTotalMinor, currency)} compact={isSlip} />
              <PaperRow label="Round off (R/O)" value={formatSignedMoney(invoice.roundOffTotalMinor, currency)} compact={isSlip} />
            </>
          ) : null}
          {invoice.netTotalMinor !== null ? (
            <PaperRow label="Invoice total" value={formatMoney(invoice.netTotalMinor, currency)} compact={isSlip} />
          ) : null}
          {invoice.creditAppliedMinor > 0 ? (
            <PaperRow label="Prior credit applied" value={`−${formatMoney(invoice.creditAppliedMinor, currency)}`} compact={isSlip} />
          ) : null}
          {invoice.creditEarnedMinor > 0 ? (
            <PaperRow label="Damage credit earned" value={`+${formatMoney(invoice.creditEarnedMinor, currency)}`} compact={isSlip} />
          ) : null}
          <PaperRow
            label="Total payable"
            value={invoice.payableMinor !== null ? formatMoney(invoice.payableMinor, currency) : "Draft"}
            strong
            compact={isSlip}
          />
          {showGrandPayments ? (
            <>
              <PaperRow label="Total paid" value={formatMoney(invoice.paidMinor, currency)} muted compact={isSlip} />
              <PaperRow
                label="Balance due"
                value={invoice.outstandingMinor === 0 ? "Paid in full" : formatMoney(invoice.outstandingMinor!, currency)}
                compact={isSlip}
              />
            </>
          ) : null}
        </View>

        {/* Linked payment receipts */}
        {invoice.payments.length > 0 ? (
          <View
            style={{
              borderTopWidth: 1,
              borderStyle: isSlip ? "dashed" : "solid",
              borderTopColor: "#111111",
              paddingTop: 7,
              gap: 3,
            }}
          >
            <Text style={{ fontSize: 9.5, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, color: "#333333" }}>
              Payment receipts
            </Text>
            {invoice.payments.map(payment => (
              <PaperRow
                key={payment.id}
                label={`${payment.receiptNumber} · ${formatBusinessDate(payment.businessDate)}`}
                value={formatMoney(payment.allocatedMinor, currency)}
                compact={isSlip}
              />
            ))}
          </View>
        ) : null}

        <View
          style={{
            borderTopWidth: 1,
            borderStyle: isSlip ? "dashed" : "solid",
            borderTopColor: "#CCCCCC",
            paddingTop: 6,
            gap: 2,
          }}
        >
          <Text style={{ fontSize: 9, color: "#555555", textAlign: "center" }}>
            Saved record · {invoice.invoiceNumber} · {currency}
          </Text>
        </View>
      </View> : null}
      {document !== "purchase" ? (
        <View style={paperStyle}>
          <View style={{ gap: 3, alignItems: isSlip ? "center" : "flex-start", borderBottomWidth: 1, borderBottomColor: "#111111", paddingBottom: 6 }}>
            <Text style={{ fontSize: isNarrow ? 14 : 17, fontWeight: "700", color: "#111111", textAlign: isSlip ? "center" : "left" }}>
              {businessName}
            </Text>
            {settings.address.trim() ? <Text style={{ fontSize: 10, color: "#444444" }}>{settings.address.trim()}</Text> : null}
            {settings.phone.trim() ? <Text style={{ fontSize: 10, color: "#444444" }}>Phone: {settings.phone.trim()}</Text> : null}
            <Text style={{ fontSize: 13, fontWeight: "700", color: "#111111" }}>DAMAGE INVOICE</Text>
          </View>
          <View style={{ gap: 2 }}>
            <PaperRow label="Purchase invoice" value={displayNumber} compact={isSlip} />
            {invoice.supplierInvoiceNumber ? <PaperRow label="System ref" value={invoice.invoiceNumber} compact={isSlip} /> : null}
            <PaperRow label="Business date" value={formatBusinessDate(invoice.businessDate)} compact={isSlip} />
            <PaperRow label="Status" value={formatInvoiceStatus(invoice.status)} compact={isSlip} />
          </View>
          {damagedSuppliers.map(supplier => (
            <View key={supplier.supplierId ?? supplier.supplierName} style={{ gap: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: "#111111" }}>{supplier.supplierName}</Text>
              {supplier.supplierInvoiceNumber ? <Text style={{ fontSize: 10, color: "#444444" }}>Supplier invoice: {supplier.supplierInvoiceNumber}</Text> : null}
              <PaperRow label="Product" value="Damaged qty" strong compact={isSlip} />
              {supplier.items.map(line => (
                <PaperRow key={line.productId} label={line.productName} value={formatDamagedQuantity(line)} compact={isSlip} />
              ))}
            </View>
          ))}
          {damagedSuppliers.length === 0 ? <Text style={{ fontSize: 11, color: "#111111" }}>No damaged products recorded.</Text> : null}
          <View style={{ marginTop: 4, gap: 2 }}>
            {getDamageTotalRows(damagedSuppliers).map(row => (
              <PaperRow key={row.label} {...row} compact={isSlip} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}
