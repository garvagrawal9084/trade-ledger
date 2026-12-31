import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateDispatchLine,
  calculateSettledLine,
  compareDecimals,
  dispatchMatchesCreateInput,
  normalizeDecimalQuantity,
  parseDriverSaleCancelInput,
  parseDriverSaleCreateInput,
  parseDriverSaleEditInput,
  parseDriverSaleListOptions,
  parseDriverSaleSettleInput,
  subtractDecimals,
} from "../src/utils/driver-sale-calculation.ts";

const driverId = "000000000000000000000001";
const areaId = "000000000000000000000002";
const otherAreaId = "000000000000000000000003";
const productA = "000000000000000000000010";
const productB = "000000000000000000000020";

test("decimal arithmetic and rounding compute exact driver dispatch and settled line totals", () => {
  assert.equal(normalizeDecimalQuantity("010.500"), "10.5");
  assert.equal(normalizeDecimalQuantity("0.00"), "0");
  assert.equal(compareDecimals("10.5", "10.50"), 0);
  assert.equal(compareDecimals("9.99", "10"), -1);
  assert.equal(subtractDecimals("50", "8"), "42");
  assert.equal(subtractDecimals("10.5", "2.75"), "7.75");
  assert.equal(subtractDecimals("1.25", "1.25"), "0");
  assert.throws(() => subtractDecimals("5", "5.1"));

  assert.deepEqual(calculateDispatchLine("50", 2000), {
    dispatchedQuantity: "50",
    grossAmountMinor: 100000,
  });

  // 50 dispatched @ ₹20, 8 returned => 42 sold, ₹160 return, ₹840 net sales
  assert.deepEqual(calculateSettledLine("50", "8", 2000), {
    dispatchedQuantity: "50",
    returnedQuantity: "8",
    damagedQuantity: "0",
    soldQuantity: "42",
    grossAmountMinor: 100000,
    returnAmountMinor: 16000,
    damageReturnAmountMinor: 0,
    netSalesAmountMinor: 84000,
  });

  // Fractional rounding stays reconciled: return + netSales === gross
  assert.deepEqual(calculateSettledLine("1.4", "0.7", 1), {
    dispatchedQuantity: "1.4",
    returnedQuantity: "0.7",
    damagedQuantity: "0",
    soldQuantity: "0.7",
    grossAmountMinor: 1,
    returnAmountMinor: 1,
    damageReturnAmountMinor: 0,
    netSalesAmountMinor: 0,
  });

  // Full return => sold 0, net sales 0
  assert.deepEqual(calculateSettledLine("12", "12", 2500), {
    dispatchedQuantity: "12",
    returnedQuantity: "12",
    damagedQuantity: "0",
    soldQuantity: "0",
    grossAmountMinor: 30000,
    returnAmountMinor: 30000,
    damageReturnAmountMinor: 0,
    netSalesAmountMinor: 0,
  });
});

