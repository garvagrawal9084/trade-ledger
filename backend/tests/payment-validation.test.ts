import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeOutstandingMinor,
  parseCancelPaymentInput,
  parsePaymentInput,
  parsePaymentListOptions,
  paymentMatchesRequest,
  sumPaidByPurchase,
} from "../src/utils/payment-validation.ts";

const supplierId = "507f1f77bcf86cd799439011";
const firstPurchaseId = "507f1f77bcf86cd799439012";
const secondPurchaseId = "507f1f77bcf86cd799439013";

test("parsePaymentInput accepts exact multi-invoice allocations and normalizes fields", () => {
  const parsed = parsePaymentInput({
    businessDate: "2026-12-30",
    supplierId: supplierId.toUpperCase(),
    idempotencyKey: "  pay-key-1  ",
    amountMinor: 15000,
    allocations: [
      { purchaseId: firstPurchaseId.toUpperCase(), amountMinor: 10000 },
      { purchaseId: secondPurchaseId, amountMinor: 5000 },
    ],
    reference: "  UPI 12345  ",
    notes: "  Settled Dec bills  ",
  });

  assert.equal(parsed.supplierId, supplierId);
  assert.equal(parsed.idempotencyKey, "pay-key-1");
  assert.equal(parsed.amountMinor, 15000);
  assert.equal(parsed.allocations[0].purchaseId, firstPurchaseId);
  assert.equal(parsed.reference, "UPI 12345");
  assert.equal(parsed.notes, "Settled Dec bills");
});

test("parsePaymentInput rejects overpayments, unallocated amounts, duplicates, zero and unknown fields", () => {
  const base = {
    businessDate: "2026-12-30",
    supplierId,
    idempotencyKey: "pay-key-invalid",
    amountMinor: 10000,
    allocations: [{ purchaseId: firstPurchaseId, amountMinor: 10000 }],
  };

  assert.throws(() => parsePaymentInput({ ...base, amountMinor: 12000 }), /exactly match/i);
  assert.throws(() => parsePaymentInput({ ...base, amountMinor: 8000 }), /exactly match/i);
  assert.throws(() => parsePaymentInput({ ...base, allocations: [] }), /at least one/i);
  assert.throws(() => parsePaymentInput({
    ...base,
    allocations: [
      { purchaseId: firstPurchaseId, amountMinor: 5000 },
      { purchaseId: firstPurchaseId.toUpperCase(), amountMinor: 5000 },
    ],
  }), /only once/i);
  assert.throws(() => parsePaymentInput({ ...base, amountMinor: 0, allocations: [{ purchaseId: firstPurchaseId, amountMinor: 0 }] }), /positive/i);
  assert.throws(() => parsePaymentInput({ ...base, businessDate: "2026-02-30" }), /valid payment date/i);
  assert.throws(() => parsePaymentInput({ ...base, method: "upi" }), /Unknown payment/i);
  assert.throws(() => parsePaymentInput({ ...base, allocations: [{ purchaseId: firstPurchaseId, amountMinor: 10000, extra: 1 }] }), /Unknown allocation/i);
  assert.throws(() => parsePaymentInput({ ...base, amountMinor: 10000.5, allocations: [{ purchaseId: firstPurchaseId, amountMinor: 10000.5 }] }), /positive integer/i);
});

test("parsePaymentListOptions and parseCancelPaymentInput validate filters and reasons", () => {
  const options = parsePaymentListOptions({
    page: "2",
    limit: "10",
    supplierId,
    purchaseId: firstPurchaseId,
    status: "recorded",
    businessDate: "2026-12-30",
  });
  assert.deepEqual(options, {
    page: 2,
    limit: 10,
    supplierId,
    purchaseId: firstPurchaseId,
    status: "recorded",
    businessDate: "2026-12-30",
  });

  assert.throws(() => parsePaymentListOptions({ status: "pending" }), /status/);
  assert.throws(() => parsePaymentListOptions({ limit: "101" }), /100/);
  assert.throws(() => parsePaymentListOptions({ businessDate: "2026-13-01" }), /date/);
  assert.deepEqual(parseCancelPaymentInput({ reason: "  Entered wrong amount  " }), { reason: "Entered wrong amount" });
  assert.throws(() => parseCancelPaymentInput({ reason: "   " }), /reason/i);
  assert.throws(() => parseCancelPaymentInput({ reason: "ok", extra: true }), /Unknown/i);
});

test("paymentMatchesRequest ignores allocation ordering and detects content changes", () => {
  const input = parsePaymentInput({
    businessDate: "2026-12-30",
    supplierId,
    idempotencyKey: "pay-key-match",
    amountMinor: 15000,
    allocations: [
      { purchaseId: firstPurchaseId, amountMinor: 10000 },
      { purchaseId: secondPurchaseId, amountMinor: 5000 },
    ],
    reference: "UTR1",
    notes: "",
  });

  assert.equal(paymentMatchesRequest({
    businessDate: "2026-12-30",
    supplierId: supplierId.toUpperCase(),
    amountMinor: 15000,
    allocations: [
      { purchaseId: secondPurchaseId.toUpperCase(), amountMinor: 5000 },
      { purchaseId: firstPurchaseId, amountMinor: 10000 },
    ],
    reference: "UTR1",
    notes: "",
  }, input), true);

  assert.equal(paymentMatchesRequest({
    businessDate: "2026-12-30",
    supplierId,
    amountMinor: 15000,
    allocations: [
      { purchaseId: firstPurchaseId, amountMinor: 9000 },
      { purchaseId: secondPurchaseId, amountMinor: 6000 },
    ],
    reference: "UTR1",
    notes: "",
  }, input), false);
});

test("sumPaidByPurchase and computeOutstandingMinor enforce exact totals", () => {
  const paid = sumPaidByPurchase(
    [
      { allocations: [{ purchaseId: firstPurchaseId, amountMinor: 3000 }, { purchaseId: secondPurchaseId, amountMinor: 4000 }] },
      { allocations: [{ purchaseId: firstPurchaseId.toUpperCase(), amountMinor: 2000 }] },
    ],
    new Set([firstPurchaseId]),
  );

  assert.equal(paid.get(firstPurchaseId), 5000);
  assert.equal(paid.has(secondPurchaseId), false);
  assert.equal(computeOutstandingMinor(10000, 5000), 5000);
  assert.equal(computeOutstandingMinor(10000, 10000), 0);
  assert.throws(() => computeOutstandingMinor(10000, 10001), /exceed/);
});
