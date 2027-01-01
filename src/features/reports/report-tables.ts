import type { Href } from "expo-router";
import { formatSignedMoneyDelta, formatUnitLabel, type DailyReport } from "@/features/dashboard/daily-report";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { formatLessDetail } from "@/features/printing/purchase-invoice-html";
import { formatMoney, formatSignedMoney } from "@/utils/money";
import type { Breakdowns, DetailedReport, ReportMode, SalesBreakdown, TrendDay } from "./report-api";

export type TableRow = { cells: string[]; href?: Href; date?: string };
export type TableData = { title: string; columns: string[]; rows: TableRow[] };
export const amount = (value: number | null) => value === null ? "—" : formatMoney(value);
const row = (...cells: string[]): TableRow => ({ cells });

export function summaryTables(report: DailyReport, mode: ReportMode): TableData[] {
  const { purchases: p, sales: s, payments } = report;
  const tables: TableData[] = [];
  if (mode !== "sales") tables.push({ title: "Purchase totals", columns: ["Metric", "Amount"], rows: [
    row("Gross purchases", amount(p.grossTotalMinor)), row("Company LESS", amount(p.discountTotalMinor)),
    ...(p.tradeDiscountTotalMinor > 0 ? [row("Trade discounts", `−${amount(p.tradeDiscountTotalMinor)}`)] : []),
    ...(p.roundOffTotalMinor !== 0 ? [row("Round off (R/O)", formatSignedMoney(p.roundOffTotalMinor))] : []),
    row("Damage deductions", amount(p.damageDeductionTotalMinor)), row("Net purchases", amount(p.netTotalMinor)),
    row("Damage credits earned", amount(p.damageCreditEarnedMinor)), row("Prior credit applied", amount(p.priorCreditAppliedMinor)),
    row("Payable after credit", amount(p.payableTotalMinor)), row("Paid against these invoices", amount(p.paidAgainstDateMinor)), row("Current outstanding on these invoices", amount(p.outstandingAgainstDateMinor)),
    row("Finalized invoices", String(p.invoiceCount)), row("Draft / cancelled", `${p.draftCount} / ${p.cancelledCount}`),
  ] });
  if (mode !== "purchases") tables.push({ title: "Sales totals", columns: ["Metric", "Amount"], rows: [
    row("Finalized gross dispatch", amount(s.finalizedGrossTotalMinor)), row("Good returns", amount(s.finalizedReturnTotalMinor)), row("Damaged returns", amount(s.finalizedDamageReturnTotalMinor)),
    row("Finalized net sales", amount(s.finalizedNetSalesTotalMinor)), row("Pending dispatch value", amount(s.pendingDispatchTotalMinor)),
    row("Finalized / pending / cancelled", `${s.finalizedCount} / ${s.pendingCount} / ${s.cancelledCount}`),
  ] });
  if (mode !== "purchases") tables.push(
    { title: "Finalized quantities by unit", columns: ["Unit", "Dispatched", "Good returns", "Damaged", "Sold"],
      rows: s.finalizedQuantitiesByUnit.map(total => row(formatUnitLabel(total.unit), total.dispatched, total.returned, total.damaged, total.sold)) },
    { title: "Pending quantities by unit", columns: ["Unit", "Dispatched"],
      rows: s.pendingQuantitiesByUnit.map(total => row(formatUnitLabel(total.unit), total.dispatched)) },
  );
  if (mode === "daily") tables.push({ title: "Daily comparison", columns: ["Metric", "Amount"],
    rows: [row("Sales minus purchases (not profit)", formatSignedMoneyDelta(report.salesMinusPurchasesMinor, formatMoney))] });
  if (mode !== "sales") tables.push({ title: "Payments recorded by payment date", columns: ["Metric", "Amount"], rows: [row("Recorded receipts", String(payments.receiptCount)), row("Cash paid", amount(payments.totalPaidMinor)), row("Cancelled receipts", String(payments.cancelledCount))] });
  return tables;
}

function salesRows(rows: SalesBreakdown[]) {
  return rows.map(item => row(item.name, formatUnitLabel(item.unit), item.dispatched, item.returned, item.damaged, item.sold,
    item.returnRatePercent === null ? "—" : `${item.returnRatePercent.toFixed(2)}%`, amount(item.grossMinor), amount(item.returnMinor), amount(item.damageReturnMinor), amount(item.netMinor), item.pending, amount(item.pendingMinor)));
}

