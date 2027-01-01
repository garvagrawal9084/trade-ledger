import type { Discount } from "../products/api";
import type { PurchaseDetail, PurchaseLineDetail, PurchaseSupplierDetail } from "../purchases/purchase-api";
import type { PaperSizePreset, PrintContentHints } from "./paper-sizes";
import type { PrintSettings } from "./print-settings";

export type InvoiceFormatters = {
  formatMoney: (minor: number, currency?: string) => string;
  formatBusinessDate: (value: string) => string;
  pageHeightMm?: number;
};

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatMultilineHtml(value: string) {
  return escapeHtml(value).replace(/\r\n?|\n/g, "<br />");
}

export function hasPositiveQuantity(value: string) {
  const trimmed = value.trim();
  return trimmed !== "" && !/^0+(?:\.0+)?$/.test(trimmed);
}

export function formatInvoiceStatus(status: string) {
  if (!status) return "";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

export function formatLessDetail(
  less: Discount | null,
  discountAmountMinor: number | null,
  currency: string,
  formatMoney: InvoiceFormatters["formatMoney"],
) {
  if (less) {
    if (less.type === "none") return "None";
    if (less.type === "percentage") {
      return discountAmountMinor !== null && discountAmountMinor > 0
        ? `${less.percentage}% (−${formatMoney(discountAmountMinor, currency)})`
        : `${less.percentage}%`;
    }
    const mode = less.type === "perUnit" ? "/unit" : " flat";
    const rule = `${formatMoney(less.amountMinor, currency)}${mode}`;
    return discountAmountMinor !== null && discountAmountMinor > 0
      ? `${rule} (−${formatMoney(discountAmountMinor, currency)})`
      : rule;
  }
  if (discountAmountMinor !== null && discountAmountMinor > 0) {
    return `−${formatMoney(discountAmountMinor, currency)}`;
  }
  return "—";
}

function formatLineQuantity(line: Pick<PurchaseLineDetail, "quantity" | "unit" | "piecesPerCrate" | "crateCount" | "loosePieces">) {
  if (line.piecesPerCrate != null && line.crateCount != null) {
    const loose = line.loosePieces ?? 0;
    const crateLabel = line.crateCount === 1 ? "crate" : "crates";
    if (line.crateCount === 0) return `${line.quantity} pcs (loose)`;
    if (loose > 0) return `${line.quantity} pcs (${line.crateCount} ${crateLabel} × ${line.piecesPerCrate} + ${loose} pcs)`;
    return `${line.quantity} pcs (${line.crateCount} ${crateLabel} × ${line.piecesPerCrate})`;
  }
  if (line.piecesPerCrate != null) {
    return `${line.quantity} pcs (${line.piecesPerCrate} pcs/crate)`;
  }
  return `${line.quantity} ${line.unit ?? "units"}`;
}

function formatPackageCount(line: Pick<PurchaseLineDetail, "piecesPerCrate" | "crateCount" | "loosePieces">) {
  if (line.piecesPerCrate == null || line.crateCount == null) return "—";
  const loose = line.loosePieces ?? 0;
  return loose > 0 ? `${line.crateCount}C + ${loose} pcs` : `${line.crateCount}C`;
}

export function formatDamageDetail(
  line: Pick<PurchaseLineDetail, "damagedQuantity" | "damageCreditMinor" | "damageTreatment" | "unit" | "piecesPerCrate">,
  currency: string,
  formatMoney: InvoiceFormatters["formatMoney"],
) {
  const damaged = hasPositiveQuantity(line.damagedQuantity);
  const credited = line.damageCreditMinor > 0;
  if (!damaged && !credited) return "—";

  const parts: string[] = [];
  if (damaged) {
    const unitLabel = line.piecesPerCrate != null ? "pcs" : (line.unit ?? "units");
    parts.push(`${line.damagedQuantity} ${unitLabel} dmg`);
  }
  if (credited) {
    parts.push(`Credit +${formatMoney(line.damageCreditMinor, currency)}`);
  } else if (line.damageTreatment === "credited") {
    parts.push("Credited");
  } else if (damaged) {
    parts.push("Reported only");
  }
  return parts.join(" · ");
}

export function getPurchasePrintHints(invoice: PurchaseDetail, settings: PrintSettings): PrintContentHints {
  return {
    itemCount: invoice.suppliers.reduce((sum, supplier) => sum + supplier.items.length, 0),
    supplierCount: invoice.suppliers.length,
    paymentCount: invoice.payments.length,
    hasBusinessContact: Boolean(settings.address.trim() || settings.phone.trim()),
  };
}

export function formatPrintFilename(reference: string, paperSizeId: PaperSizePreset["id"]) {
  const safeRef = reference
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64) || "invoice";
  return `TradeLedger-${safeRef}-${paperSizeId}.pdf`;
}

