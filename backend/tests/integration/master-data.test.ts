import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import mongoose, { Types } from "mongoose";
import { createApp } from "../../src/app.ts";
import { connectDatabase, disconnectDatabase } from "../../src/config/database.ts";
import { initializeDatabaseSchema } from "../../src/config/initialize-schema.ts";
import { DriverSale, Product, Purchase, PurchaseCredit } from "../../src/models/index.ts";
import { createCollectionValidator } from "../../src/models/collection-validator.ts";

const testDatabaseName = `billing_api_test_${randomBytes(8).toString("hex")}`;
let server: Server | undefined;
let baseUrl: string;
let ownsDatabase = false;

before(async () => {
  const configuredDatabase = process.env.MONGODB_DB_NAME;
  assert.notEqual(configuredDatabase, testDatabaseName);
  process.env.MONGODB_DB_NAME = testDatabaseName;
  try {
    await connectDatabase();
  } finally {
    if (configuredDatabase === undefined) delete process.env.MONGODB_DB_NAME;
    else process.env.MONGODB_DB_NAME = configuredDatabase;
  }

  const database = mongoose.connection.db;
  assert.ok(database);
  assert.equal(database.databaseName, testDatabaseName);
  assert.equal((await database.listCollections({}, { nameOnly: true }).toArray()).length, 0);
  ownsDatabase = true;
  await initializeDatabaseSchema();

  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => (error ? reject(error) : resolve()));
      });
    }
  } finally {
    try {
      if (ownsDatabase) {
        const database = mongoose.connection.db;
        assert.ok(database);
        assert.equal(database.databaseName, testDatabaseName);
        assert.ok(testDatabaseName.startsWith("billing_api_test_"));
        await database.dropDatabase();
        assert.equal((await database.listCollections({}, { nameOnly: true }).toArray()).length, 0);
        console.log("Temporary Atlas test database removed.");
      }
    } finally {
      await disconnectDatabase();
    }
  }
});

async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    signal: AbortSignal.timeout(15000),
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}

test("existing purchase collections can be upgraded to support supplier groups", async () => {
  const database = mongoose.connection.db!;
  const previousProduct = createCollectionValidator(Product.schema);
  delete previousProduct.$jsonSchema.properties?.piecesPerCrate;
  await database.command({ collMod: "products", validator: previousProduct });
  const previous = createCollectionValidator(Purchase.schema);
  delete previous.$jsonSchema.properties?.tradeDiscount1TotalMinor;
  delete previous.$jsonSchema.properties?.tradeDiscount2TotalMinor;
  delete previous.$jsonSchema.properties?.roundOffTotalMinor;
  delete previous.$jsonSchema.properties?.items?.items?.properties?.piecesPerCrate;
  delete previous.$jsonSchema.properties?.items?.items?.properties?.crateCount;
  delete previous.$jsonSchema.properties?.items?.items?.properties?.loosePieces;
  delete previous.$jsonSchema.properties?.suppliers;
  delete previous.$jsonSchema.properties?.items?.items?.properties?.supplierId;
  await database.command({ collMod: "purchases", validator: previous });
  const credits = database.collection("purchaseCredits");
  await credits.dropIndex("purchaseId_1_supplierId_1");
  await credits.createIndex({ purchaseId: 1 }, { unique: true });

  await initializeDatabaseSchema();
  const indexes = await credits.indexes();
  assert.ok(indexes.some(index => index.unique && index.key.purchaseId === 1 && index.key.supplierId === 1));
  assert.ok(!indexes.some(index => index.unique && index.key.purchaseId === 1 && Object.keys(index.key).length === 1));
  await initializeDatabaseSchema();
});

