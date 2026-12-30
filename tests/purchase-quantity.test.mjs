import assert from "node:assert/strict";
import test from "node:test";
import { parseQuantity, quantityAtMost } from "../src/utils/quantity.ts";

test("purchase quantities are normalized without binary floating point arithmetic", () => {
  assert.equal(parseQuantity("001.2500"), "1.25");
  assert.equal(parseQuantity(".5"), "0.5");
  assert.equal(parseQuantity("0"), "0");
  assert.equal(parseQuantity("1.000000000000000001"), "1.000000000000000001");
  for (const value of ["", "-1", "2.4.5", "NaN", "1e2"]) assert.equal(parseQuantity(value), null);
});

test("damage cannot exceed delivered quantity even for exact decimal edge cases", () => {
  assert.equal(quantityAtMost("1", "1"), true);
  assert.equal(quantityAtMost("0.99", "1"), true);
  assert.equal(quantityAtMost("1.001", "1"), false);
  assert.equal(quantityAtMost("1.000000000000000002", "1.000000000000000001"), false);
});
