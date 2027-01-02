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
import { AuditLog, DriverSale } from "../../src/models/index.ts";

const testDatabaseName = `billing_dsp_test_${randomBytes(6).toString("hex")}`;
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
        server?.close(error => (error ? reject(error) : resolve()));
      });
    }
  } finally {
    try {
      if (ownsDatabase) {
        const database = mongoose.connection.db;
        assert.ok(database);
        assert.equal(database.databaseName, testDatabaseName);
        assert.ok(testDatabaseName.startsWith("billing_dsp_test_"));
        await database.dropDatabase();
        assert.equal((await database.listCollections({}, { nameOnly: true }).toArray()).length, 0);
        console.log("Temporary driver sales Atlas test database removed.");
      }
    } finally {
      await disconnectDatabase();
    }
  }
});

async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    signal: AbortSignal.timeout(20000),
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}

test("driver dispatches support areas, idempotency, edit while open and finalized, settlement, cancellation and audit logs", async () => {
  const driverA = (await request("/drivers", "POST", { name: "Ramesh" })).body.data;
  const driverB = (await request("/drivers", "POST", { name: "Suresh" })).body.data;
  const areaA = (await request("/areas", "POST", { name: "Downtown" })).body.data;
  const areaB = (await request("/areas", "POST", { name: "North Zone" })).body.data;
  const whiteBread = (await request("/products", "POST", {
    name: "White Bread",
    unit: "pkt",
    defaultPurchasePriceMinor: 1600,
    defaultSalePriceMinor: 2000,
  })).body.data;
  const brownBread = (await request("/products", "POST", {
    name: "Brown Bread",
    unit: "pkt",
    defaultPurchasePriceMinor: 2400,
    defaultSalePriceMinor: 3000,
  })).body.data;
  const pav = (await request("/products", "POST", {
    name: "Pav",
    unit: "pkt",
    defaultPurchasePriceMinor: 1200,
    defaultSalePriceMinor: 1500,
  })).body.data;

  // Configure area-specific selling prices and verify duplicate protection.
  const downtownWhite = await request("/area-products", "POST", {
    areaId: areaA.id,
    productId: whiteBread.id,
    salePriceMinor: 2000,
  });
  assert.equal(downtownWhite.status, 201, JSON.stringify(downtownWhite.body));
  assert.equal(
    (await request("/area-products", "POST", {
      areaId: areaA.id,
      productId: whiteBread.id,
      salePriceMinor: 2100,
    })).status,
    409,
  );
  const northWhite = await request("/area-products", "POST", {
    areaId: areaB.id,
    productId: whiteBread.id,
    salePriceMinor: 2200,
  });
  assert.equal(northWhite.status, 201);
  assert.equal((await request(`/area-products?areaId=${areaB.id}&status=active`)).body.data[0].salePriceMinor, 2200);

  // Create initial dispatch for Ramesh in Downtown.
  const createPayload = {
    businessDate: "2026-12-30",
    driverId: driverA.id,
    areaId: areaA.id,
    idempotencyKey: "dsp-ramesh-1",
    items: [
      { productId: whiteBread.id, dispatchedQuantity: "50", saleUnitPriceMinor: 2000 },
    ],
  };
  const createRes = await request("/driver-sales", "POST", createPayload);
  assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
  const created = createRes.body.data;
  assert.equal(created.dispatchNumber, "DSP-000001");
  assert.equal(created.areaId, areaA.id);
  assert.equal(created.areaName, "Downtown");
  assert.equal(created.status, "dispatched");
  assert.equal(created.grossTotalMinor, 100000);
  assert.equal(created.returnTotalMinor, null);
  assert.equal(created.netSalesTotalMinor, null);
  assert.equal(created.items[0].returnedQuantity, null);
  const confirmedDispatch = await request(`/driver-sales/by-request/${createPayload.idempotencyKey}`);
  assert.equal(confirmedDispatch.status, 200);
  assert.equal(confirmedDispatch.body.data.id, created.id);
  assert.equal(confirmedDispatch.body.data.items[0].dispatchedQuantity, "50");
  assert.equal((await request("/driver-sales/by-request/missing-request")).status, 404);

  // Changing area price later does not rewrite saved dispatch snapshot.
  assert.equal(
    (await request(`/area-products/${downtownWhite.body.data.id}`, "PATCH", { salePriceMinor: 2500 })).status,
    200,
  );
  assert.equal((await request(`/driver-sales/${created.id}`)).body.data.items[0].saleUnitPriceMinor, 2000);

  // Idempotent retry returns the same dispatch without duplicating.
  const retryRes = await request("/driver-sales", "POST", createPayload);
  assert.equal(retryRes.status, 201);
  assert.equal(retryRes.body.data.id, created.id);
  assert.equal(await DriverSale.countDocuments(), 1);

  // Conflicting idempotency key returns 409.
  assert.equal(
    (await request("/driver-sales", "POST", { ...createPayload, businessDate: "2026-12-29" })).status,
    409,
  );

  // Reject settling with a missing product or excessive return.
  assert.equal(
    (await request(`/driver-sales/${created.id}/settle`, "POST", {
      version: created.version,
      items: [{ productId: whiteBread.id, returnedQuantity: "51" }],
    })).status,
    400,
  );
  assert.equal(
    (await request(`/driver-sales/${created.id}/settle`, "POST", {
      version: created.version,
      items: [{ productId: whiteBread.id, returnedQuantity: "0" }],
    })).status,
    200,
  );

  // Create a second dispatch for testing full edit + settle + edit finalized + cancel flow.
  const secondPayload = {
    businessDate: "2026-12-30",
    driverId: driverA.id,
    areaId: areaA.id,
    idempotencyKey: "dsp-ramesh-2",
    items: [
      { productId: whiteBread.id, dispatchedQuantity: "40", saleUnitPriceMinor: 2000 },
    ],
  };
  const second = (await request("/driver-sales", "POST", secondPayload)).body.data;
  assert.equal(second.dispatchNumber, "DSP-000002");

  // Edit open dispatch: adjust quantity, add Brown Bread, change driver to Suresh and area to North Zone.
  const editOpenRes = await request(`/driver-sales/${second.id}`, "PATCH", {
    version: second.version,
    businessDate: "2026-12-30",
    driverId: driverB.id,
    areaId: areaB.id,
    items: [
      { productId: whiteBread.id, dispatchedQuantity: "60", saleUnitPriceMinor: 2100 },
      { productId: brownBread.id, dispatchedQuantity: "20", saleUnitPriceMinor: 3000 },
    ],
  });
  assert.equal(editOpenRes.status, 200, JSON.stringify(editOpenRes.body));
  const editedOpen = editOpenRes.body.data;
  assert.equal(editedOpen.status, "dispatched");
  assert.equal(editedOpen.driverId, driverB.id);
  assert.equal(editedOpen.driverName, "Suresh");
  assert.equal(editedOpen.areaId, areaB.id);
  assert.equal(editedOpen.areaName, "North Zone");
  assert.equal(editedOpen.grossTotalMinor, 60 * 2100 + 20 * 3000);
  assert.ok(editedOpen.version > second.version);
  assert.equal(editedOpen.auditLogs.length, 1);
  assert.equal(editedOpen.auditLogs[0].action, "corrected");

  // Late idempotent retry matches original snapshot preserved in auditLogs.
  const lateRetry = await request("/driver-sales", "POST", secondPayload);
  assert.equal(lateRetry.status, 201, JSON.stringify(lateRetry.body));
  assert.equal(lateRetry.body.data.id, second.id);

  // Stale version rejected.
  assert.equal(
    (await request(`/driver-sales/${second.id}/settle`, "POST", {
      version: second.version,
      items: [
        { productId: whiteBread.id, returnedQuantity: "5" },
        { productId: brownBread.id, returnedQuantity: "0" },
      ],
    })).status,
    409,
  );

  // Settle open dispatch -> finalized invoice.
  const settleRes = await request(`/driver-sales/${second.id}/settle`, "POST", {
    version: editedOpen.version,
    items: [
      { productId: whiteBread.id, returnedQuantity: "10" },
      { productId: brownBread.id, returnedQuantity: "2" },
    ],
  });
  assert.equal(settleRes.status, 200, JSON.stringify(settleRes.body));
  const settled = settleRes.body.data;
  assert.equal(settled.status, "finalized");
  assert.equal(settled.returnTotalMinor, 10 * 2100 + 2 * 3000);
  assert.equal(settled.netSalesTotalMinor, 50 * 2100 + 18 * 3000);
  assert.equal(settled.items[0].soldQuantity, "50");
  assert.equal(settled.items[1].soldQuantity, "18");

  // Rename product and deactivate driver, area & product; historical invoice stays editable & intact.
  assert.equal((await request(`/drivers/${driverB.id}`, "PATCH", { name: "Suresh Kumar", active: false })).status, 200);
  assert.equal((await request(`/areas/${areaB.id}`, "PATCH", { name: "North Sector", active: false })).status, 200);
  assert.equal((await request(`/products/${brownBread.id}`, "PATCH", { name: "Whole Wheat", active: false })).status, 200);

  // Editing finalized invoice requires a reason.
  assert.equal(
    (await request(`/driver-sales/${second.id}`, "PATCH", {
      version: settled.version,
      businessDate: "2026-12-30",
      items: [
        { productId: whiteBread.id, dispatchedQuantity: "60", returnedQuantity: "8", saleUnitPriceMinor: 2100 },
        { productId: brownBread.id, dispatchedQuantity: "20", returnedQuantity: "2", saleUnitPriceMinor: 3000 },
      ],
    })).status,
    400,
  );

  // Edit finalized invoice: change return count, keep deactivated driver, area & brown bread snapshots, add active Pav.
  const editFinalRes = await request(`/driver-sales/${second.id}`, "PATCH", {
    version: settled.version,
    businessDate: "2026-12-30",
    driverId: driverB.id,
    areaId: areaB.id,
    reason: "Recounted returned bread at depot",
    items: [
      { productId: whiteBread.id, dispatchedQuantity: "60", returnedQuantity: "8", saleUnitPriceMinor: 2100 },
      { productId: brownBread.id, dispatchedQuantity: "20", returnedQuantity: "2", saleUnitPriceMinor: 3000 },
      { productId: pav.id, dispatchedQuantity: "10", returnedQuantity: "0", saleUnitPriceMinor: 1500 },
    ],
  });
  assert.equal(editFinalRes.status, 200, JSON.stringify(editFinalRes.body));
  const editedFinal = editFinalRes.body.data;
  assert.equal(editedFinal.driverName, "Suresh");
  assert.equal(editedFinal.areaName, "North Zone");
  assert.equal(editedFinal.items[1].productName, "Brown Bread");
  assert.equal(editedFinal.items[2].productName, "Pav");
  assert.equal(editedFinal.netSalesTotalMinor, 52 * 2100 + 18 * 3000 + 10 * 1500);
  assert.equal(editedFinal.auditLogs.length, 2);
  assert.equal(editedFinal.auditLogs[0].reason, "Recounted returned bread at depot");

  // Also test idempotency retry after settle-only (no edit audit log).
  const firstRetry = await request("/driver-sales", "POST", createPayload);
  assert.equal(firstRetry.status, 201);
  assert.equal(firstRetry.body.data.status, "finalized");

  // The sales-only and combined reports agree and preserve saved product and driver names.
  const [salesReport, combinedReport, summaryReport] = await Promise.all([
    request("/reports/sales?businessDate=2026-12-30"),
    request("/reports/daily?businessDate=2026-12-30"),
    request("/reports/daily/summary?businessDate=2026-12-30"),
  ]);
  assert.equal(salesReport.status, 200);
  assert.equal(combinedReport.status, 200);
  assert.equal(summaryReport.status, 200);
  assert.equal(Object.hasOwn(summaryReport.body.data, "dispatches"), false);
  for (const key of Object.keys(summaryReport.body.data)) {
    assert.deepEqual(summaryReport.body.data[key], combinedReport.body.data[key]);
  }
  assert.deepEqual(salesReport.body.data.sales, combinedReport.body.data.sales);
  assert.equal(salesReport.body.data.sales.finalizedCount, 2);
  assert.ok(salesReport.body.data.salesProducts.some((row: { name: string }) => row.name === "Brown Bread"));
  assert.ok(salesReport.body.data.drivers.some((row: { driverName: string }) => row.driverName === "Suresh"));

  // Cancel invoice writes audit log and blocks further edits/cancels.
  const cancelRes = await request(`/driver-sales/${second.id}/cancel`, "POST", {
    reason: "Entered wrong day",
    version: editedFinal.version,
  });
  assert.equal(cancelRes.status, 200, JSON.stringify(cancelRes.body));
  assert.equal(cancelRes.body.data.status, "cancelled");
  assert.equal((await request(`/driver-sales/${second.id}/cancel`, "POST", { reason: "Again" })).status, 409);
  assert.equal(
    (await request(`/driver-sales/${second.id}`, "PATCH", {
      version: cancelRes.body.data.version,
      businessDate: "2026-12-30",
      reason: "Try editing cancelled",
      items: [{ productId: whiteBread.id, dispatchedQuantity: "1", returnedQuantity: "0", saleUnitPriceMinor: 2000 }],
    })).status,
    409,
  );
  assert.equal(
    await AuditLog.countDocuments({ entityType: "driverSale", entityId: new Types.ObjectId(second.id) }),
    3,
  );

  // List filters and 404 checks.
  assert.equal((await request("/driver-sales?status=finalized")).body.pagination.total, 1);
  assert.equal((await request("/driver-sales?status=cancelled")).body.pagination.total, 1);
  assert.equal((await request(`/driver-sales?driverId=${driverA.id}`)).body.pagination.total, 1);
  assert.equal((await request(`/driver-sales?areaId=${areaA.id}`)).body.pagination.total, 1);
  assert.equal((await request(`/driver-sales?areaId=${areaB.id}`)).body.pagination.total, 1);
  assert.equal((await request(`/driver-sales/${new Types.ObjectId()}`)).status, 404);
});

