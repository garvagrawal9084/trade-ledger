import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { createCollectionValidator } from "../src/models/collection-validator.ts";
import {
  Area,
  AreaProduct,
  AuditLog,
  DamageHandover,
  databaseModels,
  DriverSale,
  Payment,
  Product,
  Purchase,
} from "../src/models/index.ts";

const productId = new Types.ObjectId();
const driverId = new Types.ObjectId();
const areaId = new Types.ObjectId();

const productDefaults = {
  name: "Test product",
  defaultPurchasePriceMinor: 5000,
  defaultSalePriceMinor: 6000,
};

const purchaseDefaults = {
  businessDate: "2026-12-29",
  invoiceNumber: "TEST-PURCHASE",
  idempotencyKey: "purchase-test-key",
  supplierName: "Test supplier",
};

const purchaseLine = {
  productId,
  productName: "Historical product name",
  unitPriceMinor: 5000,
  quantity: "10",
  damagedQuantity: "2",
};

const dispatchDefaults = {
  businessDate: "2026-12-29",
  dispatchNumber: "TEST-DISPATCH",
  idempotencyKey: "dispatch-test-key",
  driverId,
  driverName: "Test driver",
};

const dispatchLine = {
  productId,
  productName: "Historical product name",
  saleUnitPriceMinor: 6000,
  dispatchedQuantity: "10",
  grossAmountMinor: 60000,
};

const paymentDefaults = {
  businessDate: "2026-12-29",
  receiptNumber: "TEST-PAYMENT",
  idempotencyKey: "payment-test-key",
  amountMinor: 5000,
};

