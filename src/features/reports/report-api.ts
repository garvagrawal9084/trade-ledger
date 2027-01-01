import { apiScreenRead, ApiError, readObject } from "@/services/api";
import { decodeDailyReport, type DailyReport } from "@/features/dashboard/daily-report";
import { readPurchaseDetail, type PurchaseDetail } from "@/features/purchases/purchase-api";
import { readDriverSaleDetail, type DriverSaleDetail } from "@/features/sales/driver-sale-api";

export type ReportMode = "daily" | "purchases" | "sales";
export const reportTitles: Record<ReportMode, string> = { daily: "Daily summary", purchases: "Purchase report", sales: "Sales report" };
export type PurchaseProduct = {
  productId: string; productName: string; unit: string; quantity: string; damaged: string;
  grossMinor: number; discountMinor: number; damageDeductionMinor: number; damageCreditMinor: number; netMinor: number;
};
export type SupplierTotals = { supplierId: string | null; supplierName: string; netMinor: number; payableMinor: number; paidMinor: number; outstandingMinor: number };
export type SalesBreakdown = {
  id: string; name: string; unit: string; dispatched: string; returned: string; damaged: string; sold: string; pending: string;
  grossMinor: number; returnMinor: number; damageReturnMinor: number; netMinor: number; pendingMinor: number; returnRatePercent: number | null;
};
export type Receipt = { id: string; businessDate: string; receiptNumber: string; supplierName: string | null; amountMinor: number };
export type TrendDay = { businessDate: string; netPurchasesMinor: number; netSalesMinor: number; paymentsMinor: number; outstandingMinor: number; pendingMinor: number };
export type Breakdowns = { purchaseProducts: PurchaseProduct[]; suppliers: SupplierTotals[]; salesProducts: SalesBreakdown[]; driverUnits: SalesBreakdown[] };
export type DetailedReport = Breakdowns & { summary: DailyReport; invoices: PurchaseDetail[]; dispatches: DriverSaleDetail[]; receipts: Receipt[] };
export type Analytics = Breakdowns & { startDate: string; endDate: string; summary: DailyReport; daily: TrendDay[] };

function invalid(): never { throw new ApiError("The server returned an invalid report.", "INVALID_RESPONSE"); }
function string(value: unknown): string { return typeof value === "string" ? value : invalid(); }
function nullableString(value: unknown) { return value === null ? null : string(value); }
function minor(value: unknown): number { return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : invalid(); }
function quantity(value: unknown): string { return typeof value === "string" && /^\d+(?:\.\d+)?$/i.test(value) ? value : invalid(); }
function list<T>(value: unknown, read: (row: Record<string, unknown>) => T): T[] {
  if (!Array.isArray(value)) return invalid();
  return value.map(entry => read(readObject(entry)));
}
function readSales(row: Record<string, unknown>): SalesBreakdown {
  const rate = row.returnRatePercent;
  if (rate !== null && (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > 100)) return invalid();
  return { id: string(row.id), name: string(row.name), unit: string(row.unit), dispatched: quantity(row.dispatched), returned: quantity(row.returned), damaged: quantity(row.damaged ?? "0"), sold: quantity(row.sold), pending: quantity(row.pending), grossMinor: minor(row.grossMinor), returnMinor: minor(row.returnMinor), damageReturnMinor: minor(row.damageReturnMinor ?? 0), netMinor: minor(row.netMinor), pendingMinor: minor(row.pendingMinor), returnRatePercent: rate };
}
function readBreakdowns(data: Record<string, unknown>): Breakdowns {
  return {
    purchaseProducts: list(data.purchaseProducts, row => ({ productId: string(row.productId), productName: string(row.productName), unit: string(row.unit), quantity: quantity(row.quantity), damaged: quantity(row.damaged), grossMinor: minor(row.grossMinor), discountMinor: minor(row.discountMinor), damageDeductionMinor: minor(row.damageDeductionMinor), damageCreditMinor: minor(row.damageCreditMinor), netMinor: minor(row.netMinor) })),
    suppliers: list(data.suppliers, row => ({ supplierId: nullableString(row.supplierId), supplierName: string(row.supplierName), netMinor: minor(row.netMinor), payableMinor: minor(row.payableMinor), paidMinor: minor(row.paidMinor), outstandingMinor: minor(row.outstandingMinor) })),
    salesProducts: list(data.salesProducts, readSales), driverUnits: list(data.driverUnits, readSales),
  };
}
export function getDetailedReport(mode: ReportMode, date: string, signal?: AbortSignal): Promise<DetailedReport> {
  return apiScreenRead(`/reports/${mode}?businessDate=${encodeURIComponent(date)}`, payload => {
    const data = readObject(readObject(payload).data);
    const summary = decodeDailyReport(payload);
    if (summary.businessDate !== date) return invalid();
    return { summary, ...readBreakdowns(data), invoices: list(data.invoices, readPurchaseDetail), dispatches: list(data.dispatches, readDriverSaleDetail),
      receipts: list(data.receipts, row => ({ id: string(row.id), businessDate: string(row.businessDate), receiptNumber: string(row.receiptNumber), supplierName: nullableString(row.supplierName), amountMinor: minor(row.amountMinor) })) };
  }, signal);
}
export function getAnalytics(startDate: string, endDate: string, signal?: AbortSignal): Promise<Analytics> {
  return apiScreenRead(`/analytics?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`, payload => {
    const data = readObject(readObject(payload).data);
    if (data.startDate !== startDate || data.endDate !== endDate) return invalid();
    return { startDate, endDate, summary: decodeDailyReport({ data: data.summary }), ...readBreakdowns(data),
      daily: list(data.daily, row => ({ businessDate: string(row.businessDate), netPurchasesMinor: minor(row.netPurchasesMinor), netSalesMinor: minor(row.netSalesMinor), paymentsMinor: minor(row.paymentsMinor), outstandingMinor: minor(row.outstandingMinor), pendingMinor: minor(row.pendingMinor) })) };
  }, signal);
}
