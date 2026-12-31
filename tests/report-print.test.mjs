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
  assert.match(html, /size: A4/);
  assert.doesNotMatch(html, /<Bread>/);
  assert.doesNotMatch(html, /Sales report/);
});