test("catalog and directory API workflows preserve historical transaction snapshots", async () => {
  assert.equal((await request("/health")).status, 200);

  const productResult = await request("/products", "POST", {
    name: "Test product [A]",
    unit: "piece",
    defaultPurchasePriceMinor: 5000,
    defaultSalePriceMinor: 6000,
    defaultLess: { type: "percentage", percentage: "10.125" },
  });
  assert.equal(productResult.status, 201);
  const product = productResult.body.data;
  assert.equal(product.currency, "INR");
  assert.equal(product.defaultLess.percentage, "10.125");
  assert.equal(product.active, true);
  assert.ok(productResult.headers.get("X-Request-Id"));

  const secondProduct = await request("/products", "POST", {
    name: "Another product",
    defaultPurchasePriceMinor: 2000,
    defaultSalePriceMinor: 3000,
  });
  assert.equal(secondProduct.status, 201);
  assert.equal(secondProduct.body.data.defaultLess, null);

  const firstPage = await request("/products?page=1&limit=1");
  assert.deepEqual(firstPage.body.pagination, { page: 1, limit: 1, total: 2, totalPages: 2 });
  assert.equal(firstPage.body.data[0].id, secondProduct.body.data.id);
  const filtered = await request("/products?search=%5Ba%5D&status=active");
  assert.equal(filtered.body.pagination.total, 1);
  assert.equal(filtered.body.data[0].id, product.id);

  const supplierResult = await request("/suppliers", "POST", { name: "Test supplier" });
  const driverResult = await request("/drivers", "POST", { name: "Test driver" });
  assert.equal(supplierResult.status, 201);
  assert.equal(driverResult.status, 201);
  const supplier = supplierResult.body.data;
  const driver = driverResult.body.data;

  assert.equal((await request(`/products/${product.id}`)).body.data.name, product.name);
  assert.equal((await request(`/suppliers/${supplier.id}`)).body.data.name, supplier.name);
  assert.equal((await request(`/drivers/${driver.id}`)).body.data.name, driver.name);
  assert.equal((await request("/suppliers?search=SUPPLIER")).body.pagination.total, 1);
  assert.equal((await request("/drivers?search=DRIVER")).body.pagination.total, 1);

  const purchase = await Purchase.create({
    businessDate: "2026-12-29",
    invoiceNumber: "API-TEST-PURCHASE",
    idempotencyKey: "api-test-purchase",
    supplierId: supplier.id,
    supplierName: supplier.name,
    status: "finalized",
    items: [{
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      unitPriceMinor: product.defaultPurchasePriceMinor,
      quantity: "1",
      damagedQuantity: "0",
      less: { type: "none" },
      damageTreatment: "reportedOnly",
      grossAmountMinor: 5000,
      damageDeductionMinor: 0,
      discountAmountMinor: 0,
      totalAmountMinor: 5000,
    }],
    grossTotalMinor: 5000,
    damageTotalMinor: 0,
    discountTotalMinor: 0,
    netTotalMinor: 5000,
  });
  const dispatch = await DriverSale.create({
    businessDate: "2026-12-29",
    dispatchNumber: "API-TEST-DISPATCH",
    idempotencyKey: "api-test-dispatch",
    driverId: driver.id,
    driverName: driver.name,
    status: "finalized",
    items: [{
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      saleUnitPriceMinor: product.defaultSalePriceMinor,
      dispatchedQuantity: "1",
      returnedQuantity: "0",
      soldQuantity: "1",
      grossAmountMinor: 6000,
      returnAmountMinor: 0,
      netSalesAmountMinor: 6000,
    }],
    grossTotalMinor: 6000,
    returnTotalMinor: 0,
    netSalesTotalMinor: 6000,
  });

  const editedProduct = await request(`/products/${product.id}`, "PATCH", {
    name: "Renamed product",
    defaultPurchasePriceMinor: 5500,
    defaultSalePriceMinor: 6500,
    defaultLess: { type: "perUnit", amountMinor: 100 },
    unit: null,
  });
  assert.equal(editedProduct.status, 200);
  assert.equal(editedProduct.body.data.id, product.id);
  assert.equal(editedProduct.body.data.defaultPurchasePriceMinor, 5500);
  assert.equal(editedProduct.body.data.defaultLess.amountMinor, 100);
  assert.equal(editedProduct.body.data.unit, null);
  assert.equal((await request(`/products/${product.id}`, "PATCH", { defaultLess: null })).body.data.defaultLess, null);
  assert.equal((await request(`/suppliers/${supplier.id}`, "PATCH", { name: "Renamed supplier" })).status, 200);
  assert.equal((await request(`/drivers/${driver.id}`, "PATCH", { name: "Renamed driver" })).status, 200);

  for (const [resource, id] of [
    ["products", product.id],
    ["suppliers", supplier.id],
    ["drivers", driver.id],
  ]) {
    assert.equal((await request(`/${resource}/${id}`, "PATCH", { active: false })).body.data.active, false);
    const inactive = await request(`/${resource}?status=inactive`);
    assert.ok(inactive.body.data.some((record: { id: string }) => record.id === id));
    const active = await request(`/${resource}?status=active`);
    assert.ok(!active.body.data.some((record: { id: string }) => record.id === id));
    assert.equal((await request(`/${resource}/${id}`, "DELETE")).status, 404);
    assert.equal((await request(`/${resource}/${id}`)).status, 200);
    assert.equal((await request(`/${resource}/${id}`, "PATCH", { active: true })).body.data.active, true);
  }

  const savedPurchase = await Purchase.findById(purchase.id).orFail();
  assert.equal(savedPurchase.supplierName, supplier.name);
  assert.equal(savedPurchase.items[0].productName, product.name);
  assert.equal(savedPurchase.items[0].unitPriceMinor, 5000);
  assert.equal(savedPurchase.netTotalMinor, 5000);
  const savedDispatch = await DriverSale.findById(dispatch.id).orFail();
  assert.equal(savedDispatch.driverName, driver.name);
  assert.equal(savedDispatch.items[0].productName, product.name);
  assert.equal(savedDispatch.items[0].saleUnitPriceMinor, 6000);
  assert.equal(savedDispatch.netSalesTotalMinor, 6000);

  const firstEdit = await Product.findById(product.id).orFail();
  const secondEdit = await Product.findById(product.id).orFail();
  firstEdit.name = "Concurrent edit 1";
  secondEdit.name = "Concurrent edit 2";
  await firstEdit.save();
  await assert.rejects(secondEdit.save(), { name: "VersionError" });
});

