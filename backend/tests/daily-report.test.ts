import assert from "node:assert/strict";
import test from "node:test";
import {
  addDecimalQuantities,
  buildDailyReport,
  currentIndiaBusinessDate,
  parseDailyReportQuery,
} from "../src/utils/daily-report.ts";

test("parseDailyReportQuery validates business dates and rejects unknown keys", () => {
  assert.deepEqual(parseDailyReportQuery({ businessDate: "2026-12-31" }), {
    businessDate: "2026-12-31",
  });
  assert.deepEqual(parseDailyReportQuery({}), {
    businessDate: currentIndiaBusinessDate(),
  });
  assert.throws(() => parseDailyReportQuery({ businessDate: "2026-02-29" }), { name: "ApiError" });
  assert.throws(() => parseDailyReportQuery({ businessDate: "2026-12-31", extra: "1" }), {
    name: "ApiError",
  });
});

test("addDecimalQuantities uses exact decimal math without floating-point drift", () => {
  assert.equal(addDecimalQuantities("0.1", "0.2"), "0.3");
  assert.equal(addDecimalQuantities("12.50", "2.5"), "15");
  assert.equal(addDecimalQuantities("0", "0.000"), "0");
});

test("buildDailyReport separates purchases, damage credits, payments, finalized sales, pending dispatches, and driver summaries", () => {
  const report = buildDailyReport({
    businessDate: "2026-12-31",
    purchases: [
      {
        id: "p1",
        currency: "INR",
        status: "finalized",
        grossTotalMinor: 500000,
        damageTotalMinor: 0,
        discountTotalMinor: 50000,
        tradeDiscount1TotalMinor: 10000,
        tradeDiscount2TotalMinor: 5000,
        roundOffTotalMinor: -6,
        netTotalMinor: 434994,
        creditEarnedMinor: 10000,
        creditAppliedMinor: 5000,
        payableMinor: 429994,
        paidMinor: 200000,
      },
      {
        id: "p2",
        currency: "INR",
        status: "finalized",
        grossTotalMinor: 100000,
        damageTotalMinor: 0,
        discountTotalMinor: 0,
        netTotalMinor: 100000,
        creditEarnedMinor: 0,
        creditAppliedMinor: 0,
        payableMinor: 100000,
        paidMinor: 100000,
      },
      {
        id: "p3",
        currency: "INR",
        status: "draft",
        grossTotalMinor: 999999,
        damageTotalMinor: 0,
        discountTotalMinor: 0,
        netTotalMinor: 999999,
        creditEarnedMinor: 0,
        creditAppliedMinor: 0,
        payableMinor: 999999,
        paidMinor: 0,
      },
      {
        id: "p4",
        currency: "INR",
        status: "cancelled",
        grossTotalMinor: 50000,
        damageTotalMinor: 0,
        discountTotalMinor: 0,
        netTotalMinor: 50000,
        creditEarnedMinor: 0,
        creditAppliedMinor: 0,
        payableMinor: 50000,
        paidMinor: 0,
      },
    ],
    payments: [
      { currency: "INR", status: "recorded", amountMinor: 350000 },
      { currency: "INR", status: "cancelled", amountMinor: 99999 },
    ],
    driverSales: [
      {
        driverId: "d1",
        driverName: "Ramesh",
        currency: "INR",
        status: "finalized",
        grossTotalMinor: 200000,
        returnTotalMinor: 20000,
        netSalesTotalMinor: 180000,
        createdAt: "2026-12-31T04:00:00.000Z",
        items: [
          { unit: "piece", dispatchedQuantity: "100", returnedQuantity: "10", soldQuantity: "90" },
          { unit: "crate", dispatchedQuantity: "2", returnedQuantity: "0.5", soldQuantity: "1.5" },
        ],
      },
      {
        driverId: "d1",
        driverName: "Ramesh K.",
        currency: "INR",
        status: "dispatched",
        grossTotalMinor: 75000,
        returnTotalMinor: null,
        netSalesTotalMinor: null,
        createdAt: "2026-12-31T06:00:00.000Z",
        items: [{ unit: "piece", dispatchedQuantity: "30", returnedQuantity: null, soldQuantity: null }],
      },
      {
        driverId: "d2",
        driverName: "Suresh",
        currency: "INR",
        status: "finalized",
        grossTotalMinor: 100000,
        returnTotalMinor: 10000,
        netSalesTotalMinor: 90000,
        createdAt: "2026-12-31T05:00:00.000Z",
        items: [{ unit: "Piece", dispatchedQuantity: "50", returnedQuantity: "5", soldQuantity: "45" }],
      },
      {
        driverId: "d3",
        driverName: "Cancelled Driver",
        currency: "INR",
        status: "cancelled",
        grossTotalMinor: 400000,
        returnTotalMinor: 0,
        netSalesTotalMinor: 400000,
        createdAt: "2026-12-31T07:00:00.000Z",
        items: [{ unit: "piece", dispatchedQuantity: "200", returnedQuantity: "0", soldQuantity: "200" }],
      },
    ],
  });

  assert.deepEqual(report.purchases, {
    invoiceCount: 2,
    draftCount: 1,
    cancelledCount: 1,
    grossTotalMinor: 600000,
    discountTotalMinor: 50000,
    tradeDiscountTotalMinor: 15000,
    roundOffTotalMinor: -6,
    damageDeductionTotalMinor: 0,
    netTotalMinor: 534994,
    damageCreditEarnedMinor: 10000,
    priorCreditAppliedMinor: 5000,
    payableTotalMinor: 529994,
    paidAgainstDateMinor: 300000,
    outstandingAgainstDateMinor: 229994,
  });

  assert.deepEqual(report.payments, {
    receiptCount: 1,
    cancelledCount: 1,
    totalPaidMinor: 350000,
  });

  assert.deepEqual(report.sales, {
    finalizedCount: 2,
    pendingCount: 1,
    cancelledCount: 1,
    finalizedGrossTotalMinor: 300000,
    finalizedReturnTotalMinor: 30000,
    finalizedDamageReturnTotalMinor: 0,
    finalizedNetSalesTotalMinor: 270000,
    pendingDispatchTotalMinor: 75000,
    finalizedQuantitiesByUnit: [
      { unit: "crate", dispatched: "2", returned: "0.5", damaged: "0", sold: "1.5" },
      { unit: "piece", dispatched: "150", returned: "15", damaged: "0", sold: "135" },
    ],
    pendingQuantitiesByUnit: [{ unit: "piece", dispatched: "30" }],
  });

  assert.deepEqual(report.drivers, [
    {
      driverId: "d1",
      driverName: "Ramesh K.",
      finalizedCount: 1,
      pendingCount: 1,
      finalizedGrossTotalMinor: 200000,
      finalizedReturnTotalMinor: 20000,
      finalizedDamageReturnTotalMinor: 0,
      finalizedNetSalesTotalMinor: 180000,
      pendingDispatchTotalMinor: 75000,
    },
    {
      driverId: "d2",
      driverName: "Suresh",
      finalizedCount: 1,
      pendingCount: 0,
      finalizedGrossTotalMinor: 100000,
      finalizedReturnTotalMinor: 10000,
      finalizedDamageReturnTotalMinor: 0,
      finalizedNetSalesTotalMinor: 90000,
      pendingDispatchTotalMinor: 0,
    },
  ]);

  assert.equal(report.salesMinusPurchasesMinor, -264994);
});

test("buildDailyReport rejects mixed currencies and overpaid invoices", () => {
  assert.throws(
    () =>
      buildDailyReport({
        businessDate: "2026-12-31",
        purchases: [],
        payments: [{ currency: "USD", status: "recorded", amountMinor: 100 }],
        driverSales: [],
      }),
    { name: "ApiError" },
  );

  assert.throws(
    () =>
      buildDailyReport({
        businessDate: "2026-12-31",
        purchases: [
          {
            id: "p1",
            currency: "INR",
            status: "finalized",
            grossTotalMinor: 1000,
            damageTotalMinor: 0,
            discountTotalMinor: 0,
            netTotalMinor: 1000,
            creditEarnedMinor: 0,
            creditAppliedMinor: 0,
            payableMinor: 1000,
            paidMinor: 1001,
          },
        ],
        payments: [],
        driverSales: [],
      }),
    /exceed/i,
  );
});
