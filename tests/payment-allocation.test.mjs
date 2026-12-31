import assert from "node:assert/strict";
import test from "node:test";
import { validatePaymentAllocations } from "../src/features/payments/allocation.ts";
import { parseMoneyMinor } from "../src/utils/money.ts";

const invoices = [
  { purchaseId: "inv-1", invoiceNumber: "PUR-000001", outstandingMinor: 10000 },
  { purchaseId: "inv-2", invoiceNumber: "PUR-000002", outstandingMinor: 5050 },
];

test("validatePaymentAllocations sums exact partial and full multi-invoice payments", () => {
  const result = validatePaymentAllocations(
    invoices,
    { "inv-1": "40.25", "inv-2": "50.50" },
    parseMoneyMinor,
  );
  assert.equal(result.valid, true);
  assert.equal(result.totalMinor, 9075);
  assert.deepEqual(result.selected, [
    { purchaseId: "inv-1", amountMinor: 4025 },
    { purchaseId: "inv-2", amountMinor: 5050 },
  ]);
  assert.equal(result.summaryError, null);
});

test("validatePaymentAllocations rejects empty selection, zero, invalid decimals and overpayments", () => {
  const empty = validatePaymentAllocations(invoices, {}, parseMoneyMinor);
  assert.equal(empty.valid, false);
  assert.match(empty.summaryError ?? "", /Select at least one/);

  const zero = validatePaymentAllocations(invoices, { "inv-1": "0" }, parseMoneyMinor);
  assert.equal(zero.valid, false);
  assert.match(zero.errors["inv-1"] ?? "", /greater than/);

  const over = validatePaymentAllocations(invoices, { "inv-1": "100.01" }, parseMoneyMinor);
  assert.equal(over.valid, false);
  assert.match(over.errors["inv-1"] ?? "", /exceed/);

  const badDecimals = validatePaymentAllocations(invoices, { "inv-2": "1.234" }, parseMoneyMinor);
  assert.equal(badDecimals.valid, false);
  assert.ok(badDecimals.errors["inv-2"]);
});

test("validatePaymentAllocations ignores selections for invoices no longer outstanding", () => {
  const result = validatePaymentAllocations(
    [invoices[1]],
    { "inv-1": "10.00", "inv-2": "25.00" },
    parseMoneyMinor,
  );
  assert.equal(result.valid, true);
  assert.equal(result.totalMinor, 2500);
  assert.deepEqual(result.selected, [{ purchaseId: "inv-2", amountMinor: 2500 }]);
});