function renderSummaryRows(
  rows: { label: string; value: string; strong?: boolean; muted?: boolean }[],
  className = "summary-row",
) {
  return rows
    .map(row => {
      const classes = [className, row.strong ? "is-strong" : "", row.muted ? "is-muted" : ""]
        .filter(Boolean)
        .join(" ");
      return `<div class="${classes}"><span class="row-label">${escapeHtml(row.label)}</span><span class="row-value num">${escapeHtml(row.value)}</span></div>`;
    })
    .join("");
}

function formatSignedPrintMoney(
  minor: number,
  currency: string,
  formatMoney: InvoiceFormatters["formatMoney"],
) {
  if (minor < 0) return `−${formatMoney(-minor, currency)}`;
  if (minor > 0) return `+${formatMoney(minor, currency)}`;
  return formatMoney(0, currency);
}

function supplierSummaryRows(
  supplier: PurchaseSupplierDetail,
  invoiceStatus: string,
  currency: string,
  formatMoney: InvoiceFormatters["formatMoney"],
) {
  const hasCredits =
    supplier.creditAppliedMinor > 0 ||
    supplier.creditEarnedMinor > 0 ||
    supplier.creditBalanceMinor !== null;
  const hasAdjustments =
    supplier.tradeDiscount1Minor > 0 ||
    supplier.tradeDiscount2Minor > 0 ||
    supplier.roundOffMinor !== 0;
  const lineNetMinor = supplier.netTotalMinor !== null
    ? supplier.netTotalMinor + supplier.tradeDiscount1Minor + supplier.tradeDiscount2Minor - supplier.roundOffMinor
    : null;
  const subTotalMinor = supplier.netTotalMinor !== null
    ? supplier.netTotalMinor - supplier.roundOffMinor
    : null;
  const rows: { label: string; value: string; strong?: boolean; muted?: boolean }[] = [];

  if ((hasCredits || hasAdjustments) && lineNetMinor !== null) {
    rows.push({ label: "Subtotal", value: formatMoney(lineNetMinor, currency) });
  }
  if (supplier.tradeDiscount1Minor > 0) {
    rows.push({ label: "Trade Discount (1)", value: `−${formatMoney(supplier.tradeDiscount1Minor, currency)}` });
  }
  if (supplier.tradeDiscount2Minor > 0) {
    rows.push({ label: "Trade Discount (2)", value: `−${formatMoney(supplier.tradeDiscount2Minor, currency)}` });
  }
  if (supplier.roundOffMinor !== 0 && subTotalMinor !== null) {
    rows.push({ label: "Sub total", value: formatMoney(subTotalMinor, currency) });
    rows.push({ label: "Round off (R/O)", value: formatSignedPrintMoney(supplier.roundOffMinor, currency, formatMoney) });
  }
  if (hasCredits && hasAdjustments && supplier.netTotalMinor !== null) {
    rows.push({ label: "Invoice total", value: formatMoney(supplier.netTotalMinor, currency) });
  }
  if (supplier.creditAppliedMinor > 0) {
    rows.push({ label: "Prior credit applied", value: `−${formatMoney(supplier.creditAppliedMinor, currency)}` });
  }
  if (supplier.creditEarnedMinor > 0) {
    rows.push({ label: "Damage credit earned", value: `+${formatMoney(supplier.creditEarnedMinor, currency)}` });
  }
  if (supplier.creditBalanceMinor !== null) {
    rows.push({ label: "Remaining credit", value: formatMoney(supplier.creditBalanceMinor, currency), muted: true });
  }
  rows.push({
    label: "Supplier payable",
    value: supplier.payableMinor !== null ? formatMoney(supplier.payableMinor, currency) : "—",
    strong: true,
  });
  if (invoiceStatus === "finalized" && supplier.payableMinor !== null && supplier.outstandingMinor !== null) {
    if (supplier.paidMinor > 0 || supplier.outstandingMinor === 0) {
      rows.push({ label: "Paid", value: formatMoney(supplier.paidMinor, currency), muted: true });
      rows.push({
        label: "Balance due",
        value: supplier.outstandingMinor === 0 ? "Paid in full" : formatMoney(supplier.outstandingMinor, currency),
      });
    }
  }
  return rows;
}