test("HTTP errors reject invalid payloads, IDs and query values", async () => {
  for (const [path, method, body, status] of [
    ["/products", "POST", { name: "Bad product", defaultPurchasePriceMinor: -1, defaultSalePriceMinor: 100 }, 400],
    ["/suppliers", "POST", { name: "  " }, 400],
    ["/drivers", "POST", { name: "Invalid driver", contactNumber: "123" }, 400],
    ["/products/invalid", "GET", undefined, 400],
    [`/drivers/${new Types.ObjectId()}`, "PATCH", { active: false }, 404],
    ["/products?limit=101", "GET", undefined, 400],
    ["/products?status=missing", "GET", undefined, 400],
    ["/products?search=a&search=b", "GET", undefined, 400],
  ] as const) {
    const result = await request(path, method, body);
    assert.equal(result.status, status);
    assert.ok(result.body.error.code);
    assert.equal(result.body.error.requestId, result.headers.get("X-Request-Id"));
  }

  const malformed = await fetch(`${baseUrl}/suppliers`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error.code, "INVALID_JSON");

  const unsupported = await fetch(`${baseUrl}/suppliers`, {
    method: "POST", headers: { "Content-Type": "text/plain" }, body: "name=test",
  });
  assert.equal(unsupported.status, 415);
});

test("repeated product saves with a client identifier create exactly one record", async () => {
  const clientId = new Types.ObjectId().toHexString();
  const input = {
    clientId,
    name: "Confirmable bread product",
    unit: "piece",
    piecesPerCrate: null,
    defaultPurchasePriceMinor: 2000,
    defaultSalePriceMinor: 2500,
    defaultLess: { type: "percentage", percentage: "2" },
    active: true,
  };
  const results = await Promise.all([request("/products", "POST", input), request("/products", "POST", input)]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  const saved = await request(`/products/${clientId}`);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.data.id, clientId);
  assert.equal(saved.body.data.defaultLess.percentage, "2");
  assert.equal(await Product.countDocuments({ name: input.name }), 1);
  assert.equal((await request("/products", "POST", { ...input, defaultSalePriceMinor: 3000 })).status, 409);
  assert.equal((await request(`/products/${clientId}`)).body.data.defaultSalePriceMinor, 2500);
});