test("create dispatch validation enforces date, driver, area, idempotency key, unique products and positive quantities", () => {
  const valid = parseDriverSaleCreateInput({
    businessDate: "2026-12-30",
    driverId,
    areaId,
    idempotencyKey: "  dispatch-key-1  ",
    items: [
      { productId: productA, dispatchedQuantity: "050.0", saleUnitPriceMinor: 2000 },
      { productId: productB, dispatchedQuantity: "12.5", saleUnitPriceMinor: 3500 },
    ],
  });
  assert.equal(valid.idempotencyKey, "dispatch-key-1");
  assert.equal(valid.areaId, areaId);
  assert.equal(valid.items[0].dispatchedQuantity, "50");
  assert.equal(valid.items[1].dispatchedQuantity, "12.5");

  assert.equal(
    dispatchMatchesCreateInput(
      {
        businessDate: "2026-12-30",
        driverId: driverId.toUpperCase(),
        areaId: areaId.toUpperCase(),
        items: [
          { productId: productB, dispatchedQuantity: "12.50", saleUnitPriceMinor: 3500 },
          { productId: productA, dispatchedQuantity: "50", saleUnitPriceMinor: 2000 },
        ],
      },
      valid,
    ),
    true,
  );
  assert.equal(
    dispatchMatchesCreateInput(
      {
        businessDate: "2026-12-30",
        driverId,
        areaId: otherAreaId,
        items: [
          { productId: productB, dispatchedQuantity: "12.50", saleUnitPriceMinor: 3500 },
          { productId: productA, dispatchedQuantity: "50", saleUnitPriceMinor: 2000 },
        ],
      },
      valid,
    ),
    false,
  );
  assert.equal(
    dispatchMatchesCreateInput(
      {
        businessDate: "2026-12-30",
        driverId,
        areaId,
        items: [
          { productId: productA, dispatchedQuantity: "49", saleUnitPriceMinor: 2000 },
          { productId: productB, dispatchedQuantity: "12.5", saleUnitPriceMinor: 3500 },
        ],
      },
      valid,
    ),
    false,
  );

  // Reject invalid date, missing area, zero quantity, duplicate products, unknown fields
  assert.throws(() => parseDriverSaleCreateInput({ businessDate: "2026-12-30", driverId, idempotencyKey: "k", items: [{ productId: productA, dispatchedQuantity: "1", saleUnitPriceMinor: 100 }] }));
  assert.throws(() => parseDriverSaleCreateInput({ businessDate: "2026-02-30", driverId, areaId, idempotencyKey: "k", items: [{ productId: productA, dispatchedQuantity: "1", saleUnitPriceMinor: 100 }] }));
  assert.throws(() => parseDriverSaleCreateInput({ businessDate: "2026-12-30", driverId, areaId, idempotencyKey: "k", items: [{ productId: productA, dispatchedQuantity: "0", saleUnitPriceMinor: 100 }] }));
  assert.throws(() => parseDriverSaleCreateInput({ businessDate: "2026-12-30", driverId, areaId, idempotencyKey: "k", items: [{ productId: productA, dispatchedQuantity: "1", saleUnitPriceMinor: 100 }, { productId: productA, dispatchedQuantity: "2", saleUnitPriceMinor: 100 }] }));
  assert.throws(() => parseDriverSaleCreateInput({ businessDate: "2026-12-30", driverId, areaId, idempotencyKey: "k", extra: true, items: [{ productId: productA, dispatchedQuantity: "1", saleUnitPriceMinor: 100 }] }));
  assert.throws(() => parseDriverSaleCreateInput({ businessDate: "2026-12-30", driverId, areaId, idempotencyKey: "k", items: [] }));
});

test("settle, edit, cancel and list option validators reject invalid inputs", () => {
  const settle = parseDriverSaleSettleInput({
    version: 0,
    items: [{ productId: productA, returnedQuantity: "0.00" }],
  });
  assert.equal(settle.items[0].returnedQuantity, "0");
  assert.throws(() => parseDriverSaleSettleInput({ version: -1, items: [{ productId: productA, returnedQuantity: "0" }] }));
  assert.throws(() => parseDriverSaleSettleInput({ version: 0, items: [{ productId: productA, returnedQuantity: null }] }));
  assert.throws(() => parseDriverSaleSettleInput({ version: 0, items: [] }));

  const editOpen = parseDriverSaleEditInput({
    version: 0,
    businessDate: "2026-12-30",
    items: [{ productId: productA, dispatchedQuantity: "25", saleUnitPriceMinor: 2200 }],
  });
  assert.equal(editOpen.reason, "");
  assert.equal(editOpen.items[0].returnedQuantity, undefined);

  const editFinal = parseDriverSaleEditInput({
    version: 1,
    businessDate: "2026-12-30",
    driverId,
    areaId,
    reason: "  Wrong bread count  ",
    items: [{ productId: productA, dispatchedQuantity: "25", returnedQuantity: "5", saleUnitPriceMinor: 2200 }],
  });
  assert.equal(editFinal.reason, "Wrong bread count");
  assert.equal(editFinal.areaId, areaId);
  assert.equal(editFinal.items[0].returnedQuantity, "5");
  assert.throws(() =>
    parseDriverSaleEditInput({
      version: 1,
      businessDate: "2026-12-30",
      items: [{ productId: productA, dispatchedQuantity: "5", returnedQuantity: "6", saleUnitPriceMinor: 2200 }],
    }),
  );

  assert.deepEqual(parseDriverSaleCancelInput({ reason: "  Duplicate entry  ", version: 2 }), {
    reason: "Duplicate entry",
    version: 2,
  });
  assert.throws(() => parseDriverSaleCancelInput({ reason: "   " }));

  assert.deepEqual(parseDriverSaleListOptions({ status: "dispatched", page: "2", limit: "15", driverId, areaId, businessDate: "2026-12-30" }), {
    page: 2,
    limit: 15,
    driverId,
    areaId,
    status: "dispatched",
    businessDate: "2026-12-30",
  });
  assert.throws(() => parseDriverSaleListOptions({ status: "draft" }));
  assert.throws(() => parseDriverSaleListOptions({ limit: "101" }));
});