test("damage handover creation and cancellation are confirmable without duplicating supplier credit", async () => {
  const supplier = (await request("/suppliers", "POST", { name: "Handover confirmation supplier" })).body.data;
  const driver = (await request("/drivers", "POST", { name: "Handover driver" })).body.data;
  const area = (await request("/areas", "POST", { name: "Handover area" })).body.data;
  const product = (await request("/products", "POST", { name: "Handover bread", defaultPurchasePriceMinor: 200, defaultSalePriceMinor: 300 })).body.data;
  const saleInput = { businessDate: "2026-12-30", driverId: driver.id, areaId: area.id, idempotencyKey: "handover-dispatch", items: [{ productId: product.id, dispatchedQuantity: "10", saleUnitPriceMinor: 300 }] };
  const createdSale = await request("/driver-sales", "POST", saleInput);
  assert.equal(createdSale.status, 201);
  const sale = createdSale.body.data;
  const settled = await request(`/driver-sales/${sale.id}/settle`, "POST", { version: sale.version, items: [{ productId: product.id, returnedQuantity: "1", damagedQuantity: "3" }] });
  assert.equal(settled.status, 200);

  const input = { businessDate: "2026-12-30", supplierId: supplier.id, idempotencyKey: "handover-confirmation", reference: "Credit slip", notes: "Damaged bread", items: [{ driverSaleId: sale.id, productId: product.id, quantity: "2", creditMinor: 400 }] };
  const created = await request("/damage-handovers", "POST", input);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const handover = created.body.data;
  const lookup = `/damage-handovers/by-request/${input.idempotencyKey}`;
  const confirmed = await request(lookup);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.data.id, handover.id);
  assert.equal(confirmed.body.data.items[0].quantity, "2");
  assert.equal((await request("/damage-handovers/by-request/missing-request")).status, 404);
  const repeated = await request("/damage-handovers", "POST", input);
  assert.equal(repeated.status, 201);
  assert.equal(repeated.body.data.id, handover.id);
  assert.equal((await request(`/purchases/credit-balance/${supplier.id}`)).body.data.balanceMinor, 400);
  const saleAfterHandover = await request(`/driver-sales/${sale.id}`);
  assert.equal(saleAfterHandover.body.data.items[0].handedOverQuantity, "2");
  assert.equal(saleAfterHandover.body.data.items[0].remainingDamageQuantity, "1");
  const pending = await request(`/damage-handovers/pending?productId=${product.id}&page=1&limit=1`);
  assert.equal(pending.body.pagination.total, 1);
  assert.equal(pending.body.data[0].remainingQuantity, "1");
  const nextPending = await request(`/damage-handovers/pending?productId=${product.id}&page=2&limit=1`);
  assert.equal(nextPending.body.pagination.total, 1);
  assert.deepEqual(nextPending.body.data, []);

  const cancel = { reason: "Corrected supplier slip", version: handover.version };
  const cancelled = await request(`/damage-handovers/${handover.id}/cancel`, "POST", cancel);
  assert.equal(cancelled.status, 200);
  assert.equal((await request(`/damage-handovers/${handover.id}/cancel`, "POST", cancel)).status, 409);
  const confirmedCancel = await request(lookup);
  assert.equal(confirmedCancel.body.data.status, "cancelled");
  assert.equal(confirmedCancel.body.data.version, handover.version + 1);
  assert.equal(confirmedCancel.body.data.auditLogs[0].reason, cancel.reason);
  assert.equal((await request(`/purchases/credit-balance/${supplier.id}`)).body.data.balanceMinor, 0);
  const saleAfterCancel = await request(`/driver-sales/${sale.id}`);
  assert.equal(saleAfterCancel.body.data.items[0].handedOverQuantity, "0");
  assert.equal(saleAfterCancel.body.data.items[0].remainingDamageQuantity, "3");
});