test("product prices use nonnegative safe integer minor units", async () => {
  await new Product(productDefaults).validate();
  for (const invalid of [-1, 1.25, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(
      new Product({ ...productDefaults, defaultPurchasePriceMinor: invalid }).validate(),
      { name: "ValidationError" },
    );
  }
});

test("discount inputs identify their mode and preserve decimal precision", async () => {
  await new Product({ ...productDefaults, defaultLess: { type: "none" } }).validate();
  const product = new Product({
    ...productDefaults,
    defaultLess: { type: "percentage", percentage: "10.125" },
  });
  await product.validate();
  assert.equal(product.defaultLess?.percentage?.toString(), "10.125");

  for (const defaultLess of [
    { type: "percentage", percentage: "100.00001" },
    { type: "percentage", amountMinor: 5 },
    { type: "fixedLine", percentage: "5" },
    { type: "none", amountMinor: 1 },
  ]) {
    await assert.rejects(new Product({ ...productDefaults, defaultLess }).validate(), {
      name: "ValidationError",
    });
  }
});

test("purchase drafts preserve snapshots and reject damage exceeding exact quantities", async () => {
  const product = new Product({ ...productDefaults, name: purchaseLine.productName });
  const purchase = new Purchase({ ...purchaseDefaults, items: [purchaseLine] });
  await purchase.validate();
  product.name = "Renamed catalog product";
  assert.equal(purchase.items[0].productName, purchaseLine.productName);
  assert.equal(purchase.items[0].unitPriceMinor, 5000);
  assert.equal(purchase.netTotalMinor, null);

  await assert.rejects(
    new Purchase({
      ...purchaseDefaults,
      items: [{ ...purchaseLine, quantity: "1.000000000000000001", damagedQuantity: "1.000000000000000002" }],
    }).validate(),
    { name: "ValidationError" },
  );
  await assert.rejects(
    new Purchase({ ...purchaseDefaults, businessDate: "2026-02-30" }).validate(),
    { name: "ValidationError" },
  );
});

test("finalized purchases require confirmed terms and matching invoice totals", async () => {
  const finalized = {
    ...purchaseDefaults,
    status: "finalized",
    items: [{
      ...purchaseLine,
      less: { type: "none" },
      damageTreatment: "reportedOnly",
      grossAmountMinor: 50000,
      damageDeductionMinor: 0,
      discountAmountMinor: 0,
      totalAmountMinor: 50000,
    }],
    grossTotalMinor: 50000,
    damageTotalMinor: 0,
    discountTotalMinor: 0,
    netTotalMinor: 50000,
  };
  await new Purchase(finalized).validate();
  await assert.rejects(new Purchase({ ...finalized, items: [purchaseLine] }).validate(), {
    name: "ValidationError",
  });
  await assert.rejects(new Purchase({ ...finalized, netTotalMinor: 49999 }).validate(), {
    name: "ValidationError",
  });

  const supplierId = new Types.ObjectId();
  const adjustedFinalized = {
    ...purchaseDefaults,
    status: "finalized",
    suppliers: [{
      supplierId,
      supplierName: "Seeta Foods",
      tradeDiscount1Minor: 191750,
      tradeDiscount2Minor: 185438,
      roundOffMinor: -6,
    }],
    items: [{
      ...purchaseLine,
      supplierId,
      unitPriceMinor: 6172994,
      quantity: "1",
      damagedQuantity: "0",
      less: { type: "none" },
      damageTreatment: "reportedOnly",
      grossAmountMinor: 6172994,
      damageDeductionMinor: 0,
      discountAmountMinor: 0,
      totalAmountMinor: 6172994,
    }],
    grossTotalMinor: 6172994,
    damageTotalMinor: 0,
    discountTotalMinor: 0,
    tradeDiscount1TotalMinor: 191750,
    tradeDiscount2TotalMinor: 185438,
    roundOffTotalMinor: -6,
    netTotalMinor: 5795800,
  };
  await new Purchase(adjustedFinalized).validate();
  await assert.rejects(new Purchase({ ...adjustedFinalized, netTotalMinor: 5795806 }).validate(), {
    name: "ValidationError",
  });
  await assert.rejects(new Purchase({ ...adjustedFinalized, tradeDiscount1TotalMinor: 0 }).validate(), {
    name: "ValidationError",
  });

  const validator = createCollectionValidator(Purchase.schema).$jsonSchema;
  assert.equal(validator.properties?.roundOffTotalMinor?.minimum, Number.MIN_SAFE_INTEGER);
  assert.equal(validator.properties?.tradeDiscount1TotalMinor?.minimum, 0);
  const supplierProps = validator.properties?.suppliers?.items?.properties;
  assert.equal(supplierProps?.roundOffMinor?.minimum, Number.MIN_SAFE_INTEGER);
  assert.equal(supplierProps?.tradeDiscount1Minor?.minimum, 0);
  assert.equal(supplierProps?.tradeDiscount2Minor?.minimum, 0);
});

test("pending returns stay null and finalized dispatches require confirmed returns", async () => {
  const dispatch = new DriverSale({
    ...dispatchDefaults,
    status: "dispatched",
    items: [dispatchLine],
    grossTotalMinor: 60000,
  });
  await dispatch.validate();
  assert.equal(dispatch.items[0].returnedQuantity, null);
  assert.equal(dispatch.items[0].soldQuantity, null);

  const finalized = {
    ...dispatchDefaults,
    status: "finalized",
    items: [{
      ...dispatchLine,
      returnedQuantity: "0",
      soldQuantity: "10",
      returnAmountMinor: 0,
      netSalesAmountMinor: 60000,
    }],
    grossTotalMinor: 60000,
    returnTotalMinor: 0,
    netSalesTotalMinor: 60000,
  };
  await new DriverSale(finalized).validate();
  await assert.rejects(
    new DriverSale({ ...finalized, items: [dispatchLine] }).validate(),
    { name: "ValidationError" },
  );
  await assert.rejects(
    new DriverSale({ ...finalized, items: [{ ...finalized.items[0], returnedQuantity: "11" }] }).validate(),
    { name: "ValidationError" },
  );
  await assert.rejects(
    new DriverSale({ ...finalized, items: [{ ...finalized.items[0], returnedQuantity: "1" }] }).validate(),
    { name: "ValidationError" },
  );
});

test("payments reject duplicate invoice allocations and amounts exceeding the payment", async () => {
  const purchaseId = new Types.ObjectId();
  await new Payment({
    ...paymentDefaults,
    allocations: [{ purchaseId, amountMinor: 5000 }],
  }).validate();

  for (const allocations of [
    [{ purchaseId, amountMinor: 5001 }],
    [{ purchaseId, amountMinor: 2500 }, { purchaseId, amountMinor: 2500 }],
  ]) {
    await assert.rejects(new Payment({ ...paymentDefaults, allocations }).validate(), {
      name: "ValidationError",
    });
  }
});

test("area product prices validate minor units and dispatches allow nullable area snapshots", async () => {
  await new Area({ name: "Downtown" }).validate();
  await new AreaProduct({ areaId, productId, salePriceMinor: 2500 }).validate();
  await assert.rejects(
    new AreaProduct({ areaId, productId, salePriceMinor: -1 }).validate(),
    { name: "ValidationError" },
  );

  await new DriverSale({
    ...dispatchDefaults,
    areaId,
    areaName: "Downtown",
    status: "dispatched",
    items: [dispatchLine],
    grossTotalMinor: 60000,
  }).validate();

  const dsValidator = createCollectionValidator(DriverSale.schema).$jsonSchema;
  assert.ok(!dsValidator.required?.includes("areaId"));
  assert.ok(!dsValidator.required?.includes("areaName"));
  assert.deepEqual(dsValidator.properties?.areaId, { bsonType: ["objectId", "null"] });
  assert.deepEqual(dsValidator.properties?.areaName, { bsonType: ["string", "null"] });
});

test("database schemas and unique transaction indexes are defined", () => {
  assert.deepEqual(
    databaseModels.map((model) => model.collection.name).sort(),
    ["areaProducts", "areas", "auditLogs", "counters", "damageHandovers", "driverSales", "drivers", "payments", "products", "purchaseCredits", "purchases", "supplierCreditBalances", "supplierProducts", "suppliers"],
  );

  for (const [model, reference] of [
    [Purchase, "invoiceNumber"],
    [Payment, "receiptNumber"],
    [DriverSale, "dispatchNumber"],
    [DamageHandover, "handoverNumber"],
  ] as const) {
    const indexes = model.schema.indexes();
    assert.ok(indexes.some(([keys, options]) => keys[reference] === 1 && options.unique));
    assert.ok(indexes.some(([keys, options]) => keys.idempotencyKey === 1 && options.unique));
  }
  assert.ok(Purchase.schema.indexes().some(([keys]) => keys.status === 1 && keys.businessDate === -1));

  const validator = createCollectionValidator(Purchase.schema).$jsonSchema;
  const fields = validator.properties?.items?.items?.properties;
  assert.equal(fields?.unitPriceMinor?.multipleOf, 1);
  assert.equal(fields?.unitPriceMinor?.minimum, 0);
  assert.equal(fields?.quantity?.bsonType, "decimal");
  assert.equal(fields?.quantity?.minimum, 0);
  assert.equal(fields?.piecesPerCrate?.minimum, 1);
  assert.equal(fields?.piecesPerCrate?.multipleOf, 1);
  assert.equal(fields?.crateCount?.minimum, 0);
  assert.equal(fields?.crateCount?.multipleOf, 1);
  assert.equal(fields?.loosePieces?.minimum, 0);
  assert.equal(fields?.loosePieces?.multipleOf, 1);
});

test("crate products and crate purchase lines enforce consistent piece totals", async () => {
  await new Product({ ...productDefaults, unit: "crate", piecesPerCrate: 12 }).validate();
  for (const invalid of [
    { ...productDefaults, unit: "crate" },
    { ...productDefaults, unit: "piece", piecesPerCrate: 12 },
    { ...productDefaults, unit: "crate", piecesPerCrate: 0 },
    { ...productDefaults, unit: "crate", piecesPerCrate: -1 },
    { ...productDefaults, unit: "crate", piecesPerCrate: 1.5 },
  ]) {
    await assert.rejects(new Product(invalid).validate(), { name: "ValidationError" });
  }

  const productValidator = createCollectionValidator(Product.schema).$jsonSchema;
  assert.equal(productValidator.properties?.piecesPerCrate?.minimum, 1);
  assert.equal(productValidator.properties?.piecesPerCrate?.multipleOf, 1);

  const crateLine = {
    productId,
    productName: "Perfect Atta Bread 450g",
    unit: "crate",
    piecesPerCrate: 12,
    crateCount: 2,
    loosePieces: 4,
    unitPriceMinor: 2000,
    quantity: "28",
    damagedQuantity: "3",
  };
  await new Purchase({ ...purchaseDefaults, items: [crateLine] }).validate();

  for (const badLine of [
    { ...crateLine, quantity: "27" },
    { ...crateLine, damagedQuantity: "29" },
    { ...crateLine, loosePieces: null },
    { ...crateLine, crateCount: -1 },
  ]) {
    await assert.rejects(new Purchase({ ...purchaseDefaults, items: [badLine] }).validate(), {
      name: "ValidationError",
    });
  }
});

test("driver dispatches support crate snapshots and Phase 2 damaged returns", async () => {
  const crateDispatchLine = {
    productId,
    productName: "White Bread",
    unit: "crate",
    piecesPerCrate: 12,
    crateCount: 2,
    loosePieces: 4,
    saleUnitPriceMinor: 2000,
    dispatchedQuantity: "28",
    grossAmountMinor: 56000,
  };
  await new DriverSale({
    ...dispatchDefaults,
    status: "dispatched",
    items: [crateDispatchLine],
    grossTotalMinor: 56000,
  }).validate();

  await assert.rejects(
    new DriverSale({
      ...dispatchDefaults,
      status: "dispatched",
      items: [{ ...crateDispatchLine, dispatchedQuantity: "27" }],
      grossTotalMinor: 54000,
    }).validate(),
    { name: "ValidationError" },
  );

  const settledPhase2 = {
    ...dispatchDefaults,
    status: "finalized",
    items: [{
      ...crateDispatchLine,
      returnedQuantity: "3",
      damagedQuantity: "2",
      soldQuantity: "23",
      returnAmountMinor: 6000,
      damageReturnAmountMinor: 4000,
      netSalesAmountMinor: 46000,
    }],
    grossTotalMinor: 56000,
    returnTotalMinor: 6000,
    damageReturnTotalMinor: 4000,
    netSalesTotalMinor: 46000,
  };
  await new DriverSale(settledPhase2).validate();

  await assert.rejects(
    new DriverSale({
      ...settledPhase2,
      items: [{ ...settledPhase2.items[0], soldQuantity: "24" }],
    }).validate(),
    { name: "ValidationError" },
  );
  await assert.rejects(
    new DriverSale({ ...settledPhase2, damageReturnTotalMinor: 3999 }).validate(),
    { name: "ValidationError" },
  );

  const supplierId = new Types.ObjectId();
  const saleId = new Types.ObjectId();
  const handover = new DamageHandover({
    businessDate: "2026-12-31",
    handoverNumber: "HND-000001",
    idempotencyKey: "handover-test-key",
    supplierId,
    supplierName: "Bakery Co",
    items: [{
      driverSaleId: saleId,
      dispatchNumber: "DSP-000001",
      dispatchBusinessDate: "2026-12-30",
      driverId,
      driverName: "Ramesh",
      productId,
      productName: "White Bread",
      unit: "crate",
      piecesPerCrate: 12,
      quantity: "2",
      creditMinor: 3200,
    }],
    totalCreditMinor: 3200,
    creditBalanceAfterMinor: 3200,
  });
  await handover.validate();

  await assert.rejects(
    new DamageHandover({ ...handover.toObject(), _id: undefined, totalCreditMinor: 3100 }).validate(),
    { name: "ValidationError" },
  );
  await new AuditLog({
    entityType: "damageHandover",
    entityId: handover._id,
    action: "cancelled",
    reason: "Wrong supplier",
    previousVersion: 0,
    previousSnapshot: handover.toObject(),
  }).validate();
});
