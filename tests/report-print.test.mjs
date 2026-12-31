import test from "node:test";
import assert from "node:assert/strict";
import { buildReportHtml } from "../src/features/reports/report-print.ts";

test("daily reports print each report independently with escaped values and repeatable table headers", () => {
  const settings = { businessName: "Ledger & Co", address: "<Depot>", phone: "123", defaultPaperSize: "thermal58" };
  const tables = [{ title: "Purchase invoice", columns: ["Product", "Amount"], rows: [{ cells: ["<Bread>", "₹1,200.00"] }] }];
  const html = buildReportHtml("Purchase report", "31 Dec 2026", settings, tables);
  assert.match(html, /Ledger &amp; Co/);
  assert.match(html, /&lt;Depot&gt;/);
  assert.match(html, /&lt;Bread&gt;/);
  assert.match(html, /₹1,200\.00/);
  assert.match(html, /31 Dec 2026/);
  assert.match(html, /table-header-group/);
  assert.match(html, /size: A4 landscape/);
  assert.doesNotMatch(html, /<Bread>/);
  assert.doesNotMatch(html, /Sales report/);
});

test("purchase, sales and combined reports retain only their selected scope and date", () => {
  const settings = { businessName: "Market", address: "", phone: "", defaultPaperSize: "a4" };
  const purchases = { title: "Purchase totals", columns: ["Metric", "Amount"], rows: [{ cells: ["Net purchases", "₹4,500.00"] }] };
  const sales = { title: "Sales totals", columns: ["Metric", "Amount"], rows: [{ cells: ["Finalized net sales", "₹7,200.00"] }] };
  const purchaseHtml = buildReportHtml("Purchase report", "30 Dec 2026", settings, [purchases]);
  const salesHtml = buildReportHtml("Sales report", "30 Dec 2026", settings, [sales]);
  const combinedHtml = buildReportHtml("Daily summary", "30 Dec 2026", settings, [purchases, sales]);

  assert.match(purchaseHtml, /₹4,500\.00/);
  assert.doesNotMatch(purchaseHtml, /Finalized net sales/);
  assert.match(salesHtml, /₹7,200\.00/);
  assert.doesNotMatch(salesHtml, /Net purchases/);
  assert.match(combinedHtml, /₹4,500\.00/);
  assert.match(combinedHtml, /₹7,200\.00/);
  for (const html of [purchaseHtml, salesHtml, combinedHtml]) {
    assert.match(html, /30 Dec 2026 · INR/);
    assert.match(html, /size: A4 landscape/);
  }
});