test("driver dispatches validate crate counts and Phase 2 good plus damaged returns", () => {
  assert.deepEqual(calculateSettledLine("50", "6", 2000, "2"), {
    dispatchedQuantity: "50",
    returnedQuantity: "6",
    damagedQuantity: "2",
    soldQuantity: "42",
    grossAmountMinor: 100000,
    returnAmountMinor: 12000,
    damageReturnAmountMinor: 4000,
    netSalesAmountMinor: 84000,
  });
  assert.deepEqual(calculateSettledLine("1.4", "0.7", 1, "0.7"), {
    dispatchedQuantity: "1.4",
    returnedQuantity: "0.7",
    damagedQuantity: "0.7",
    soldQuantity: "0",
    grossAmountMinor: 1,
    returnAmountMinor: 1,
    damageReturnAmountMinor: 0,
    netSalesAmountMinor: 0,
  });
  assert.throws(() => calculateSettledLine("10", "6", 2000, "5"));

  const crateDispatch = parseDriverSaleCreateInput({
    businessDate: "2026-12-31",
    driverId,
    areaId,
    idempotencyKey: "crate-dsp-1",
    items: [{ productId: productA, crateCount: 2, loosePieces: 4, saleUnitPriceMinor: 2000 }],
  });
  assert.equal(crateDispatch.items[0].crateCount, 2);
  assert.equal(crateDispatch.items[0].loosePieces, 4);
  assert.equal(crateDispatch.items[0].dispatchedQuantity, null);

  assert.equal(
    dispatchMatchesCreateInput(
      {
        businessDate: "2026-12-31",
        driverId,
        areaId,
        items: [{ productId: productA, dispatchedQuantity: "28", crateCount: 2, loosePieces: 4, saleUnitPriceMinor: 2000 }],
      },
      crateDispatch,
    ),
    true,
  );
  assert.equal(
    dispatchMatchesCreateInput(
      {
        businessDate: "2026-12-31",
        driverId,
        areaId,
        items: [{ productId: productA, dispatchedQuantity: "28", crateCount: 2, loosePieces: 3, saleUnitPriceMinor: 2000 }],
      },
      crateDispatch,
    ),
    false,
  );

  const settleWithDamage = parseDriverSaleSettleInput({
    version: 0,
    items: [{ productId: productA, returnedQuantity: "3", damagedQuantity: "2" }],
  });
  assert.equal(settleWithDamage.items[0].damagedQuantity, "2");
  assert.equal(
    parseDriverSaleSettleInput({ version: 0, items: [{ productId: productA, returnedQuantity: "3" }] }).items[0].damagedQuantity,
    "0",
  );
  assert.throws(() =>
    parseDriverSaleEditInput({
      version: 1,
      businessDate: "2026-12-31",
      items: [{ productId: productA, dispatchedQuantity: "10", returnedQuantity: "6", damagedQuantity: "5", saleUnitPriceMinor: 2000 }],
    }),
  );
  assert.throws(() =>
    parseDriverSaleEditInput({
      version: 1,
      businessDate: "2026-12-31",
      items: [{ productId: productA, dispatchedQuantity: "10", damagedQuantity: "2", saleUnitPriceMinor: 2000 }],
    }),
  );
});
