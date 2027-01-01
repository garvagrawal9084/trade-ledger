import { Payment } from "../models/index.ts";
import { listReportPurchases } from "./purchase-service.ts";
import { listReportSales } from "./driver-sale-service.ts";
import { addDecimalQuantities, buildDailyReport, returnRatePercent } from "../utils/daily-report.ts";
import { sumMinorAmounts } from "../utils/purchase-calculation.ts";

type PurchaseRecord = Awaited<ReturnType<typeof listReportPurchases>>[number];
type SaleRecord = Awaited<ReturnType<typeof listReportSales>>[number];
export type ReportPayment = {
  id: string; businessDate: string; receiptNumber: string; supplierName: string | null;
  currency: string; status: string; amountMinor: number;
};
export type ReportRecords = { purchases: PurchaseRecord[]; sales: SaleRecord[]; payments: ReportPayment[] };
export type ReportMode = "daily" | "purchases" | "sales";

async function listReportPayments(startDate: string, endDate: string): Promise<ReportPayment[]> {
  const rows = await Payment.find({ businessDate: { $gte: startDate, $lte: endDate } })
    .select({ businessDate: 1, receiptNumber: 1, supplierName: 1, currency: 1, status: 1, amountMinor: 1 })
    .sort({ businessDate: 1, _id: 1 }).lean();
  return rows.map(row => ({ id: row._id.toString(), businessDate: row.businessDate, receiptNumber: row.receiptNumber,
    supplierName: row.supplierName ?? null, currency: row.currency, status: row.status, amountMinor: row.amountMinor }));
}

async function loadRecords(startDate: string, endDate: string, mode: ReportMode): Promise<ReportRecords> {
  const [purchases, sales, payments] = await Promise.all([
    mode === "sales" ? [] : listReportPurchases(startDate, endDate),
    mode === "purchases" ? [] : listReportSales(startDate, endDate),
    mode === "sales" ? [] : listReportPayments(startDate, endDate),
  ]);
  return { purchases, sales, payments };
}

function summarize(businessDate: string, records: ReportRecords) {
  return buildDailyReport({ businessDate,
    purchases: records.purchases.map(row => ({ ...row, grossTotalMinor: row.grossTotalMinor ?? null,
      creditEarnedMinor: row.creditEarnedMinor, creditAppliedMinor: row.creditAppliedMinor })),
    payments: records.payments,
    driverSales: records.sales,
  });
}

function money(a: number, b: number | null) { return sumMinorAmounts([a, b ?? 0]); }
function unitLabel(unit?: string | null) { return unit?.trim().toLowerCase() || "unspecified"; }

function purchaseBreakdowns(records: ReportRecords) {
  const products = new Map<string, {
    productId: string; productName: string; unit: string; quantity: string; damaged: string;
    grossMinor: number; discountMinor: number; damageDeductionMinor: number; damageCreditMinor: number; netMinor: number;
  }>();
  const suppliers = new Map<string, {
    supplierId: string | null; supplierName: string; netMinor: number; payableMinor: number; paidMinor: number; outstandingMinor: number;
  }>();
  for (const purchase of records.purchases) {
    if (purchase.status !== "finalized") continue;
    for (const supplier of purchase.suppliers) {
      const key = supplier.supplierId ?? supplier.supplierName;
      const totals = suppliers.get(key) ?? { supplierId: supplier.supplierId, supplierName: supplier.supplierName, netMinor: 0, payableMinor: 0, paidMinor: 0, outstandingMinor: 0 };
      totals.supplierName = supplier.supplierName;
      totals.netMinor = money(totals.netMinor, supplier.netTotalMinor);
      totals.payableMinor = money(totals.payableMinor, supplier.payableMinor);
      totals.paidMinor = money(totals.paidMinor, supplier.paidMinor);
      totals.outstandingMinor = money(totals.outstandingMinor, supplier.outstandingMinor);
      suppliers.set(key, totals);
      for (const line of supplier.items) {
        // Packaged purchase quantities are stored in pieces; legacy crate quantities are not.
        const unit = line.piecesPerCrate ? "piece" : unitLabel(line.unit);
        const productKey = JSON.stringify([line.productId, unit]);
        const row = products.get(productKey) ?? { productId: line.productId, productName: line.productName, unit,
          quantity: "0", damaged: "0", grossMinor: 0, discountMinor: 0, damageDeductionMinor: 0, damageCreditMinor: 0, netMinor: 0 };
        row.productName = line.productName;
        row.quantity = addDecimalQuantities(row.quantity, line.quantity);
        row.damaged = addDecimalQuantities(row.damaged, line.damagedQuantity);
        row.grossMinor = money(row.grossMinor, line.grossAmountMinor);
        row.discountMinor = money(row.discountMinor, line.discountAmountMinor);
        row.damageDeductionMinor = money(row.damageDeductionMinor, line.damageDeductionMinor);
        row.damageCreditMinor = money(row.damageCreditMinor, line.damageCreditMinor);
        row.netMinor = money(row.netMinor, line.totalAmountMinor);
        products.set(productKey, row);
      }
    }
  }
  return { purchaseProducts: [...products.values()], suppliers: [...suppliers.values()] };
}

