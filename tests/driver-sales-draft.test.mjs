import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateDispatchLineAmounts,
  calculateSettledLineAmounts,
  subtractQuantity,
  sumMinorAmounts,
} from "../src/features/sales/calculations.ts";
import { parseQuantity, quantityAtMost } from "../src/utils/quantity.ts";

test("driver dispatch and settlement calculations avoid floating-point errors", () => {
  assert.equal(subtractQuantity("50", "8"), "42");
  assert.equal(subtractQuantity("12.5", "0.75"), "11.75");
  assert.equal(subtractQuantity("10", "10"), "0");
  assert.throws(() => subtractQuantity("5", "5.01"));

  assert.deepEqual(calculateDispatchLineAmounts("50", 2000), {
    dispatchedQuantity: "50",
    grossAmountMinor: 100000,
  });

  assert.deepEqual(calculateSettledLineAmounts("50", "8", 2000), {
    dispatchedQuantity: "50",
    returnedQuantity: "8",
    damagedQuantity: "0",
    soldQuantity: "42",
    grossAmountMinor: 100000,
    returnAmountMinor: 16000,
    damageReturnAmountMinor: 0,
    netSalesAmountMinor: 84000,
  });

  // Ensure return + netSales always reconciles to gross under rounding.
  assert.deepEqual(calculateSettledLineAmounts("1.4", "0.7", 1), {
    dispatchedQuantity: "1.4",
    returnedQuantity: "0.7",
    damagedQuantity: "0",
    soldQuantity: "0.7",
    grossAmountMinor: 1,
    returnAmountMinor: 1,
    damageReturnAmountMinor: 0,
    netSalesAmountMinor: 0,
  });

  // Phase 2 good + damaged returns reconcile exactly to dispatched qty and gross amount.
  assert.deepEqual(calculateSettledLineAmounts("50", "6", 2000, "2"), {
    dispatchedQuantity: "50",
    returnedQuantity: "6",
    damagedQuantity: "2",
    soldQuantity: "42",
    grossAmountMinor: 100000,
    returnAmountMinor: 12000,
    damageReturnAmountMinor: 4000,
    netSalesAmountMinor: 84000,
  });
  assert.deepEqual(calculateSettledLineAmounts("1.4", "0.7", 1, "0.7"), {
    dispatchedQuantity: "1.4",
    returnedQuantity: "0.7",
    damagedQuantity: "0.7",
    soldQuantity: "0",
    grossAmountMinor: 1,
    returnAmountMinor: 1,
    damageReturnAmountMinor: 0,
    netSalesAmountMinor: 0,
  });
  assert.throws(() => calculateSettledLineAmounts("10", "6", 2000, "5"));

  assert.equal(sumMinorAmounts([84000, 16000]), 100000);
  assert.equal(quantityAtMost(parseQuantity("0.00"), parseQuantity("10")), true);
  assert.equal(quantityAtMost(parseQuantity("10.1"), parseQuantity("10")), false);
});
