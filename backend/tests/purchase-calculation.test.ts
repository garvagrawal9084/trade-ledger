import assert from "node:assert/strict";
import test from "node:test";
import { calculatePurchaseLine } from "../src/utils/purchase-calculation.ts";
import { parsePurchaseInput } from "../src/services/purchase-service.ts";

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