test("all directory and pricing creates can be confirmed by identifier and edits reject stale versions", async () => {
  async function createAndTest(path: string, fields: object, patch: object) {
    const clientId = new Types.ObjectId().toHexString();
    const input = { ...fields, clientId };
    const results = await Promise.all([request(path, "POST", input), request(path, "POST", input)]);
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    const recordPath = `${path}/${clientId}`;
    const saved = await request(recordPath);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.id, clientId);
    assert.equal(saved.body.data.version, 0);
    const updated = await request(recordPath, "PATCH", { ...patch, expectedVersion: saved.body.data.version });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.version, 1);
    const repeat = await request(recordPath, "PATCH", { ...patch, expectedVersion: saved.body.data.version });
    assert.equal(repeat.status, 409);
    const confirmed = await request(recordPath);
    assert.equal(confirmed.body.data.version, 1);
    for (const [key, value] of Object.entries(patch)) assert.deepEqual(confirmed.body.data[key], value);
    return confirmed.body.data;
  }

  const supplier = await createAndTest("/suppliers", { name: "Confirmation supplier" }, { name: "Confirmed supplier" });
  await createAndTest("/drivers", { name: "Confirmation driver" }, { name: "Confirmed driver" });
  const area = await createAndTest("/areas", { name: "Confirmation area" }, { name: "Confirmed area" });
  const product = await createAndTest("/products", { name: "Confirmation product", defaultPurchasePriceMinor: 1500, defaultSalePriceMinor: 2000 }, { defaultSalePriceMinor: 2200 });
  await createAndTest("/supplier-products", {
    supplierId: supplier.id, productId: product.id, purchasePriceMinor: 1500, less: { type: "none" },
  }, { purchasePriceMinor: 1600 });
  await createAndTest("/area-products", { areaId: area.id, productId: product.id, salePriceMinor: 2000 }, { salePriceMinor: 2400 });
});

test("web API requests allow the configured local origin only", async () => {
  const allowed = await fetch(`${baseUrl}/products`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost:8081",
      "Access-Control-Request-Method": "PATCH",
      "Access-Control-Request-Headers": "Content-Type",
    },
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "http://localhost:8081");

  const unknown = await fetch(`${baseUrl}/products`, {
    headers: { Origin: "https://unconfigured.example" },
  });
  assert.equal(unknown.headers.get("Access-Control-Allow-Origin"), null);
});

test("supplier-specific prices and purchase credits preserve invoices and prevent duplicate credits", async () => {
  const supplier = (await request("/suppliers", "POST", { name: "Credit supplier A" })).body.data;
  const other = (await request("/suppliers", "POST", { name: "Credit supplier B" })).body.data;
  const product = (await request("/products", "POST", { name: "Credit test product", defaultPurchasePriceMinor: 10000, defaultSalePriceMinor: 12000 })).body.data;
  const less = { type: "percentage", percentage: "10" };
  const firstPrice = await request("/supplier-products", "POST", { supplierId: supplier.id, productId: product.id, purchasePriceMinor: 10000, less });
  assert.equal(firstPrice.status, 201);
  assert.equal((await request("/supplier-products", "POST", { supplierId: other.id, productId: product.id, purchasePriceMinor: 9000, less: { type: "none" } })).status, 201);
  const prices = await request(`/supplier-products?supplierId=${supplier.id}&status=active`);
  assert.equal(prices.body.data.length, 1);
  assert.equal(prices.body.data[0].purchasePriceMinor, 10000);
  const input = { businessDate: "2026-12-30", supplierId: supplier.id, idempotencyKey: "purchase-credit-first", creditAppliedMinor: 0,
    items: [{ productId: product.id, quantity: "10", damagedQuantity: "2", unitPriceMinor: 10000, less, damageCreditMinor: 18000 }] };
  const first = await request("/purchases", "POST", input);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.data.netTotalMinor, 90000);
  assert.equal(first.body.data.payableMinor, 90000);
  assert.equal(first.body.data.creditBalanceMinor, 18000);
  const repeat = await request("/purchases", "POST", input);
  assert.equal(repeat.body.data.id, first.body.data.id);
  assert.equal((await request(`/purchases/credit-balance/${supplier.id}`)).body.data.balanceMinor, 18000);
  const second = await request("/purchases", "POST", { ...input, idempotencyKey: "purchase-credit-second", creditAppliedMinor: 10000, items: [{ ...input.items[0], damagedQuantity: "0", damageCreditMinor: 0 }] });
  assert.equal(second.status, 201, JSON.stringify(second.body));
  assert.equal(second.body.data.payableMinor, 80000);
  assert.equal(second.body.data.creditBalanceMinor, 8000);
  assert.equal((await request("/purchases", "POST", { ...input, idempotencyKey: "purchase-credit-overdraw", creditAppliedMinor: 9000 })).status, 400);
  assert.equal((await request(`/purchases/credit-balance/${other.id}`)).body.data.balanceMinor, 0);
  const old = await Purchase.findById(first.body.data.id).orFail();
  assert.equal(old.items[0].damageDeductionMinor, 0);
  assert.equal(old.netTotalMinor, 90000);
});