function grandSummaryRows(
  invoice: PurchaseDetail,
  formatMoney: InvoiceFormatters["formatMoney"],
) {
  const currency = invoice.currency;
  const rows: { label: string; value: string; strong?: boolean; muted?: boolean }[] = [];
  if (invoice.grossTotalMinor !== null) {
    rows.push({ label: "Gross purchase", value: formatMoney(invoice.grossTotalMinor, currency) });
  }
  if (invoice.discountTotalMinor !== null && invoice.discountTotalMinor > 0) {
    rows.push({ label: "Company LESS", value: `−${formatMoney(invoice.discountTotalMinor, currency)}` });
  }
  if (invoice.tradeDiscount1TotalMinor > 0) {
    rows.push({ label: "Trade Discount (1)", value: `−${formatMoney(invoice.tradeDiscount1TotalMinor, currency)}` });
  }
  if (invoice.tradeDiscount2TotalMinor > 0) {
    rows.push({ label: "Trade Discount (2)", value: `−${formatMoney(invoice.tradeDiscount2TotalMinor, currency)}` });
  }
  if (invoice.roundOffTotalMinor !== 0 && invoice.netTotalMinor !== null) {
    rows.push({ label: "Sub total", value: formatMoney(invoice.netTotalMinor - invoice.roundOffTotalMinor, currency) });
    rows.push({ label: "Round off (R/O)", value: formatSignedPrintMoney(invoice.roundOffTotalMinor, currency, formatMoney) });
  }
  if (invoice.netTotalMinor !== null) {
    rows.push({ label: "Invoice total", value: formatMoney(invoice.netTotalMinor, currency) });
  }
  if (invoice.creditAppliedMinor > 0) {
    rows.push({ label: "Prior credit applied", value: `−${formatMoney(invoice.creditAppliedMinor, currency)}` });
  }
  if (invoice.creditEarnedMinor > 0) {
    rows.push({ label: "Damage credit earned", value: `+${formatMoney(invoice.creditEarnedMinor, currency)}` });
  }
  rows.push({
    label: "Total payable",
    value: invoice.payableMinor !== null ? formatMoney(invoice.payableMinor, currency) : "Draft",
    strong: true,
  });
  if (
    invoice.status === "finalized" &&
    invoice.payableMinor !== null &&
    invoice.outstandingMinor !== null &&
    (invoice.paidMinor > 0 || invoice.outstandingMinor === 0 || invoice.payments.length > 0)
  ) {
    rows.push({ label: "Total paid", value: formatMoney(invoice.paidMinor, currency), muted: true });
    rows.push({
      label: "Balance due",
      value: invoice.outstandingMinor === 0 ? "Paid in full" : formatMoney(invoice.outstandingMinor, currency),
    });
  }
  return rows;
}

