import assert from "node:assert/strict";
import test from "node:test";
import {
  calculatePurchaseLine,
  calculateSupplierInvoiceTotals,
  computeNearestRupeeRoundOffMinor,
  sumSignedMinorAmounts,
} from "../src/utils/purchase-calculation.ts";
import {
  buildPurchaseListFilter,
  parsePurchaseCancelInput,
  parsePurchaseEditInput,
  parsePurchaseInput,
  parsePurchaseListOptions,
} from "../src/services/purchase-service.ts";

test("LESS uses full delivered quantity and rounds to nearest paise", () => {
  assert.deepEqual(calculatePurchaseLine("10", 10000, { type: "percentage", percentage: "10" }), { grossAmountMinor: 100000, discountAmountMinor: 10000, totalAmountMinor: 90000 });
  assert.deepEqual(calculatePurchaseLine("1.5", 101, { type: "perUnit", amountMinor: 1 }), { grossAmountMinor: 152, discountAmountMinor: 2, totalAmountMinor: 150 });
  assert.deepEqual(calculatePurchaseLine("1", 101, { type: "percentage", percentage: "50" }), { grossAmountMinor: 101, discountAmountMinor: 51, totalAmountMinor: 50 });
  assert.throws(() => calculatePurchaseLine("1", 100, { type: "fixedLine", amountMinor: 101 }));
});

test("invoice input groups products by supplier and rejects duplicates within a group", () => {
  const line = { productId: "000000000000000000000001", quantity: "2", damagedQuantity: "0", unitPriceMinor: 2000, less: { type: "none" }, damageCreditMinor: 0 };
  const first = { supplierId: "000000000000000000000002", creditAppliedMinor: 0, items: [line] };
  const second = { supplierId: "000000000000000000000003", creditAppliedMinor: 0, items: [{ ...line, unitPriceMinor: 1500 }] };
  const input = { businessDate: "2026-12-30", idempotencyKey: "multi-supplier-test", suppliers: [first, second] };
  const parsed = parsePurchaseInput(input);
  assert.equal(parsed.supplierInvoiceNumber, "");
  assert.equal(parsed.suppliers.length, 2);
  assert.equal(parsed.suppliers[0].items[0].totalAmountMinor, 4000);
  assert.equal(parsed.suppliers[1].items[0].totalAmountMinor, 3000);
  assert.equal(parsePurchaseInput({ ...input, supplierInvoiceNumber: "  INV-2026-01  " }).supplierInvoiceNumber, "INV-2026-01");
  assert.throws(() => parsePurchaseInput({ ...input, supplierInvoiceNumber: 123 }));
  assert.throws(() => parsePurchaseInput({ ...input, suppliers: [first, first] }));
  assert.throws(() => parsePurchaseInput({ ...input, suppliers: [{ ...first, items: [line, line] }] }));
  assert.throws(() => parsePurchaseInput({ ...input, suppliers: [{ ...first, items: [] }] }));
  assert.throws(() => parsePurchaseInput({ ...input, suppliers: [] }));
});

test("purchase input supports crate count plus optional loose pieces", () => {
  const base = {
    productId: "000000000000000000000001",
    damagedQuantity: "3",
    unitPriceMinor: 2000,
    less: { type: "none" },
    damageCreditMinor: 0,
  };
  const wrap = (item: Record<string, unknown>) => ({
    businessDate: "2026-12-30",
    idempotencyKey: "crate-purchase-test",
    suppliers: [{ supplierId: "000000000000000000000002", creditAppliedMinor: 0, items: [item] }],
  });

  const withLoose = parsePurchaseInput(wrap({ ...base, crateCount: 2, loosePieces: 4, quantity: "28" }));
  assert.equal(withLoose.suppliers[0].items[0].crateCount, 2);
  assert.equal(withLoose.suppliers[0].items[0].loosePieces, 4);
  assert.equal(withLoose.suppliers[0].items[0].quantity?.toString(), "28");
  assert.equal(withLoose.suppliers[0].items[0].grossAmountMinor, null);

  const withoutLoose = parsePurchaseInput(wrap({ ...base, crateCount: 2 }));
  assert.equal(withoutLoose.suppliers[0].items[0].crateCount, 2);
  assert.equal(withoutLoose.suppliers[0].items[0].loosePieces, 0);
  assert.equal(withoutLoose.suppliers[0].items[0].quantity, null);

  const onlyLoose = parsePurchaseInput(wrap({ ...base, crateCount: 0, loosePieces: 5 }));
  assert.equal(onlyLoose.suppliers[0].items[0].crateCount, 0);
  assert.equal(onlyLoose.suppliers[0].items[0].loosePieces, 5);

  for (const invalid of [
    { ...base, crateCount: 0, loosePieces: 0 },
    { ...base, loosePieces: 4 },
    { ...base, crateCount: 1.5 },
    { ...base, crateCount: -1 },
    { ...base, crateCount: 2, loosePieces: -1 },
    { ...base, crateCount: 2, loosePieces: "4" },
  ]) {
    assert.throws(() => parsePurchaseInput(wrap(invalid)), { name: "ApiError" });
  }
});

