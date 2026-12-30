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
import { DriverSale, Product, Purchase } from "../../src/models/index.ts";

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
