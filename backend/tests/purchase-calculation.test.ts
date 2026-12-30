import assert from "node:assert/strict";
import test from "node:test";
import { calculatePurchaseLine } from "../src/utils/purchase-calculation.ts";

test("LESS uses full delivered quantity and rounds to nearest paise", () => {
  assert.deepEqual(calculatePurchaseLine("10", 10000, { type: "percentage", percentage: "10" }), { grossAmountMinor: 100000, discountAmountMinor: 10000, totalAmountMinor: 90000 });
  assert.deepEqual(calculatePurchaseLine("1.5", 101, { type: "perUnit", amountMinor: 1 }), { grossAmountMinor: 152, discountAmountMinor: 2, totalAmountMinor: 150 });
  assert.deepEqual(calculatePurchaseLine("1", 101, { type: "percentage", percentage: "50" }), { grossAmountMinor: 101, discountAmountMinor: 51, totalAmountMinor: 50 });
  assert.throws(() => calculatePurchaseLine("1", 100, { type: "fixedLine", amountMinor: 101 }));
});
