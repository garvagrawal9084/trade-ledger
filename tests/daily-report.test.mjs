import assert from "node:assert/strict";
import test from "node:test";
import { createLedgerStore } from "../src/stores/ledger-store-factory.ts";
import {
  currentBusinessDate,
  isBusinessDate,
  shiftBusinessDate,
} from "../src/features/purchases/business-date.ts";
import {
  aggregateClientDailyReport,
  decodeDailyReport,
  formatSignedMoneyDelta,
} from "../src/features/dashboard/daily-report.ts";

test("shiftBusinessDate crosses month, leap-year, and year boundaries safely", () => {
  assert.equal(shiftBusinessDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftBusinessDate("2027-01-01", -1), "2026-12-31");
  assert.equal(shiftBusinessDate("2028-02-28", 1), "2028-02-29");
  assert.equal(shiftBusinessDate("2026-02-28", 1), "2026-03-01");
  assert.equal(shiftBusinessDate("invalid", -1), "invalid");
});

test("decodeDailyReport validates server payloads including signed differences", () => {
  const validPayload = {
    data: {
      businessDate: "2026-12-31",
      currency: "INR",
      purchases: {
        invoiceCount: 1,
        draftCount: 0,
        cancelledCount: 0,
        grossTotalMinor: 50000,
        discountTotalMinor: 5000,
        damageDeductionTotalMinor: 0,
        netTotalMinor: 45000,
        damageCreditEarnedMinor: 2000,
        priorCreditAppliedMinor: 1000,
        payableTotalMinor: 44000,
        paidAgainstDateMinor: 10000,
        outstandingAgainstDateMinor: 34000,
      },
      payments: {
        receiptCount: 1,
        cancelledCount: 0,
        totalPaidMinor: 25000,
      },
      sales: {
        finalizedCount: 1,
        pendingCount: 1,
        cancelledCount: 0,
        finalizedGrossTotalMinor: 30000,
        finalizedReturnTotalMinor: 5000,
        finalizedNetSalesTotalMinor: 25000,
        pendingDispatchTotalMinor: 15000,
        finalizedQuantitiesByUnit: [{ unit: "piece", dispatched: "30", returned: "5", sold: "25" }],
        pendingQuantitiesByUnit: [{ unit: "crate", dispatched: "1" }],
      },
      drivers: [
        {
          driverId: "d1",
          driverName: "Ramesh",
          finalizedCount: 1,
          pendingCount: 1,
          finalizedGrossTotalMinor: 30000,
          finalizedReturnTotalMinor: 5000,
          finalizedNetSalesTotalMinor: 25000,
          pendingDispatchTotalMinor: 15000,
        },
      ],
      salesMinusPurchasesMinor: -20000,
    },
  };

  const decoded = decodeDailyReport(validPayload);
  assert.equal(decoded.salesMinusPurchasesMinor, -20000);
  assert.equal(decoded.purchases.tradeDiscountTotalMinor, 0);
  assert.equal(decoded.purchases.roundOffTotalMinor, 0);
  assert.equal(decoded.purchases.damageCreditEarnedMinor, 2000);
  assert.equal(decoded.sales.pendingDispatchTotalMinor, 15000);
  const withAdjustments = decodeDailyReport({
    data: {
      ...validPayload.data,
      purchases: {
        ...validPayload.data.purchases,
        tradeDiscountTotalMinor: 377188,
        roundOffTotalMinor: -6,
      },
    },
  });
  assert.equal(withAdjustments.purchases.tradeDiscountTotalMinor, 377188);
  assert.equal(withAdjustments.purchases.roundOffTotalMinor, -6);
  assert.throws(() => decodeDailyReport({ data: {} }));
  assert.throws(() => decodeDailyReport({ ...validPayload, data: { ...validPayload.data, drivers: "bad" } }));
});

test("aggregateClientDailyReport matches server rules and flags missing purchase breakdowns", () => {
  const { report, missingPurchaseBreakdown } = aggregateClientDailyReport({
    businessDate: "2026-12-31",
    purchases: [
      {
        status: "finalized",
        grossTotalMinor: null,
        damageTotalMinor: null,
        discountTotalMinor: null,
        netTotalMinor: 40000,
        creditEarnedMinor: 3000,
        creditAppliedMinor: 1000,
        payableMinor: 39000,
        paidMinor: 10000,
        outstandingMinor: 29000,
      },
    ],
    payments: [
      { status: "recorded", amountMinor: 15000 },
      { status: "cancelled", amountMinor: 5000 },
    ],
    driverSales: [
      {
        driverId: "d1",
        driverName: "Asha",
        status: "finalized",
        grossTotalMinor: 60000,
        returnTotalMinor: 10000,
        netSalesTotalMinor: 50000,
        createdAt: "2026-12-31T04:00:00.000Z",
        items: [{ unit: "piece", dispatchedQuantity: "60", returnedQuantity: "10", soldQuantity: "50" }],
      },
      {
        driverId: "d1",
        driverName: "Asha",
        status: "dispatched",
        grossTotalMinor: 20000,
        returnTotalMinor: null,
        netSalesTotalMinor: null,
        createdAt: "2026-12-31T05:00:00.000Z",
        items: [{ unit: "crate", dispatchedQuantity: "2", returnedQuantity: null, soldQuantity: null }],
      },
    ],
  });

  assert.equal(missingPurchaseBreakdown, true);
  assert.equal(report.purchases.netTotalMinor, 40000);
  assert.equal(report.purchases.damageCreditEarnedMinor, 3000);
  assert.equal(report.payments.totalPaidMinor, 15000);
  assert.equal(report.sales.finalizedNetSalesTotalMinor, 50000);
  assert.equal(report.sales.pendingDispatchTotalMinor, 20000);
  assert.equal(report.salesMinusPurchasesMinor, 10000);
  assert.equal(report.drivers.length, 1);
  assert.equal(report.sales.finalizedQuantitiesByUnit[0].unit, "piece");
  assert.equal(report.sales.pendingQuantitiesByUnit[0].unit, "crate");
});

test("formatSignedMoneyDelta formats positive, zero, and negative comparisons clearly", () => {
  const fmt = (value) => `₹${(value / 100).toFixed(2)}`;
  assert.equal(formatSignedMoneyDelta(250, fmt), "+₹2.50");
  assert.equal(formatSignedMoneyDelta(0, fmt), "₹0.00");
  assert.equal(formatSignedMoneyDelta(-250, fmt), "−₹2.50");
});

test("createLedgerStore updates shared date and report revision safely", () => {
  const store = createLedgerStore({
    currentBusinessDate,
    isBusinessDate,
    shiftBusinessDate,
  });

  const initialRevision = store.getState().reportRevision;
  store.getState().setBusinessDate("2026-12-15");
  assert.equal(store.getState().selectedBusinessDate, "2026-12-15");

  store.getState().setBusinessDate("2026-02-30");
  assert.equal(store.getState().selectedBusinessDate, "2026-12-15");

  store.getState().stepBusinessDate(-1);
  assert.equal(store.getState().selectedBusinessDate, "2026-12-14");

  store.getState().markReportsDirty();
  assert.equal(store.getState().reportRevision, initialRevision + 1);

  store.getState().resetToToday();
  assert.equal(store.getState().selectedBusinessDate, currentBusinessDate());
});
