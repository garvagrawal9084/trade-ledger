import assert from "node:assert/strict";
import test from "node:test";
import {
  handoverMatchesCreateInput,
  parseDamageHandoverCancelInput,
  parseDamageHandoverCreateInput,
  parseDamageHandoverListOptions,
  parsePendingDamageListOptions,
} from "../src/utils/damage-handover-validation.ts";

const supplierId = "000000000000000000000001";
const saleA = "000000000000000000000010";
const saleB = "000000000000000000000020";
const productA = "000000000000000000000100";
const driverA = "000000000000000000000200";

test("damage handover input validates allocations, duplicates, zero quantities and idempotency matching", () => {
  const valid = parseDamageHandoverCreateInput({
    businessDate: "2026-12-31",
    supplierId,
    idempotencyKey: "  hnd-key-1  ",
    reference: "  Slip 42  ",
    notes: "Returned crates",
    items: [
      { driverSaleId: saleA, productId: productA, quantity: "02.0", creditMinor: 3200 },
      { driverSaleId: saleB, productId: productA, quantity: "1.5", creditMinor: 0 },
    ],
  });

  assert.equal(valid.idempotencyKey, "hnd-key-1");
  assert.equal(valid.reference, "Slip 42");
  assert.equal(valid.items[0].quantity, "2");

  assert.equal(
    handoverMatchesCreateInput(
      {
        businessDate: "2026-12-31",
        supplierId: supplierId.toUpperCase(),
        reference: "Slip 42",
        notes: "Returned crates",
        items: [
          { driverSaleId: saleB.toUpperCase(), productId: productA, quantity: "1.50", creditMinor: 0 },
          { driverSaleId: saleA, productId: productA.toUpperCase(), quantity: "2", creditMinor: 3200 },
        ],
      },
      valid,
    ),
    true,
  );
  assert.equal(
    handoverMatchesCreateInput(
      {
        businessDate: "2026-12-31",
        supplierId,
        reference: "Slip 42",
        notes: "Returned crates",
        items: [
          { driverSaleId: saleA, productId: productA, quantity: "2", creditMinor: 3000 },
          { driverSaleId: saleB, productId: productA, quantity: "1.5", creditMinor: 0 },
        ],
      },
      valid,
    ),
    false,
  );

  // Reject duplicates, zero qty, empty items, negative credit, unknown field
  assert.throws(() => parseDamageHandoverCreateInput({
    businessDate: "2026-12-31",
    supplierId,
    idempotencyKey: "k",
    items: [
      { driverSaleId: saleA, productId: productA, quantity: "1", creditMinor: 0 },
      { driverSaleId: saleA, productId: productA, quantity: "2", creditMinor: 0 },
    ],
  }));
  assert.throws(() => parseDamageHandoverCreateInput({
    businessDate: "2026-12-31",
    supplierId,
    idempotencyKey: "k",
    items: [{ driverSaleId: saleA, productId: productA, quantity: "0", creditMinor: 0 }],
  }));
  assert.throws(() => parseDamageHandoverCreateInput({
    businessDate: "2026-12-31",
    supplierId,
    idempotencyKey: "k",
    items: [{ driverSaleId: saleA, productId: productA, quantity: "1", creditMinor: -1 }],
  }));
  assert.throws(() => parseDamageHandoverCreateInput({
    businessDate: "2026-12-31",
    supplierId,
    idempotencyKey: "k",
    items: [],
  }));
});

test("damage handover cancel and list option validators reject invalid inputs", () => {
  assert.deepEqual(parseDamageHandoverCancelInput({ reason: "  Wrong supplier  ", version: 1 }), {
    reason: "Wrong supplier",
    version: 1,
  });
  assert.throws(() => parseDamageHandoverCancelInput({ reason: "  " }));

  assert.deepEqual(
    parseDamageHandoverListOptions({
      page: "2",
      limit: "10",
      status: "recorded",
      supplierId,
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    }),
    {
      page: 2,
      limit: 10,
      status: "recorded",
      supplierId,
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    },
  );
  assert.throws(() => parseDamageHandoverListOptions({ startDate: "2026-12-31", endDate: "2026-12-01" }));

  assert.deepEqual(
    parsePendingDamageListOptions({ driverId: driverA, productId: productA, startDate: "2026-12-01" }),
    { page: 1, limit: 50, driverId: driverA, productId: productA, startDate: "2026-12-01", endDate: undefined },
  );
  assert.throws(() => parsePendingDamageListOptions({ extra: "1" }));
});