test("stock follows saved purchases, dispatches, corrections, returns and cancellations", async () => {
  const supplier = (await request("/suppliers", "POST", { name: "Stock supplier" })).body.data;
  const driver = (await request("/drivers", "POST", { name: "Stock driver" })).body.data;
  const area = (await request("/areas", "POST", { name: "Stock area" })).body.data;
  const product = (await request("/products", "POST", {
    name: "Stock bread", unit: "crate", piecesPerCrate: 12, defaultPurchasePriceMinor: 200, defaultSalePriceMinor: 300,
  })).body.data;
  assert.equal((await request("/supplier-products", "POST", {
    supplierId: supplier.id, productId: product.id, purchasePriceMinor: 200, less: { type: "none" },
  })).status, 201);

  async function stock() {
    const result = await request("/reports/stock");
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const rows = result.body.data.filter((row: { productId: string }) => row.productId === product.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].unit, "piece");
    return rows[0];
  }

  assert.equal((await stock()).available, "0");
  const purchaseInput = {
    businessDate: "2026-12-30", idempotencyKey: "stock-purchase", suppliers: [{ supplierId: supplier.id, creditAppliedMinor: 0,
      items: [{ productId: product.id, crateCount: 8, loosePieces: 4, damagedQuantity: "2", unitPriceMinor: 200,
        less: { type: "none" }, damageCreditMinor: 0 }] }],
  };
  const purchase = await request("/purchases", "POST", purchaseInput);
  assert.equal(purchase.status, 201, JSON.stringify(purchase.body));
  assert.equal((await request("/purchases", "POST", purchaseInput)).body.data.id, purchase.body.data.id);
  assert.deepEqual(await stock(), { productId: product.id, productName: product.name, active: true, unit: "piece",
    purchased: "100", purchaseDamaged: "2", dispatched: "0", returned: "0", available: "98" });

  const dispatchInput = { businessDate: "2026-12-30", driverId: driver.id, areaId: area.id,
    idempotencyKey: "stock-dispatch", items: [{ productId: product.id, crateCount: 5, loosePieces: 0, saleUnitPriceMinor: 300 }] };
  const created = await request("/driver-sales", "POST", dispatchInput);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal((await request("/driver-sales", "POST", dispatchInput)).body.data.id, created.body.data.id);
  assert.equal((await stock()).available, "38");

  const edited = await request(`/driver-sales/${created.body.data.id}`, "PATCH", {
    ...dispatchInput, idempotencyKey: undefined, version: created.body.data.version,
    items: [{ ...dispatchInput.items[0], loosePieces: 5 }],
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal((await stock()).available, "33");
  const settled = await request(`/driver-sales/${created.body.data.id}/settle`, "POST", {
    version: edited.body.data.version, items: [{ productId: product.id, returnedQuantity: "10", damagedQuantity: "3" }],
  });
  assert.equal(settled.status, 200, JSON.stringify(settled.body));
  assert.equal((await stock()).available, "43");

  const purchaseId = purchase.body.data.id;
  const detail = (await request(`/purchases/${purchaseId}`)).body.data;
  const corrected = await request(`/purchases/${purchaseId}`, "PATCH", {
    version: detail.version, businessDate: purchaseInput.businessDate, reason: "Corrected count",
    suppliers: [{ ...purchaseInput.suppliers[0], items: [{ ...purchaseInput.suppliers[0].items[0], loosePieces: 0 }] }],
  });
  assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
  assert.equal((await stock()).available, "39");
  assert.equal((await request(`/purchases/${purchaseId}/cancel`, "POST", {
    version: corrected.body.data.version, reason: "Stock test cancellation",
  })).status, 200);
  assert.equal((await stock()).available, "-55");
  assert.equal((await request(`/driver-sales/${created.body.data.id}/cancel`, "POST", {
    version: settled.body.data.version, reason: "Stock test cancellation",
  })).status, 200);
  assert.equal((await stock()).available, "0");
});