export function breakdownTables(data: Breakdowns, summary: DailyReport, mode: ReportMode, productFilter = "", driverFilter = ""): TableData[] {
  const matches = (name: string, filter: string) => name.toLowerCase().includes(filter.trim().toLowerCase());
  const tables: TableData[] = [];
  if (mode !== "sales") tables.push(
    { title: "Purchases by product", columns: ["Product", "Unit", "Quantity", "Damaged", "Gross", "LESS", "Damage deduction", "Damage credit", "Net"], rows: data.purchaseProducts.filter(p => matches(p.productName, productFilter)).map(p => row(p.productName, formatUnitLabel(p.unit), p.quantity, p.damaged, amount(p.grossMinor), amount(p.discountMinor), amount(p.damageDeductionMinor), amount(p.damageCreditMinor), amount(p.netMinor))) },
    { title: "Purchases by supplier", columns: ["Supplier", "Net", "Payable", "Paid", "Current due"], rows: data.suppliers.map(p => row(p.supplierName, amount(p.netMinor), amount(p.payableMinor), amount(p.paidMinor), amount(p.outstandingMinor))) },
  );
  if (mode !== "purchases") {
    const salesColumns = ["Name", "Unit", "Settled out", "Good returned", "Damaged", "Sold", "Return rate (all)", "Gross", "Good return value", "Damage return value", "Net sales", "Pending qty", "Pending value"];
    tables.push(
      { title: "Sales by product", columns: salesColumns, rows: salesRows(data.salesProducts.filter(p => matches(p.name, productFilter))) },
      { title: "Sales by driver", columns: ["Driver", "Finalized", "Pending", "Gross", "Good returns", "Damaged returns", "Net sales", "Pending value"], rows: summary.drivers.filter(d => matches(d.driverName, driverFilter)).map(d => row(d.driverName, String(d.finalizedCount), String(d.pendingCount), amount(d.finalizedGrossTotalMinor), amount(d.finalizedReturnTotalMinor), amount(d.finalizedDamageReturnTotalMinor), amount(d.finalizedNetSalesTotalMinor), amount(d.pendingDispatchTotalMinor))) },
      { title: "Driver quantities & return rates by unit", columns: salesColumns, rows: salesRows(data.driverUnits.filter(d => matches(d.name, driverFilter))) },
    );
  }
  return tables;
}

export function dailyRecordTables(data: DetailedReport, mode: ReportMode): TableData[] {
  const tables: TableData[] = [];
  if (mode !== "sales") tables.push(
    { title: "Purchase invoices", columns: ["Invoice", "Supplier", "Net", "Payable", "Paid", "Current due"], rows: data.invoices.map(invoice => ({ cells: [invoice.invoiceNumber, invoice.supplierName, amount(invoice.netTotalMinor), amount(invoice.payableMinor), amount(invoice.paidMinor), amount(invoice.outstandingMinor)], href: { pathname: "/purchases/invoice/[id]", params: { id: invoice.id } } })) },
    { title: "Purchase line items", columns: ["Invoice", "Supplier / ref", "Product", "Quantity", "Unit price", "LESS", "Damaged", "Damage deduction", "Damage credit", "Total"], rows: data.invoices.flatMap(invoice => invoice.suppliers.flatMap(supplier => supplier.items.map(line => ({ cells: [invoice.invoiceNumber, [supplier.supplierName, supplier.supplierInvoiceNumber].filter(Boolean).join(" · "), line.productName, `${line.quantity} ${line.piecesPerCrate ? "pcs" : line.unit ?? "units"}`, amount(line.unitPriceMinor), formatLessDetail(line.less, line.discountAmountMinor, invoice.currency, formatMoney), `${line.damagedQuantity} ${line.piecesPerCrate ? "pcs" : line.unit ?? "units"}`, amount(line.damageDeductionMinor), amount(line.damageCreditMinor), amount(line.totalAmountMinor)], href: { pathname: "/purchases/invoice/[id]", params: { id: invoice.id } } })))) },
    { title: "Payment receipts", columns: ["Receipt", "Supplier", "Paid"], rows: data.receipts.map(receipt => ({ cells: [receipt.receiptNumber, receipt.supplierName ?? "—", amount(receipt.amountMinor)], href: { pathname: "/purchases/payments/[id]", params: { id: receipt.id } } })) },
  );
  if (mode !== "purchases") tables.push(
    { title: "Driver dispatches", columns: ["Dispatch", "Driver", "Status", "Gross", "Good returns", "Damaged returns", "Net sales"], rows: data.dispatches.map(sale => ({ cells: [sale.dispatchNumber, sale.driverName, sale.status === "dispatched" ? "Pending" : "Finalized", amount(sale.grossTotalMinor), amount(sale.returnTotalMinor), amount(sale.damageReturnTotalMinor), amount(sale.netSalesTotalMinor)], href: { pathname: "/sales/dispatches/[id]", params: { id: sale.id } } })) },
    { title: "Dispatch line items", columns: ["Dispatch", "Driver", "Item", "Unit", "Price", "Out", "Good returned", "Damaged", "Sold", "Gross", "Good returns", "Damage returns", "Net sales"], rows: data.dispatches.flatMap(sale => sale.items.map(line => ({ cells: [sale.dispatchNumber, sale.driverName, line.productName, line.piecesPerCrate ? "pcs" : line.unit ?? "units", amount(line.saleUnitPriceMinor), line.dispatchedQuantity, line.returnedQuantity ?? "Pending", line.damagedQuantity ?? (sale.status === "finalized" ? "0" : "Pending"), line.soldQuantity ?? "Pending", amount(line.grossAmountMinor), amount(line.returnAmountMinor), amount(line.damageReturnAmountMinor ?? (sale.status === "finalized" ? 0 : null)), amount(line.netSalesAmountMinor)], href: { pathname: "/sales/dispatches/[id]", params: { id: sale.id } } }))) },
  );
  return tables;
}

export function trendTable(days: TrendDay[]): TableData {
  return { title: "Daily activity", columns: ["Date", "Net purchases", "Net sales", "Payments", "Pending dispatch", "Current due on bills"], rows: days.map(day => ({ cells: [formatBusinessDate(day.businessDate), amount(day.netPurchasesMinor), amount(day.netSalesMinor), amount(day.paymentsMinor), amount(day.pendingMinor), amount(day.outstandingMinor)], date: day.businessDate })) };
}