type SalesBreakdown = {
  id: string; name: string; unit: string; dispatched: string; returned: string; damaged: string; sold: string; pending: string;
  grossMinor: number; returnMinor: number; damageReturnMinor: number; netMinor: number; pendingMinor: number;
};
function salesBreakdowns(records: ReportRecords) {
  const products = new Map<string, SalesBreakdown>();
  const drivers = new Map<string, SalesBreakdown>();
  for (const sale of records.sales) {
    if (sale.status !== "finalized" && sale.status !== "dispatched") continue;
    for (const line of sale.items) {
      const unit = line.piecesPerCrate ? "piece" : unitLabel(line.unit);
      for (const [map, id, name] of [[products, line.productId, line.productName], [drivers, sale.driverId, sale.driverName]] as const) {
        const key = JSON.stringify([id, unit]);
        const row = map.get(key) ?? { id, name, unit, dispatched: "0", returned: "0", damaged: "0", sold: "0", pending: "0", grossMinor: 0, returnMinor: 0, damageReturnMinor: 0, netMinor: 0, pendingMinor: 0 };
        row.name = name;
        if (sale.status === "finalized") {
          row.dispatched = addDecimalQuantities(row.dispatched, line.dispatchedQuantity);
          row.returned = addDecimalQuantities(row.returned, line.returnedQuantity ?? "0");
          row.damaged = addDecimalQuantities(row.damaged, line.damagedQuantity ?? "0");
          row.sold = addDecimalQuantities(row.sold, line.soldQuantity ?? "0");
          row.grossMinor = money(row.grossMinor, line.grossAmountMinor);
          row.returnMinor = money(row.returnMinor, line.returnAmountMinor);
          row.damageReturnMinor = money(row.damageReturnMinor, line.damageReturnAmountMinor);
          row.netMinor = money(row.netMinor, line.netSalesAmountMinor);
        } else {
          row.pending = addDecimalQuantities(row.pending, line.dispatchedQuantity);
          row.pendingMinor = money(row.pendingMinor, line.grossAmountMinor);
        }
        map.set(key, row);
      }
    }
  }
  const withRate = (row: SalesBreakdown) => ({ ...row, returnRatePercent: returnRatePercent(addDecimalQuantities(row.returned, row.damaged), row.dispatched) });
  return { salesProducts: [...products.values()].map(withRate), driverUnits: [...drivers.values()].map(withRate) };
}

export function buildReportDetails(businessDate: string, records: ReportRecords) {
  return { ...summarize(businessDate, records), ...purchaseBreakdowns(records), ...salesBreakdowns(records),
    invoices: records.purchases.filter(row => row.status === "finalized"),
    dispatches: records.sales.filter(row => row.status === "finalized" || row.status === "dispatched"),
    receipts: records.payments.filter(row => row.status === "recorded") };
}

export async function getDailyReport(businessDate: string, mode: ReportMode = "daily") {
  return buildReportDetails(businessDate, await loadRecords(businessDate, businessDate, mode));
}

export async function getDailySummary(businessDate: string) {
  return summarize(businessDate, await loadRecords(businessDate, businessDate, "daily"));
}

export function buildAnalytics(dates: string[], records: ReportRecords) {
  const buckets = new Map<string, ReportRecords>();
  for (const date of dates) buckets.set(date, { purchases: [], sales: [], payments: [] });
  for (const row of records.purchases) buckets.get(row.businessDate)?.purchases.push(row);
  for (const row of records.sales) buckets.get(row.businessDate)?.sales.push(row);
  for (const row of records.payments) buckets.get(row.businessDate)?.payments.push(row);
  const daily = dates.map(date => {
    const report = summarize(date, buckets.get(date)!);
    return { businessDate: date, netPurchasesMinor: report.purchases.netTotalMinor,
      netSalesMinor: report.sales.finalizedNetSalesTotalMinor, paymentsMinor: report.payments.totalPaidMinor,
      outstandingMinor: report.purchases.outstandingAgainstDateMinor, pendingMinor: report.sales.pendingDispatchTotalMinor };
  });
  return { startDate: dates[0], endDate: dates[dates.length - 1], summary: summarize(dates[0], records), daily,
    ...purchaseBreakdowns(records), ...salesBreakdowns(records) };
}

export async function getAnalytics(startDate: string, endDate: string, dates: string[]) {
  return buildAnalytics(dates, await loadRecords(startDate, endDate, "daily"));
}