test("one invoice saves all supplier deliveries and applies credits independently", async () => {
  const firstSupplier = (await request("/suppliers", "POST", { name: "Daily bread supplier A" })).body.data;
  const secondSupplier = (await request("/suppliers", "POST", { name: "Daily bread supplier B" })).body.data;
  const bread = (await request("/products", "POST", { name: "Daily sliced bread", defaultPurchasePriceMinor: 2000, defaultSalePriceMinor: 2500 })).body.data;
  const buns = (await request("/products", "POST", { name: "Daily bread buns", defaultPurchasePriceMinor: 500, defaultSalePriceMinor: 700 })).body.data;
  const less = { type: "none" };
  for (const [supplierId, productId, purchasePriceMinor] of [[firstSupplier.id, bread.id, 2000], [firstSupplier.id, buns.id, 500], [secondSupplier.id, bread.id, 1800]]) {
    assert.equal((await request("/supplier-products", "POST", { supplierId, productId, purchasePriceMinor, less })).status, 201);
  }
  const line = (productId: string, unitPriceMinor: number, quantity: string, damagedQuantity = "0", damageCreditMinor = 0) =>
    ({ productId, unitPriceMinor, quantity, damagedQuantity, damageCreditMinor, less });
  for (const [supplier, price, credit] of [[firstSupplier, 2000, 1000], [secondSupplier, 1800, 300]]) {
    const opened = await request("/purchases", "POST", { businessDate: "2026-12-29", supplierId: supplier.id, idempotencyKey: `daily-opening-${supplier.id}`,
      creditAppliedMinor: 0, items: [line(bread.id, price, "1", "1", credit)] });
    assert.equal(opened.status, 201, JSON.stringify(opened.body));
  }
  const countBefore = await Purchase.countDocuments();
  const input = { businessDate: "2026-12-30", idempotencyKey: "daily-multi-supplier", suppliers: [
    { supplierId: firstSupplier.id, supplierInvoiceNumber: "A-1", creditAppliedMinor: 1000, items: [line(bread.id, 2000, "4", "1", 200), line(buns.id, 500, "5")] },
    { supplierId: secondSupplier.id, supplierInvoiceNumber: "B-1", creditAppliedMinor: 300, items: [line(bread.id, 1800, "3")] },
  ] };
  const created = await request("/purchases", "POST", input);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const invoice = created.body.data;
  const confirmedInvoice = await request(`/purchases/by-request/${input.idempotencyKey}`);
  assert.equal(confirmedInvoice.status, 200);
  assert.equal(confirmedInvoice.body.data.id, invoice.id);
  assert.equal(confirmedInvoice.body.data.suppliers.length, 2);
  assert.equal(confirmedInvoice.body.data.suppliers[0].items[0].quantity, "4");
  assert.equal((await request("/purchases/by-request/missing-request")).status, 404);
  assert.equal(invoice.netTotalMinor, 15900);
  assert.equal(invoice.payableMinor, 14600);
  assert.equal(await Purchase.countDocuments(), countBefore + 1);
  assert.equal(await PurchaseCredit.countDocuments({ purchaseId: invoice.id }), 2);
  assert.equal((await request("/purchases", "POST", input)).body.data.id, invoice.id);
  assert.equal(await Purchase.countDocuments(), countBefore + 1);

  const detail = (await request(`/purchases/${invoice.id}`)).body.data;
  assert.equal(detail.supplierCount, 2);
  assert.deepEqual(detail.suppliers.map((group: { items: unknown[] }) => group.items.length), [2, 1]);
  assert.equal(detail.suppliers[0].items[0].damageCreditMinor, 200);
  assert.equal(detail.suppliers[1].items[0].damageCreditMinor, 0);
  assert.equal(detail.suppliers[0].payableMinor, 9500);
  assert.equal(detail.suppliers[1].payableMinor, 5100);
  assert.equal((await request(`/purchases/credit-balance/${firstSupplier.id}`)).body.data.balanceMinor, 200);
  assert.equal((await request(`/purchases/credit-balance/${secondSupplier.id}`)).body.data.balanceMinor, 0);
  const history = (await request("/purchases?limit=100")).body.data;
  const listed = history.find((record: { id: string }) => record.id === invoice.id);
  assert.equal(listed.payableMinor, 14600);
  assert.equal(listed.supplierCount, 2);
  assert.equal(Object.hasOwn(listed, "items"), false);
  const legacyPurchase = history.find((record: { id: string; supplierCount: number }) => record.id !== invoice.id && record.supplierCount === 1);
  assert.ok(legacyPurchase);
  assert.equal((await request(`/purchases/${new Types.ObjectId()}`)).status, 404);

  const rejected = await request("/purchases", "POST", { ...input, idempotencyKey: "daily-multi-failed", suppliers: [
    { ...input.suppliers[0], creditAppliedMinor: 200 }, { ...input.suppliers[1], creditAppliedMinor: 1 },
  ] });
  assert.equal(rejected.status, 400);
  assert.equal(await Purchase.countDocuments(), countBefore + 1);
  assert.equal((await request(`/purchases/credit-balance/${firstSupplier.id}`)).body.data.balanceMinor, 200);
});

