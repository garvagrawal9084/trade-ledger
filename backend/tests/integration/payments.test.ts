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
import { AuditLog, Payment, Purchase } from "../../src/models/index.ts";

const testDatabaseName = `billing_payments_test_${randomBytes(8).toString("hex")}`;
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
        assert.ok(testDatabaseName.startsWith("billing_payments_test_"));
        await database.dropDatabase();
        assert.equal((await database.listCollections({}, { nameOnly: true }).toArray()).length, 0);
        console.log("Temporary payments Atlas test database removed.");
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

test("payments track partial, multi-invoice, multi-supplier balances, idempotency and cancellation audit logs", async () => {
  const supplierA = (await request("/suppliers", "POST", { name: "Payment Supplier A" })).body.data;
  const supplierB = (await request("/suppliers", "POST", { name: "Payment Supplier B" })).body.data;
  const product = (await request("/products", "POST", { name: "Payment Product", defaultPurchasePriceMinor: 10000, defaultSalePriceMinor: 12000 })).body.data;
  const less = { type: "none" };

  assert.equal((await request("/supplier-products", "POST", { supplierId: supplierA.id, productId: product.id, purchasePriceMinor: 10000, less })).status, 201);
  assert.equal((await request("/supplier-products", "POST", { supplierId: supplierB.id, productId: product.id, purchasePriceMinor: 5000, less })).status, 201);

  // Invoice 1: multi-supplier (A owes 10000, B owes 5000).
  const firstInvoice = (await request("/purchases", "POST", {
    businessDate: "2026-12-28",
    idempotencyKey: "pay-test-inv-1",
    suppliers: [
      { supplierId: supplierA.id, supplierInvoiceNumber: "A-101", creditAppliedMinor: 0, items: [{ productId: product.id, quantity: "1", damagedQuantity: "0", unitPriceMinor: 10000, less, damageCreditMinor: 0 }] },
      { supplierId: supplierB.id, supplierInvoiceNumber: "B-201", creditAppliedMinor: 0, items: [{ productId: product.id, quantity: "1", damagedQuantity: "0", unitPriceMinor: 5000, less, damageCreditMinor: 0 }] },
    ],
  })).body.data;

  // Invoice 2: supplier A only (A owes 20000).
  const secondInvoice = (await request("/purchases", "POST", {
    businessDate: "2026-12-29",
    idempotencyKey: "pay-test-inv-2",
    suppliers: [
      { supplierId: supplierA.id, supplierInvoiceNumber: "A-102", creditAppliedMinor: 0, items: [{ productId: product.id, quantity: "2", damagedQuantity: "0", unitPriceMinor: 10000, less, damageCreditMinor: 0 }] },
    ],
  })).body.data;

  // Verify initial outstanding balances.
  const initialA = (await request(`/payments/outstanding?supplierId=${supplierA.id}`)).body.data;
  assert.equal(initialA.totalOutstandingMinor, 30000);
  assert.equal(initialA.invoices.length, 2);
  assert.equal(initialA.invoices[0].purchaseId, firstInvoice.id);
  assert.equal(initialA.invoices[0].supplierInvoiceNumber, "A-101");

  // Reject unallocated / overpayment / wrong supplier.
  assert.equal((await request("/payments", "POST", {
    businessDate: "2026-12-30",
    supplierId: supplierA.id,
    idempotencyKey: "pay-over-unallocated",
    amountMinor: 12000,
    allocations: [{ purchaseId: firstInvoice.id, amountMinor: 10000 }],
  })).status, 400);

  assert.equal((await request("/payments", "POST", {
    businessDate: "2026-12-30",
    supplierId: supplierA.id,
    idempotencyKey: "pay-over-share",
    amountMinor: 11000,
    allocations: [{ purchaseId: firstInvoice.id, amountMinor: 11000 }],
  })).status, 400);

  assert.equal((await request("/payments", "POST", {
    businessDate: "2026-12-30",
    supplierId: supplierB.id,
    idempotencyKey: "pay-wrong-supplier",
    amountMinor: 1000,
    allocations: [{ purchaseId: secondInvoice.id, amountMinor: 1000 }],
  })).status, 400);

  // Partial payment to supplier A on Invoice 1 (4000 of 10000).
  const firstPayload = {
    businessDate: "2026-12-30",
    supplierId: supplierA.id,
    idempotencyKey: "pay-a-partial-1",
    amountMinor: 4000,
    allocations: [{ purchaseId: firstInvoice.id, amountMinor: 4000 }],
    reference: "UPI UTR 001",
    notes: "First part payment",
  };
  const firstPaymentResult = await request("/payments", "POST", firstPayload);
  assert.equal(firstPaymentResult.status, 201, JSON.stringify(firstPaymentResult.body));
  const firstPayment = firstPaymentResult.body.data;
  assert.equal(firstPayment.receiptNumber, "PAY-000001");
  assert.equal(firstPayment.status, "recorded");
  assert.equal(firstPayment.allocations[0].invoiceNumber, firstInvoice.invoiceNumber);
  const confirmed = await request(`/payments/by-request/${firstPayload.idempotencyKey}`);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.data.id, firstPayment.id);
  assert.equal(confirmed.body.data.allocations[0].amountMinor, 4000);
  assert.equal((await request("/payments/by-request/missing-request")).status, 404);

  // Idempotent retry returns same receipt without duplicating.
  const retry = await request("/payments", "POST", firstPayload);
  assert.equal(retry.status, 201);
  assert.equal(retry.body.data.id, firstPayment.id);
  assert.equal(await Payment.countDocuments(), 1);

  // Reusing idempotency key with different content returns 409.
  assert.equal((await request("/payments", "POST", { ...firstPayload, reference: "DIFFERENT" })).status, 409);

  // Split payment across Invoice 1 (remaining 6000) and Invoice 2 (10000 of 20000).
  const secondPaymentResult = await request("/payments", "POST", {
    businessDate: "2026-12-30",
    supplierId: supplierA.id,
    idempotencyKey: "pay-a-split-2",
    amountMinor: 16000,
    allocations: [
      { purchaseId: firstInvoice.id, amountMinor: 6000 },
      { purchaseId: secondInvoice.id, amountMinor: 10000 },
    ],
    reference: "NEFT 002",
  });
  assert.equal(secondPaymentResult.status, 201, JSON.stringify(secondPaymentResult.body));
  const secondPayment = secondPaymentResult.body.data;
  assert.equal(secondPayment.receiptNumber, "PAY-000002");

  // Confirm Invoice 1 supplier A share is fully paid, supplier B share is still unpaid.
  const inv1Detail = (await request(`/purchases/${firstInvoice.id}`)).body.data;
  assert.equal(inv1Detail.payableMinor, 15000);
  assert.equal(inv1Detail.paidMinor, 10000);
  assert.equal(inv1Detail.outstandingMinor, 5000);
  assert.equal(inv1Detail.suppliers[0].paidMinor, 10000);
  assert.equal(inv1Detail.suppliers[0].outstandingMinor, 0);
  assert.equal(inv1Detail.suppliers[1].paidMinor, 0);
  assert.equal(inv1Detail.suppliers[1].outstandingMinor, 5000);
  assert.equal(inv1Detail.payments.length, 2);

  // Purchase history reflects paid & outstanding balances.
  const history = (await request("/purchases?limit=20")).body.data;
  const listedInv1 = history.find((item: { id: string }) => item.id === firstInvoice.id);
  assert.equal(listedInv1.paidMinor, 10000);
  assert.equal(listedInv1.outstandingMinor, 5000);

  // Confirm supplier A outstanding balance now only shows Invoice 2 remaining 10000.
  const midA = (await request(`/payments/outstanding?supplierId=${supplierA.id}`)).body.data;
  assert.equal(midA.totalOutstandingMinor, 10000);
  assert.equal(midA.invoices.length, 1);
  assert.equal(midA.invoices[0].purchaseId, secondInvoice.id);
  assert.equal(midA.invoices[0].paidMinor, 10000);
  assert.equal(midA.invoices[0].outstandingMinor, 10000);

  // Cancelling a payment excludes it from paid totals and writes an audit log.
  const cancelRes = await request(`/payments/${secondPayment.id}/cancel`, "POST", { reason: "Bank transfer bounced" });
  assert.equal(cancelRes.status, 200, JSON.stringify(cancelRes.body));
  assert.equal(cancelRes.body.data.status, "cancelled");
  assert.equal(cancelRes.body.data.cancellation.reason, "Bank transfer bounced");
  assert.equal((await request(`/payments/${secondPayment.id}/cancel`, "POST", { reason: "Duplicate cancel" })).status, 409);
  assert.equal(await AuditLog.countDocuments({ entityType: "payment", entityId: new Types.ObjectId(secondPayment.id), action: "cancelled" }), 1);

  // Outstanding balance for supplier A is restored (6000 on Invoice 1 + 20000 on Invoice 2 = 26000).
  const afterCancelA = (await request(`/payments/outstanding?supplierId=${supplierA.id}`)).body.data;
  assert.equal(afterCancelA.totalOutstandingMinor, 26000);

  // Purchase detail only counts recorded payments (firstPayment = 4000).
  const inv1AfterCancel = (await request(`/purchases/${firstInvoice.id}`)).body.data;
  assert.equal(inv1AfterCancel.paidMinor, 4000);
  assert.equal(inv1AfterCancel.outstandingMinor, 11000);
  assert.equal(inv1AfterCancel.payments.length, 1);

  // Deactivated supplier can still have old unpaid invoices settled.
  assert.equal((await request(`/suppliers/${supplierB.id}`, "PATCH", { active: false })).status, 200);
  const payInactiveB = await request("/payments", "POST", {
    businessDate: "2026-12-30",
    supplierId: supplierB.id,
    idempotencyKey: "pay-b-final",
    amountMinor: 5000,
    allocations: [{ purchaseId: firstInvoice.id, amountMinor: 5000 }],
    reference: "Cash",
  });
  assert.equal(payInactiveB.status, 201);
  assert.equal((await request(`/payments/outstanding?supplierId=${supplierB.id}`)).body.data.totalOutstandingMinor, 0);

  // Verify purchase invoice totals themselves were never mutated by payments.
  const storedPurchase = await Purchase.findById(firstInvoice.id).orFail();
  assert.equal(storedPurchase.netTotalMinor, 15000);

  // Reports separate invoice date from receipt date and retain supplier balances after cancellation.
  const dailyPurchase = await request("/reports/purchases?businessDate=2026-12-28");
  assert.equal(dailyPurchase.status, 200);
  assert.equal(dailyPurchase.body.data.purchases.netTotalMinor, 15000);
  assert.equal(dailyPurchase.body.data.purchases.paidAgainstDateMinor, 9000);
  assert.equal(dailyPurchase.body.data.purchases.outstandingAgainstDateMinor, 6000);
  assert.equal(dailyPurchase.body.data.invoices[0].id, firstInvoice.id);
  assert.equal(dailyPurchase.body.data.suppliers.length, 2);
  assert.equal(dailyPurchase.body.data.payments.totalPaidMinor, 0);
  const analytics = await request("/analytics?startDate=2026-12-28&endDate=2026-12-31");
  assert.equal(analytics.status, 200);
  assert.equal(analytics.body.data.summary.purchases.netTotalMinor, 35000);
  assert.equal(analytics.body.data.summary.purchases.outstandingAgainstDateMinor, 26000);
  assert.equal(analytics.body.data.daily[2].paymentsMinor, 9000);
  assert.equal(analytics.body.data.daily[3].netPurchasesMinor, 0);
  assert.equal((await request("/analytics?startDate=2026-12-31&endDate=2026-12-28")).status, 400);

  // List filters and 404 checks.
  assert.equal((await request(`/payments?supplierId=${supplierA.id}&status=cancelled`)).body.pagination.total, 1);
  assert.equal((await request(`/payments?supplierId=${supplierA.id}&status=recorded`)).body.pagination.total, 1);
  assert.equal((await request(`/payments/${new Types.ObjectId()}`)).status, 404);
});
