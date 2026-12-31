import assert from "node:assert/strict";
import test from "node:test";
import {
  computeCrateTotalPieces,
  cratePriceMinor,
  formatCrateBreakdown,
  formatDamageUnitLabel,
  formatPriceUnitLabel,
  isCrateUnit,
  parseNonnegativeInteger,
  parsePositiveInteger,
  parseQuantity,
  quantityAtMost,
} from "../src/utils/quantity.ts";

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

test("crate helpers compute exact total pieces, crate price, and readable labels", () => {
  assert.equal(isCrateUnit("crate"), true);
  assert.equal(isCrateUnit(" Crate "), true);
  assert.equal(isCrateUnit("piece"), false);
  assert.equal(isCrateUnit(null), false);

  assert.equal(parsePositiveInteger("12"), 12);
  for (const invalid of ["", "0", "-3", "1.5", "12a"]) assert.equal(parsePositiveInteger(invalid), null);
  assert.equal(parseNonnegativeInteger("0"), 0);
  assert.equal(parseNonnegativeInteger("4"), 4);
  for (const invalid of ["", "-1", "2.5"]) assert.equal(parseNonnegativeInteger(invalid), null);

  assert.equal(computeCrateTotalPieces(2, 12, 0), "24");
  assert.equal(computeCrateTotalPieces(2, 12, 4), "28");
  assert.equal(computeCrateTotalPieces(0, 12, 5), "5");
  assert.throws(() => computeCrateTotalPieces(0, 12, 0));
  assert.throws(() => computeCrateTotalPieces(1, 0, 0));

  assert.equal(cratePriceMinor(2000, 12), 24000);
  assert.equal(cratePriceMinor(3800, 10), 38000);
  assert.equal(cratePriceMinor(Number.MAX_SAFE_INTEGER, 2), null);

  assert.equal(
    formatCrateBreakdown({ quantity: "24", piecesPerCrate: 12, crateCount: 2, loosePieces: 0, unit: "crate" }),
    "24 pcs (2 crates × 12)",
  );
  assert.equal(
    formatCrateBreakdown({ quantity: "12", piecesPerCrate: 12, crateCount: 1, loosePieces: 0, unit: "crate" }),
    "12 pcs (1 crate × 12)",
  );
  assert.equal(
    formatCrateBreakdown({ quantity: "28", piecesPerCrate: 12, crateCount: 2, loosePieces: 4, unit: "crate" }),
    "28 pcs (2 crates × 12 + 4 pcs)",
  );
  assert.equal(
    formatCrateBreakdown({ quantity: "5", piecesPerCrate: 12, crateCount: 0, loosePieces: 5, unit: "crate" }),
    "5 pcs (loose)",
  );
  assert.equal(formatCrateBreakdown({ quantity: "10", unit: "packet" }), "10 packet");
  assert.equal(formatPriceUnitLabel("crate", 12), "pc");
  assert.equal(formatPriceUnitLabel("crate", null), "pc");
  assert.equal(formatDamageUnitLabel("crate", 12), "pcs");
});
