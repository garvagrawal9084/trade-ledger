import assert from "node:assert/strict";
import test from "node:test";
import { buildAnalytics, buildReportDetails, type ReportRecords } from "../src/services/report-service.ts";
import { returnRatePercent } from "../src/utils/daily-report.ts";
import { parseAnalyticsQuery } from "../src/utils/report-range.ts";

const day = "2026-12-31";
const nextDay = "2027-01-01";
const records: ReportRecords = {
  purchases: [{ id: "invoice", invoiceNumber: "PUR-1", businessDate: day, supplierName: "Supplier", supplierCount: 1,
    supplierInvoiceNumber: null, status: "finalized", version: 0, auditLogs: [], currency: "INR", grossTotalMinor: 1000, discountTotalMinor: 100,
    damageTotalMinor: 0, tradeDiscount1TotalMinor: 0, tradeDiscount2TotalMinor: 0, roundOffTotalMinor: 0, netTotalMinor: 900, creditEarnedMinor: 50, creditAppliedMinor: 100, payableMinor: 800,
    paidMinor: 300, outstandingMinor: 500, payments: [],
    suppliers: [{ supplierId: "supplier", supplierName: "Supplier", supplierInvoiceNumber: null,
      tradeDiscount1Minor: 0, tradeDiscount2Minor: 0, roundOffMinor: 0, netTotalMinor: 900,
      creditEarnedMinor: 50, creditAppliedMinor: 100, payableMinor: 800, paidMinor: 300, outstandingMinor: 500,
      creditBalanceMinor: 50, items: [{ supplierId: "supplier", productId: "product", productName: "Bread", unit: "crate",
        piecesPerCrate: 10, crateCount: 1, loosePieces: 0, quantity: "10", damagedQuantity: "1", unitPriceMinor: 100,
        less: { type: "percentage", percentage: "10", amountMinor: null }, damageTreatment: "reportedOnly", grossAmountMinor: 1000,
        damageDeductionMinor: 0, discountAmountMinor: 100, totalAmountMinor: 900, damageCreditMinor: 50 }] }],
    items: [],
  }],
  sales: [],
  payments: [{ id: "payment", businessDate: nextDay, receiptNumber: "PAY-1", supplierName: "Supplier", currency: "INR", status: "recorded", amountMinor: 300 },
    { id: "cancelled", businessDate: nextDay, receiptNumber: "PAY-2", supplierName: "Supplier", currency: "INR", status: "cancelled", amountMinor: 999 }],
};
const settled: ReportRecords["sales"][number] = { id: "sale", dispatchNumber: "DSP-1", businessDate: day, driverId: "driver", driverName: "Driver", areaId: null, areaName: null,
  currency: "INR", status: "finalized", itemCount: 1, grossTotalMinor: 1000, returnTotalMinor: 200, damageReturnTotalMinor: 100, netSalesTotalMinor: 700,
  version: 0, createdAt: `${day}T00:00:00Z`, updatedAt: `${day}T00:00:00Z`, items: [{ productId: "product", productName: "Bread", unit: "crate", piecesPerCrate: 10, crateCount: 1, loosePieces: 0, saleUnitPriceMinor: 100,
    dispatchedQuantity: "10", returnedQuantity: "2", damagedQuantity: "1", soldQuantity: "7", grossAmountMinor: 1000, returnAmountMinor: 200, damageReturnAmountMinor: 100, netSalesAmountMinor: 700, handedOverQuantity: "0", remainingDamageQuantity: "1" }] };
records.sales.push(settled, { ...settled, id: "pending", businessDate: nextDay, status: "dispatched", grossTotalMinor: 500, returnTotalMinor: null, damageReturnTotalMinor: null, netSalesTotalMinor: null,
  items: [{ ...settled.items[0], unit: "crate", piecesPerCrate: null, crateCount: null, loosePieces: null, dispatchedQuantity: "5", returnedQuantity: null, damagedQuantity: null, soldQuantity: null, grossAmountMinor: 500, returnAmountMinor: null, damageReturnAmountMinor: null, netSalesAmountMinor: null, remainingDamageQuantity: null }] },
  { ...settled, id: "cancelled", status: "cancelled" });

test("validates inclusive dates across year boundaries and rejects excessive or invalid ranges", () => {
  assert.deepEqual(parseAnalyticsQuery({ startDate: day, endDate: nextDay }).dates, [day, nextDay]);
  assert.throws(() => parseAnalyticsQuery({ startDate: nextDay, endDate: day }));
  assert.throws(() => parseAnalyticsQuery({ startDate: "2026-02-29", endDate: day }));
  assert.throws(() => parseAnalyticsQuery({ startDate: "2025-01-01", endDate: day }));
  assert.equal(parseAnalyticsQuery({ startDate: "2024-01-01", endDate: "2024-12-31" }).dates.length, 366);
  assert.equal(returnRatePercent("1", "3"), 33.33);
  assert.equal(returnRatePercent("0", "0"), null);
});

test("historical totals reconcile to saved records and exclude pending and cancelled sales", () => {
  const report = buildAnalytics([day, nextDay, "2027-01-02"], records);
  assert.equal(report.summary.purchases.netTotalMinor, 900);
  assert.equal(report.summary.purchases.outstandingAgainstDateMinor, 500);
  assert.equal(report.summary.payments.totalPaidMinor, 300);
  assert.equal(report.summary.sales.finalizedNetSalesTotalMinor, 700);
  assert.equal(report.summary.sales.pendingDispatchTotalMinor, 500);
  assert.deepEqual(report.daily.map(row => [row.netPurchasesMinor, row.netSalesMinor, row.paymentsMinor, row.outstandingMinor]), [[900, 700, 0, 500], [0, 0, 300, 0], [0, 0, 0, 0]]);
  assert.equal(report.purchaseProducts[0].unit, "piece");
  assert.equal(report.purchaseProducts[0].damageCreditMinor, 50);
  assert.equal(report.suppliers[0].outstandingMinor, 500);
  assert.equal(report.salesProducts.length, 2);
  assert.equal(report.salesProducts[0].unit, "piece");
  assert.equal(report.salesProducts[0].returnRatePercent, 30);
  assert.equal(report.salesProducts[0].damaged, "1");
  assert.equal(report.salesProducts[0].damageReturnMinor, 100);
  assert.equal(report.summary.sales.finalizedDamageReturnTotalMinor, 100);
  assert.equal(report.salesProducts[1].returnRatePercent, null);
  assert.equal(report.salesProducts[1].pending, "5");
  const daily = buildReportDetails(day, { purchases: records.purchases, sales: records.sales.filter(row => row.businessDate === day), payments: [] });
  assert.equal(daily.dispatches.length, 1);
  assert.equal(daily.invoices.length, 1);
  assert.equal(daily.sales.finalizedNetSalesTotalMinor, daily.salesProducts[0].netMinor);
});
