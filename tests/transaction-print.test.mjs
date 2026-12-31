import assert from "node:assert/strict";
import test from "node:test";
import { buildA4DocumentHtml } from "../src/features/printing/a4-document-html.ts";
import { paymentReceiptDocument, driverSaleDocument } from "../src/features/printing/transaction-documents.ts";

const settings = { businessName: "Ledger & Co", address: "<Depot>\nMarket Road", phone: "123", defaultPaperSize: "thermal58" };
const receipt = {
  receiptNumber: "PAY-000023",
  businessDate: "2026-12-30",
  supplierName: "Supplier <A>",
  currency: "INR",
  status: "recorded",
  amountMinor: 135050,
  reference: "Bank & transfer",
  notes: "Part payment <script>alert(1)</script>",
  allocations: [
    { purchaseId: "a", invoiceNumber: "PUR-000001", supplierInvoiceNumber: "SUP-1", businessDate: "2026-12-29", amountMinor: 100000 },
    { purchaseId: "b", invoiceNumber: null, supplierInvoiceNumber: null, businessDate: null, amountMinor: 35050 },
  ],
};
const sale = {
  dispatchNumber: "DSP-000023",
  businessDate: "2026-12-30",
  driverName: "Driver & Co",
  areaName: "North <Zone>",
  currency: "INR",
  status: "finalized",
  version: 2,
  grossTotalMinor: 100000,
  returnTotalMinor: 16000,
  netSalesTotalMinor: 84000,
  items: [{
    productName: "Bread <large>",
    unit: "packet",
    saleUnitPriceMinor: 2000,
    dispatchedQuantity: "50",
    returnedQuantity: "8",
    soldQuantity: "42",
    grossAmountMinor: 100000,
    returnAmountMinor: 16000,
    netSalesAmountMinor: 84000,
  }],
  auditLogs: [],
};

test("payment receipt prints the original reference, allocated amounts, date, currency and escaped notes", () => {
  const document = paymentReceiptDocument(receipt);
  assert.deepEqual(document.tables[0].rows.map(row => row.cells), [
    ["PUR-000001", "SUP-1", "29 Dec 2026", "₹1,000.00"],
    ["b", "—", "—", "₹350.50"],
  ]);
  assert.deepEqual(document.tables[1].rows[0].cells, ["Amount paid", "₹1,350.50"]);
  const html = buildA4DocumentHtml(document, settings);
  assert.match(html, /PAY-000023/);
  assert.match(html, /30 Dec 2026 · INR/);
  assert.match(html, /Supplier &lt;A&gt;/);
  assert.match(html, /Bank &amp; transfer/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Ledger &amp; Co/);
  assert.match(html, /size: A4/);
});

test("cancelled receipt preserves original amount and identifies exclusion from paid totals", () => {
  const document = paymentReceiptDocument({
    ...receipt,
    status: "cancelled",
    cancellation: { reason: "Duplicate receipt", cancelledAt: "2026-12-31T00:00:00Z" },
  });
  assert.match(document.notice, /CANCELLED - Excluded from paid totals/);
  assert.match(document.notice, /Duplicate receipt/);
  assert.deepEqual(document.tables[1].rows[0].cells, ["Original amount (cancelled)", "₹1,350.50"]);
});

test("finalized driver statement uses stored historical values and revision", () => {
  const document = driverSaleDocument(sale);
  assert.equal(document.title, "Finalized sales statement");
  assert.deepEqual(document.tables[0].rows[0].cells, [
    "Bread <large>", "packet", "₹20.00", "50", "8", "0", "42", "₹1,000.00", "₹160.00", "₹0.00", "₹840.00",
  ]);
  assert.deepEqual(document.tables[1].rows[3].cells, ["Net sales", "₹840.00"]);
  const html = buildA4DocumentHtml(document, settings);
  assert.match(html, /DSP-000023/);
  assert.match(html, /Driver &amp; Co/);
  assert.match(html, /North &lt;Zone&gt;/);
  assert.match(html, /Revision<\/strong> v3/);
  assert.match(html, /Bread &lt;large&gt;/);
  assert.match(html, /size: A4 landscape/);
  assert.match(html, /table-header-group/);
});

test("pending driver dispatch does not present speculative or missing returns as finalized sales", () => {
  const document = driverSaleDocument({
    ...sale,
    status: "dispatched",
    returnTotalMinor: null,
    netSalesTotalMinor: null,
    items: [{ ...sale.items[0], returnedQuantity: null, soldQuantity: null, returnAmountMinor: null, netSalesAmountMinor: null }],
  });
  assert.equal(document.title, "Driver dispatch");
  assert.match(document.notice, /PENDING RETURNS/);
  assert.deepEqual(document.tables[0].rows[0].cells, [
    "Bread <large>", "packet", "₹20.00", "50", "Pending", "Pending", "Pending", "₹1,000.00", "Pending", "Pending", "Pending",
  ]);
  assert.deepEqual(document.tables[1].rows[3].cells, ["Net sales awaiting settlement", "Pending"]);
});

test("confirmed zero returns remain zero and cancelled sales retain historical amounts", () => {
  const document = driverSaleDocument({
    ...sale,
    returnTotalMinor: 0,
    netSalesTotalMinor: 100000,
    items: [{ ...sale.items[0], returnedQuantity: "0", soldQuantity: "50", returnAmountMinor: 0, netSalesAmountMinor: 100000 }],
  });
  assert.equal(document.tables[0].rows[0].cells[4], "0");
  assert.equal(document.tables[0].rows[0].cells[8], "₹0.00");
  const cancelled = driverSaleDocument({
    ...sale,
    status: "cancelled",
    auditLogs: [{ action: "cancelled", reason: "Duplicate dispatch" }],
  });
  assert.match(cancelled.notice, /CANCELLED - Excluded from sales totals/);
  assert.match(cancelled.notice, /Duplicate dispatch/);
  assert.equal(cancelled.tables[1].title, "Original values (cancelled)");
  assert.deepEqual(cancelled.tables[1].rows[3].cells, ["Net sales", "₹840.00"]);
});

test("driver statement preserves saved crate quantities and separate damaged-return values", () => {
  const document = driverSaleDocument({
    ...sale,
    damageReturnTotalMinor: 4000,
    netSalesTotalMinor: 80000,
    items: [{
      ...sale.items[0],
      piecesPerCrate: 12,
      crateCount: 4,
      loosePieces: 2,
      damagedQuantity: "2",
      soldQuantity: "40",
      damageReturnAmountMinor: 4000,
      netSalesAmountMinor: 80000,
    }],
  });
  const cells = document.tables[0].rows[0].cells;
  assert.match(cells[0], /50 pcs \(4 crates × 12 \+ 2 pcs\)/);
  assert.equal(cells[1], "pcs");
  assert.equal(cells[5], "2");
  assert.equal(cells[9], "₹40.00");
  assert.deepEqual(document.tables[1].rows[2].cells, ["Damage return value", "₹40.00"]);
  assert.deepEqual(document.tables[1].rows[3].cells, ["Net sales", "₹800.00"]);
});