function buildSlipHtml(
  invoice: PurchaseDetail,
  settings: PrintSettings,
  preset: PaperSizePreset,
  formatters: InvoiceFormatters,
) {
  const { formatMoney, formatBusinessDate } = formatters;
  const hints = getPurchasePrintHints(invoice, settings);
  const heightMm = formatters.pageHeightMm ?? preset.heightMm ?? 180;
  const displayNumber = invoice.supplierInvoiceNumber ?? invoice.invoiceNumber;
  const currency = invoice.currency;
  const itemCount = hints.itemCount;
  const businessName = settings.businessName.trim() || "TradeLedger";
  const addressHtml = settings.address.trim()
    ? `<div class="meta-line">${formatMultilineHtml(settings.address.trim())}</div>`
    : "";
  const phoneHtml = settings.phone.trim()
    ? `<div class="meta-line">Tel: ${escapeHtml(settings.phone.trim())}</div>`
    : "";
  const { top, right, bottom, left } = preset.marginMm;

  const suppliersHtml = invoice.suppliers
    .map(supplier => {
      const refLine = supplier.supplierInvoiceNumber && supplier.supplierInvoiceNumber !== invoice.supplierInvoiceNumber
        ? `<div class="meta-line">Ref: ${escapeHtml(supplier.supplierInvoiceNumber)}</div>`
        : "";
      const itemsHtml = supplier.items
        .map(line => {
          const lessText = formatLessDetail(line.less, line.discountAmountMinor, currency, formatMoney);
          const damageText = formatDamageDetail(line, currency, formatMoney);
          const notes: string[] = [];
          if (lessText !== "—" && lessText !== "None") notes.push(`LESS: ${lessText}`);
          if (damageText !== "—") notes.push(damageText);
          const lineTotal = line.totalAmountMinor !== null ? formatMoney(line.totalAmountMinor, currency) : "—";
          return `
            <div class="slip-item">
              <div class="slip-item-top">
                <span class="item-name">${escapeHtml(line.productName)}</span>
                <span class="item-total num">${escapeHtml(lineTotal)}</span>
              </div>
              <div class="item-sub num">${escapeHtml(formatLineQuantity(line))} × ${escapeHtml(formatMoney(line.unitPriceMinor, currency))}</div>
              ${notes.length ? `<div class="item-sub">${notes.map(note => escapeHtml(note)).join("<br />")}</div>` : ""}
            </div>
          `;
        })
        .join("");

      return `
        <section class="slip-section">
          <div class="supplier-title">${escapeHtml(supplier.supplierName)}</div>
          ${refLine}
          <div class="items">${itemsHtml}</div>
          <div class="subtotals">
            ${renderSummaryRows(supplierSummaryRows(supplier, invoice.status, currency, formatMoney))}
          </div>
        </section>
      `;
    })
    .join("");

  const paymentsHtml = invoice.payments.length > 0
    ? `
      <section class="slip-section">
        <div class="section-heading">Payment receipts</div>
        ${invoice.payments
          .map(payment => `
            <div class="slip-item">
              <div class="slip-item-top">
                <span class="item-name">${escapeHtml(payment.receiptNumber)}</span>
                <span class="item-total num">${escapeHtml(formatMoney(payment.allocatedMinor, currency))}</span>
              </div>
              <div class="item-sub">${escapeHtml(formatBusinessDate(payment.businessDate))}${payment.supplierName ? ` · ${escapeHtml(payment.supplierName)}` : ""}</div>
            </div>
          `)
          .join("")}
      </section>
    `
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(`Purchase Invoice ${displayNumber}`)}</title>
  <style>
    @page {
      size: ${preset.widthMm}mm ${heightMm}mm;
      margin: ${top}mm ${right}mm ${bottom}mm ${left}mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #f2f2f0;
      color: #000000;
      font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      font-size: ${preset.baseFontPt}pt;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .paper {
      width: ${preset.widthMm}mm;
      margin: 12px auto;
      padding: ${top}mm ${right}mm ${bottom}mm ${left}mm;
      background: #ffffff;
      box-shadow: 0 1px 6px rgba(0, 0, 0, 0.12);
    }
    .center { text-align: center; }
    .business { font-size: ${preset.id === "thermal58" ? "10.5pt" : "12pt"}; font-weight: 700; letter-spacing: 0.2px; }
    .doc-type { margin-top: 4px; font-size: ${preset.id === "thermal58" ? "7.5pt" : "8.5pt"}; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }
    .meta-line { margin-top: 2px; font-size: ${preset.id === "thermal58" ? "7pt" : "7.5pt"}; color: #222222; word-break: break-word; }
    .rule { border: 0; border-top: 1px dashed #000000; margin: 6px 0; }
    .rule-solid { border: 0; border-top: 1px solid #000000; margin: 6px 0; }
    .meta-grid { display: flex; flex-direction: column; gap: 2px; }
    .summary-row { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; padding: 1px 0; }
    .summary-row.is-strong { border-top: 1px solid #000000; margin-top: 3px; padding-top: 3px; font-weight: 700; font-size: ${preset.id === "thermal58" ? "8.5pt" : "9.5pt"}; }
    .summary-row.is-muted { color: #333333; }
    .row-label { flex: 1; min-width: 0; word-break: break-word; }
    .row-value { white-space: nowrap; text-align: right; }
    .num { font-variant-numeric: tabular-nums; }
    .slip-section { border-top: 1px dashed #000000; margin-top: 6px; padding-top: 5px; break-inside: avoid; }
    .supplier-title { font-weight: 700; font-size: ${preset.id === "thermal58" ? "8pt" : "9pt"}; word-break: break-word; }
    .section-heading { font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 3px; font-size: ${preset.id === "thermal58" ? "7pt" : "7.5pt"}; }
    .items { margin-top: 4px; }
    .slip-item { padding: 3px 0; border-bottom: 1px dotted #888888; break-inside: avoid; }
    .slip-item:last-child { border-bottom: 0; }
    .slip-item-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; }
    .item-name { flex: 1; min-width: 0; font-weight: 600; word-break: break-word; }
    .item-total { white-space: nowrap; font-weight: 600; }
    .item-sub { margin-top: 1px; font-size: ${preset.id === "thermal58" ? "6.75pt" : "7.5pt"}; color: #222222; word-break: break-word; }
    .subtotals { margin-top: 4px; padding-top: 3px; border-top: 1px dotted #444444; }
    .footer { margin-top: 8px; padding-top: 5px; border-top: 1px dashed #000000; text-align: center; font-size: ${preset.id === "thermal58" ? "6.5pt" : "7pt"}; color: #333333; }
    @media print {
      html, body { background: #ffffff; }
      .paper { width: 100%; margin: 0; padding: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <main class="paper">
    <header class="center">
      <div class="business">${escapeHtml(businessName)}</div>
      ${addressHtml}
      ${phoneHtml}
      <div class="doc-type">Purchase Invoice</div>
    </header>
    <hr class="rule" />
    <div class="meta-grid">
      ${renderSummaryRows([
        { label: "Invoice", value: displayNumber },
        ...(invoice.supplierInvoiceNumber ? [{ label: "System ref", value: invoice.invoiceNumber, muted: true }] : []),
        { label: "Date", value: formatBusinessDate(invoice.businessDate) },
        { label: "Status", value: formatInvoiceStatus(invoice.status) },
        { label: "Currency", value: currency },
        { label: "Items", value: String(itemCount) },
      ])}
    </div>
    ${suppliersHtml}
    <section class="slip-section">
      <div class="section-heading">Summary</div>
      ${renderSummaryRows(grandSummaryRows(invoice, formatMoney))}
    </section>
    ${paymentsHtml}
    <footer class="footer">
      <div>Saved record · ${escapeHtml(invoice.invoiceNumber)}</div>
      <div>Reprinted values match stored invoice.</div>
    </footer>
  </main>
</body>
</html>`;
}

function buildSheetHtml(
  invoice: PurchaseDetail,
  settings: PrintSettings,
  preset: PaperSizePreset,
  formatters: InvoiceFormatters,
) {
  const { formatMoney, formatBusinessDate } = formatters;
  const hints = getPurchasePrintHints(invoice, settings);
  const displayNumber = invoice.supplierInvoiceNumber ?? invoice.invoiceNumber;
  const currency = invoice.currency;
  const businessName = settings.businessName.trim() || "TradeLedger";
  const addressHtml = settings.address.trim()
    ? `<div class="biz-meta">${formatMultilineHtml(settings.address.trim())}</div>`
    : "";
  const phoneHtml = settings.phone.trim()
    ? `<div class="biz-meta">Phone: ${escapeHtml(settings.phone.trim())}</div>`
    : "";
  const { top, right, bottom, left } = preset.marginMm;
  const compact = preset.id === "a5";

  const suppliersHtml = invoice.suppliers
    .map(supplier => {
      const refHtml = supplier.supplierInvoiceNumber && supplier.supplierInvoiceNumber !== invoice.supplierInvoiceNumber
        ? ` · Ref ${escapeHtml(supplier.supplierInvoiceNumber)}`
        : "";
      const hasCrates = supplier.items.some(line => line.piecesPerCrate != null);
      const showCrateColumns = hasCrates && !compact;
      const rowsHtml = supplier.items
        .map((line, index) => {
          const lessText = formatLessDetail(line.less, line.discountAmountMinor, currency, formatMoney);
          const damageText = formatDamageDetail(line, currency, formatMoney);
          const totalText = line.totalAmountMinor !== null ? formatMoney(line.totalAmountMinor, currency) : "—";
          if (showCrateColumns) {
            const qtyLabel = line.piecesPerCrate != null ? `${line.quantity} pcs` : `${line.quantity} ${line.unit ?? "units"}`;
            return `
            <tr>
              <td class="col-index num">${index + 1}</td>
              <td class="col-product">${escapeHtml(line.productName)}</td>
              <td class="col-right num">${escapeHtml(formatPackageCount(line))}</td>
              <td class="col-right num">${line.piecesPerCrate != null ? escapeHtml(String(line.piecesPerCrate)) : "—"}</td>
              <td class="col-right num">${escapeHtml(qtyLabel)}</td>
              <td class="col-right num">${escapeHtml(formatMoney(line.unitPriceMinor, currency))}</td>
              <td class="col-right num">${escapeHtml(lessText)}</td>
              <td class="col-damage">${escapeHtml(damageText)}</td>
              <td class="col-right num strong">${escapeHtml(totalText)}</td>
            </tr>
          `;
          }
          return `
            <tr>
              <td class="col-index num">${index + 1}</td>
              <td class="col-product">${escapeHtml(line.productName)}</td>
              <td class="col-right num">${escapeHtml(formatLineQuantity(line))}</td>
              <td class="col-right num">${escapeHtml(formatMoney(line.unitPriceMinor, currency))}</td>
              <td class="col-right num">${escapeHtml(lessText)}</td>
              <td class="col-damage">${escapeHtml(damageText)}</td>
              <td class="col-right num strong">${escapeHtml(totalText)}</td>
            </tr>
          `;
        })
        .join("");

      return `
        <section class="supplier-block">
          <div class="supplier-head">
            <div>
              <div class="supplier-name">${escapeHtml(supplier.supplierName)}</div>
              <div class="supplier-meta">${supplier.items.length} ${supplier.items.length === 1 ? "item" : "items"}${refHtml}</div>
            </div>
            ${supplier.payableMinor !== null ? `<div class="supplier-total num">${escapeHtml(formatMoney(supplier.payableMinor, currency))}</div>` : ""}
          </div>
          <table>
            <thead>
              <tr>
                <th class="col-index">#</th>
                <th>Product</th>
                ${showCrateColumns ? `<th class="col-right">Pkgs</th><th class="col-right">Pcs/Pkg</th><th class="col-right">Qty (Pcs)</th><th class="col-right">Rate/Unit</th>` : `<th class="col-right">Qty</th><th class="col-right">Unit price</th>`}
                <th class="col-right">LESS</th>
                <th>Damage / credit</th>
                <th class="col-right">Total</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
          <div class="supplier-summary">
            <div class="summary-card">
              ${renderSummaryRows(supplierSummaryRows(supplier, invoice.status, currency, formatMoney))}
            </div>
          </div>
        </section>
      `;
    })
    .join("");

  const paymentsHtml = invoice.payments.length > 0
    ? `
      <section class="supplier-block">
        <div class="section-title">Payment receipts (separate records)</div>
        <table>
          <thead>
            <tr>
              <th>Receipt #</th>
              <th>Date</th>
              <th>Supplier</th>
              <th class="col-right">Allocated</th>
            </tr>
          </thead>
          <tbody>
            ${invoice.payments
              .map(payment => `
                <tr>
                  <td class="strong">${escapeHtml(payment.receiptNumber)}</td>
                  <td>${escapeHtml(formatBusinessDate(payment.businessDate))}</td>
                  <td>${escapeHtml(payment.supplierName ?? "—")}</td>
                  <td class="col-right num strong">${escapeHtml(formatMoney(payment.allocatedMinor, currency))}</td>
                </tr>
              `)
              .join("")}
          </tbody>
        </table>
      </section>
    `
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(`Purchase Invoice ${displayNumber}`)}</title>
  <style>
    @page {
      size: ${preset.widthMm}mm ${preset.heightMm}mm;
      margin: ${top}mm ${right}mm ${bottom}mm ${left}mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #f2f2f0;
      color: #111111;
      font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      font-size: ${preset.baseFontPt}pt;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .paper {
      width: ${preset.widthMm}mm;
      min-height: ${preset.heightMm}mm;
      margin: 12px auto;
      padding: ${top}mm ${right}mm ${bottom}mm ${left}mm;
      background: #ffffff;
      box-shadow: 0 1px 8px rgba(0, 0, 0, 0.12);
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: ${compact ? "8px" : "12px"};
      border-bottom: 2px solid #111111;
    }
    .biz-name { font-size: ${compact ? "14pt" : "18pt"}; font-weight: 700; letter-spacing: -0.2px; }
    .biz-meta { margin-top: 2px; font-size: ${compact ? "7.5pt" : "8.5pt"}; color: #444444; word-break: break-word; }
    .doc-meta { text-align: right; min-width: ${compact ? "42mm" : "58mm"}; }
    .doc-type { font-size: ${compact ? "10pt" : "12pt"}; font-weight: 700; letter-spacing: 0.8px; text-transform: uppercase; }
    .doc-number { margin-top: 3px; font-size: ${compact ? "10pt" : "12pt"}; font-weight: 700; }
    .doc-ref { margin-top: 1px; font-size: ${compact ? "7pt" : "8pt"}; color: #444444; }
    .meta-strip {
      display: flex;
      flex-wrap: wrap;
      gap: ${compact ? "10px 18px" : "10px 26px"};
      padding: ${compact ? "7px 0" : "10px 0"};
      border-bottom: 1px solid #cccccc;
    }
    .meta-item { display: flex; flex-direction: column; gap: 1px; }
    .meta-label { font-size: 6.75pt; font-weight: 600; text-transform: uppercase; letter-spacing: 0.6px; color: #555555; }
    .meta-value { font-size: ${compact ? "8pt" : "9pt"}; font-weight: 600; }
    .supplier-block { margin-top: ${compact ? "10px" : "16px"}; }
    .supplier-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      padding: ${compact ? "5px 7px" : "7px 10px"};
      background: #f4f4f4;
      border: 1px solid #cccccc;
      border-bottom: 0;
      break-after: avoid;
    }
    .supplier-name { font-size: ${compact ? "9.5pt" : "10.5pt"}; font-weight: 700; }
    .supplier-meta { font-size: ${compact ? "7pt" : "8pt"}; color: #444444; }
    .supplier-total { font-size: ${compact ? "9.5pt" : "10.5pt"}; font-weight: 700; white-space: nowrap; }
    .section-title {
      font-size: ${compact ? "8pt" : "9pt"};
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.7px;
      color: #333333;
      margin-bottom: 5px;
      break-after: avoid;
    }
    table { width: 100%; border-collapse: collapse; table-layout: auto; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td {
      border: 1px solid #cccccc;
      padding: ${compact ? "4px 5px" : "6px 8px"};
      vertical-align: top;
      text-align: left;
      word-break: break-word;
    }
    th {
      background: #fafafa;
      font-size: ${compact ? "6.75pt" : "7.5pt"};
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #333333;
    }
    .col-index { width: ${compact ? "6mm" : "9mm"}; text-align: center; }
    .col-product { font-weight: 600; }
    .col-right { text-align: right; white-space: nowrap; }
    .col-damage { font-size: ${compact ? "7pt" : "8pt"}; color: #333333; }
    .strong { font-weight: 700; }
    .num { font-variant-numeric: tabular-nums; }
    .supplier-summary { display: flex; justify-content: flex-end; margin-top: 6px; break-inside: avoid; }
    .summary-card { width: ${compact ? "64mm" : "80mm"}; border: 1px solid #cccccc; padding: ${compact ? "6px 8px" : "8px 11px"}; background: #fafafa; }
    .grand-summary {
      margin-top: ${compact ? "12px" : "18px"};
      display: flex;
      justify-content: flex-end;
      break-inside: avoid;
    }
    .grand-card {
      width: ${compact ? "74mm" : "92mm"};
      border: 1.5px solid #111111;
      padding: ${compact ? "8px 10px" : "10px 14px"};
    }
    .summary-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 2px 0; }
    .summary-row.is-strong {
      border-top: 1.5px solid #111111;
      margin-top: 5px;
      padding-top: 5px;
      font-size: ${compact ? "10pt" : "11.5pt"};
      font-weight: 700;
    }
    .summary-row.is-muted { color: #444444; }
    .row-label { flex: 1; min-width: 0; }
    .row-value { white-space: nowrap; text-align: right; }
    .footer {
      margin-top: ${compact ? "14px" : "22px"};
      padding-top: 7px;
      border-top: 1px solid #cccccc;
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: ${compact ? "6.75pt" : "7.5pt"};
      color: #555555;
      break-inside: avoid;
    }
    @media print {
      html, body { background: #ffffff; }
      .paper { width: 100%; min-height: auto; margin: 0; padding: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <main class="paper">
    <header class="doc-header">
      <div>
        <div class="biz-name">${escapeHtml(businessName)}</div>
        ${addressHtml}
        ${phoneHtml}
      </div>
      <div class="doc-meta">
        <div class="doc-type">Purchase Invoice</div>
        <div class="doc-number num">${escapeHtml(displayNumber)}</div>
        ${invoice.supplierInvoiceNumber ? `<div class="doc-ref">System ref · ${escapeHtml(invoice.invoiceNumber)}</div>` : ""}
      </div>
    </header>

    <section class="meta-strip">
      <div class="meta-item">
        <span class="meta-label">Business date</span>
        <span class="meta-value">${escapeHtml(formatBusinessDate(invoice.businessDate))}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">Status</span>
        <span class="meta-value">${escapeHtml(formatInvoiceStatus(invoice.status))}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">Suppliers</span>
        <span class="meta-value num">${invoice.supplierCount}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">Items</span>
        <span class="meta-value num">${hints.itemCount}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">Currency</span>
        <span class="meta-value">${escapeHtml(currency)}</span>
      </div>
    </section>

    ${suppliersHtml}

    <section class="grand-summary">
      <div class="grand-card">
        <div class="section-title">Invoice summary</div>
        ${renderSummaryRows(grandSummaryRows(invoice, formatMoney))}
      </div>
    </section>

    ${paymentsHtml}

    <footer class="footer">
      <span>Saved invoice record · ${escapeHtml(invoice.invoiceNumber)}</span>
      <span>Currency: ${escapeHtml(currency)} · Reprinting does not alter this record</span>
    </footer>
  </main>
</body>
</html>`;
}

export function buildPurchaseInvoiceHtml(
  invoice: PurchaseDetail,
  settings: PrintSettings,
  preset: PaperSizePreset,
  formatters: InvoiceFormatters,
) {
  return preset.layout === "slip"
    ? buildSlipHtml(invoice, settings, preset, formatters)
    : buildSheetHtml(invoice, settings, preset, formatters);
}