test("crate purchases compute piece totals server-side and preserve snapshots", async () => {
  const supplier = (await request("/suppliers", "POST", { name: "Bakery Crate Supplier" })).body.data;
  const crateProduct = (await request("/products", "POST", {
    name: "Perfect Bread 450g",
    unit: "crate",
    piecesPerCrate: 12,
    defaultPurchasePriceMinor: 2000,
    defaultSalePriceMinor: 2500,
  })).body.data;
  assert.equal(crateProduct.unit, "crate");
  assert.equal(crateProduct.piecesPerCrate, 12);

  const pieceProduct = (await request("/products", "POST", {
    name: "Loose Bun",
    unit: "piece",
    defaultPurchasePriceMinor: 500,
    defaultSalePriceMinor: 700,
  })).body.data;
  assert.equal(pieceProduct.piecesPerCrate, null);

  for (const [productId, price] of [[crateProduct.id, 2000], [pieceProduct.id, 500]]) {
    assert.equal((await request("/supplier-products", "POST", {
      supplierId: supplier.id,
      productId,
      purchasePriceMinor: price,
      less: { type: "none" },
    })).status, 201);
  }

  const sp = await request(`/supplier-products?supplierId=${supplier.id}&status=active`);
  assert.equal(sp.body.data.find((item: { productId: string }) => item.productId === crateProduct.id).piecesPerCrate, 12);

  const purchase = await request("/purchases", "POST", {
    businessDate: "2026-12-30",
    idempotencyKey: "crate-integration-1",
    suppliers: [{
      supplierId: supplier.id,
      creditAppliedMinor: 0,
      items: [{
        productId: crateProduct.id,
        crateCount: 2,
        loosePieces: 4,
        damagedQuantity: "3",
        unitPriceMinor: 2000,
        less: { type: "none" },
        damageCreditMinor: 0,
      }],
    }],
  });
  assert.equal(purchase.status, 201, JSON.stringify(purchase.body));
  assert.equal(purchase.body.data.netTotalMinor, 56000);

  const detail = (await request(`/purchases/${purchase.body.data.id}`)).body.data;
  assert.equal(detail.items[0].piecesPerCrate, 12);
  assert.equal(detail.items[0].crateCount, 2);
  assert.equal(detail.items[0].loosePieces, 4);
  assert.equal(detail.items[0].quantity, "28");
  assert.equal(detail.items[0].damagedQuantity, "3");

  // Rejects mismatched submitted quantity, damage > total pieces, and crate input on non-crate products.
  for (const badItem of [
    { productId: crateProduct.id, crateCount: 2, loosePieces: 0, quantity: "25", damagedQuantity: "0", unitPriceMinor: 2000, less: { type: "none" }, damageCreditMinor: 0 },
    { productId: crateProduct.id, crateCount: 1, loosePieces: 0, damagedQuantity: "13", unitPriceMinor: 2000, less: { type: "none" }, damageCreditMinor: 0 },
    { productId: pieceProduct.id, crateCount: 1, loosePieces: 0, damagedQuantity: "0", unitPriceMinor: 500, less: { type: "none" }, damageCreditMinor: 0 },
  ]) {
    const rejected = await request("/purchases", "POST", {
      businessDate: "2026-12-30",
      idempotencyKey: `crate-bad-${Math.random()}`,
      suppliers: [{ supplierId: supplier.id, creditAppliedMinor: 0, items: [badItem] }],
    });
    assert.equal(rejected.status, 400);
  }

  // Changing piecesPerCrate later does not alter historical purchase snapshots.
  const updated = await request(`/products/${crateProduct.id}`, "PATCH", { piecesPerCrate: 10 });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.piecesPerCrate, 10);
  const reloaded = (await request(`/purchases/${purchase.body.data.id}`)).body.data;
  assert.equal(reloaded.items[0].piecesPerCrate, 12);
  assert.equal(reloaded.items[0].quantity, "28");
});