test("purchase history filters validate date ranges, IDs, status, invoice search and combine clauses safely", () => {
  const supplierId = "000000000000000000000002";
  const productId = "000000000000000000000001";

  const options = parsePurchaseListOptions({
    page: "2",
    limit: "10",
    status: "finalized",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    supplierId,
    productId,
    invoiceNumber: "  PUR-001  ",
  });
  assert.deepEqual(options, {
    page: 2,
    limit: 10,
    status: "finalized",
    businessDate: undefined,
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    supplierId,
    productId,
    invoiceNumber: "PUR-001",
  });

  const filter = buildPurchaseListFilter(options) as { $and?: unknown[] };
  assert.ok(Array.isArray(filter.$and));
  assert.equal(filter.$and!.length, 5);

  assert.throws(() => parsePurchaseListOptions({ businessDate: "2026-12-01", startDate: "2026-12-01" }));
  assert.throws(() => parsePurchaseListOptions({ startDate: "2026-12-31", endDate: "2026-12-01" }));
  assert.throws(() => parsePurchaseListOptions({ status: "recorded" }));
  assert.throws(() => parsePurchaseListOptions({ supplierId: "not-an-id" }));
  assert.throws(() => parsePurchaseListOptions({ unknown: "1" }));
});

test("purchase edit and cancel validators enforce version, reason and line rules", () => {
  const edit = parsePurchaseEditInput({
    version: 0,
    businessDate: "2026-12-30",
    supplierInvoiceNumber: "  SUP-12  ",
    reason: "  Updated crate count  ",
    suppliers: [{
      supplierId: "000000000000000000000002",
      creditAppliedMinor: 0,
      items: [{
        productId: "000000000000000000000001",
        crateCount: 3,
        loosePieces: 2,
        damagedQuantity: "1",
        unitPriceMinor: 2000,
        less: { type: "none" },
        damageCreditMinor: 0,
      }],
    }],
  });
  assert.equal(edit.version, 0);
  assert.equal(edit.reason, "Updated crate count");
  assert.equal(edit.supplierInvoiceNumber, "SUP-12");
  assert.equal(edit.suppliers[0].items[0].crateCount, 3);

  assert.throws(() => parsePurchaseEditInput({ version: -1, businessDate: "2026-12-30", suppliers: [] }));
  assert.deepEqual(parsePurchaseCancelInput({ reason: "  Duplicate entry  ", version: 2 }), {
    reason: "Duplicate entry",
    version: 2,
  });
  assert.throws(() => parsePurchaseCancelInput({ reason: "   " }));
});

test("supplier trade discounts and signed round-off reconcile exact totals and reject invalid adjustments", () => {
  // Matches Seeta Foods bill: 62,582.90 - 852.96 = 61,729.94; - 1,917.50 - 1,854.38 = 57,958.06; - 0.06 = 57,958.00
  const adjusted = calculateSupplierInvoiceTotals(6172994, 191750, 185438, -6);
  assert.deepEqual(adjusted, {
    lineNetTotalMinor: 6172994,
    tradeDiscount1Minor: 191750,
    tradeDiscount2Minor: 185438,
    tradeDiscountTotalMinor: 377188,
    subTotalMinor: 5795806,
    roundOffMinor: -6,
    netTotalMinor: 5795800,
  });

  assert.equal(computeNearestRupeeRoundOffMinor(5795806), -6);
  assert.equal(computeNearestRupeeRoundOffMinor(5795850), 50);
  assert.equal(computeNearestRupeeRoundOffMinor(5795800), 0);
  assert.equal(sumSignedMinorAmounts([-6, 50, -44]), 0);

  assert.throws(() => calculateSupplierInvoiceTotals(10000, 6000, 4001, 0), /exceed/);
  assert.throws(() => calculateSupplierInvoiceTotals(10000, 10000, 0, -1), /negative/);

  const parsed = parsePurchaseInput({
    businessDate: "2026-12-31",
    idempotencyKey: "trade-discount-test",
    suppliers: [{
      supplierId: "000000000000000000000002",
      creditAppliedMinor: 0,
      tradeDiscount1Minor: 191750,
      tradeDiscount2Minor: 185438,
      roundOffMinor: -6,
      items: [{
        productId: "000000000000000000000001",
        quantity: "1",
        damagedQuantity: "0",
        unitPriceMinor: 6172994,
        less: { type: "none" },
        damageCreditMinor: 0,
      }],
    }],
  });
  assert.equal(parsed.suppliers[0].tradeDiscount1Minor, 191750);
  assert.equal(parsed.suppliers[0].tradeDiscount2Minor, 185438);
  assert.equal(parsed.suppliers[0].roundOffMinor, -6);

  assert.throws(() => parsePurchaseInput({
    businessDate: "2026-12-31",
    idempotencyKey: "bad-td-test",
    suppliers: [{
      supplierId: "000000000000000000000002",
      creditAppliedMinor: 0,
      tradeDiscount1Minor: -10,
      items: [{
        productId: "000000000000000000000001",
        quantity: "1",
        damagedQuantity: "0",
        unitPriceMinor: 1000,
        less: { type: "none" },
        damageCreditMinor: 0,
      }],
    }],
  }), { name: "ApiError" });
});
