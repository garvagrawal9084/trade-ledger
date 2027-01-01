import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateSlipHeightMm,
  getPaperSize,
  getPrintPageMetrics,
  isPaperSizeId,
  mmToPoints,
  paperSizes,
} from "../src/features/printing/paper-sizes.ts";
import {
  defaultPrintSettings,
  formatBusinessHeaderSummary,
  loadPrintSettings,
  normalizePrintSettings,
  savePrintSettings,
  trySavePrintSettings,
  validatePrintSettings,
} from "../src/features/printing/print-settings.ts";
import {
  buildPurchaseInvoiceHtml,
  escapeHtml,
  formatDamageDetail,
  formatLessDetail,
  formatPrintFilename,
  getPurchasePrintHints,
} from "../src/features/printing/purchase-invoice-html.ts";
import { formatBusinessDate } from "../src/features/purchases/business-date.ts";
import { formatMoney } from "../src/utils/money.ts";

function memoryStorage() {
  const map = new Map();
  return {
    read: key => map.get(key) ?? null,
    write: (key, value) => map.set(key, value),
    remove: key => map.delete(key),
  };
}

const sampleInvoice = {
  id: "676f12345678901234567890",
  invoiceNumber: "PUR-000042",
  supplierInvoiceNumber: "SUP-INV/9",
  businessDate: "2026-12-30",
  supplierName: "Alpha Dairy, Beta Foods",
  supplierCount: 2,
  status: "finalized",
  currency: "INR",
  grossTotalMinor: 500000,
  damageTotalMinor: 0,
  discountTotalMinor: 50000,
  tradeDiscount1TotalMinor: 0,
  tradeDiscount2TotalMinor: 0,
  roundOffTotalMinor: 0,
  netTotalMinor: 450000,
  payableMinor: 420000,
  paidMinor: 200000,
  outstandingMinor: 220000,
  creditEarnedMinor: 10000,
  creditAppliedMinor: 30000,
  suppliers: [
    {
      supplierId: "sup-1",
      supplierName: "Alpha Dairy <Fresh & Co>",
      supplierInvoiceNumber: "SUP-INV/9",
      tradeDiscount1Minor: 0,
      tradeDiscount2Minor: 0,
      roundOffMinor: 0,
      items: [
        {
          productId: "prod-1",
          productName: "Milk 500ml \"Gold\" & Cream",
          unit: "packet",
          quantity: "100",
          damagedQuantity: "2",
          unitPriceMinor: 5000,
          less: { type: "percentage", percentage: "10", amountMinor: null },
          damageTreatment: "reportedOnly",
          grossAmountMinor: 500000,
          damageDeductionMinor: 0,
          discountAmountMinor: 50000,
          totalAmountMinor: 450000,
          damageCreditMinor: 10000,
        },
      ],
      netTotalMinor: 450000,
      payableMinor: 420000,
      paidMinor: 200000,
      outstandingMinor: 220000,
      creditEarnedMinor: 10000,
      creditAppliedMinor: 30000,
      creditBalanceMinor: 15000,
    },
  ],
  payments: [
    {
      id: "pay-1",
      receiptNumber: "PAY-000007",
      businessDate: "2026-12-30",
      supplierId: "sup-1",
      supplierName: "Alpha Dairy <Fresh & Co>",
      amountMinor: 200000,
      allocatedMinor: 200000,
    },
  ],
};

test("paper size presets span thermal slips through A4 with accurate point sizes", () => {
  assert.deepEqual(
    paperSizes.map(size => size.id),
    ["thermal58", "thermal80", "a5", "a4"],
  );
  assert.equal(isPaperSizeId("thermal58"), true);
  assert.equal(isPaperSizeId("a4"), true);
  assert.equal(isPaperSizeId("tabloid"), false);
  assert.equal(mmToPoints(210), 595);
  assert.equal(mmToPoints(297), 842);
  assert.equal(mmToPoints(58), 164);
  assert.equal(mmToPoints(80), 227);

  const a4Metrics = getPrintPageMetrics(getPaperSize("a4"), {
    itemCount: 1,
    supplierCount: 1,
    paymentCount: 0,
    hasBusinessContact: false,
  });
  assert.equal(a4Metrics.widthPt, 595);
  assert.equal(a4Metrics.heightPt, 842);

  const shortSlip = estimateSlipHeightMm(getPaperSize("thermal58"), {
    itemCount: 1,
    supplierCount: 1,
    paymentCount: 0,
    hasBusinessContact: false,
  });
  const longSlip = estimateSlipHeightMm(getPaperSize("thermal58"), {
    itemCount: 20,
    supplierCount: 3,
    paymentCount: 2,
    hasBusinessContact: true,
  });
  assert.ok(longSlip > shortSlip);
  assert.ok(shortSlip >= 140);
  const clampedSlip = estimateSlipHeightMm(getPaperSize("thermal58"), {
    itemCount: 200,
    supplierCount: 20,
    paymentCount: 50,
    hasBusinessContact: true,
  });
  assert.equal(clampedSlip, 1800);
});

test("print settings validate, persist, normalize, and recover from corrupt storage", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadPrintSettings(storage), defaultPrintSettings);

  const invalid = validatePrintSettings({
    businessName: "   ",
    address: "123 Market Rd",
    phone: "9876543210",
    defaultPaperSize: "thermal80",
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.businessName);

  const valid = validatePrintSettings({
    businessName: "  Fresh   Mart  ",
    address: " Line 1 \r\n Line 2 ",
    phone: " +91 98765 43210 ",
    defaultPaperSize: "thermal80",
  });
  assert.equal(valid.valid, true);
  savePrintSettings(valid.value, storage);

  assert.deepEqual(loadPrintSettings(storage), {
    businessName: "Fresh Mart",
    address: "Line 1\nLine 2",
    phone: "+91 98765 43210",
    defaultPaperSize: "thermal80",
  });

  storage.write("print-settings-v1", "{bad-json");
  assert.deepEqual(loadPrintSettings(storage), defaultPrintSettings);
  assert.equal(storage.read("print-settings-v1"), null);

  assert.equal(
    normalizePrintSettings({ businessName: "", defaultPaperSize: "a5" }).businessName,
    "TradeLedger",
  );

  const okSave = trySavePrintSettings(
    {
      businessName: "  Sharma   Foods  ",
      address: "  14 Station Rd \r\n  Jaipur 302001  ",
      phone: "  +91 99887 76655 ",
      defaultPaperSize: "a5",
    },
    storage,
  );
  assert.equal(okSave.ok, true);
  assert.deepEqual(loadPrintSettings(storage), okSave.settings);
  assert.equal(
    formatBusinessHeaderSummary(okSave.settings),
    "Sharma Foods · 14 Station Rd, Jaipur 302001 · +91 99887 76655",
  );
  assert.equal(
    formatBusinessHeaderSummary({
      businessName: "Sharma Foods",
      address: "",
      phone: "",
      defaultPaperSize: "a4",
    }),
    "Sharma Foods",
  );

  const readOnlyStorage = {
    read: () => null,
    write: () => {},
    remove: () => {},
  };
  const failedSave = trySavePrintSettings(okSave.settings, readOnlyStorage);
  assert.equal(failedSave.ok, false);
  assert.ok(failedSave.error);
});

test("HTML escaping, LESS labels, damage treatment, and filenames are formatted safely", () => {
  assert.equal(
    escapeHtml(`<script>"x"&'y'</script>`),
    "&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;",
  );
  assert.equal(
    formatLessDetail({ type: "percentage", percentage: "10", amountMinor: null }, 50000, "INR", formatMoney),
    "10% (−₹500.00)",
  );
  assert.equal(
    formatLessDetail({ type: "perUnit", percentage: null, amountMinor: 250 }, 2500, "INR", formatMoney),
    "₹2.50/unit (−₹25.00)",
  );
  assert.equal(
    formatLessDetail({ type: "fixedLine", percentage: null, amountMinor: 10000 }, 10000, "INR", formatMoney),
    "₹100.00 flat (−₹100.00)",
  );
  assert.equal(
    formatLessDetail({ type: "none", percentage: null, amountMinor: null }, 0, "INR", formatMoney),
    "None",
  );
  assert.equal(
    formatLessDetail(null, 49000, "INR", formatMoney),
    "−₹490.00",
  );
  assert.equal(
    formatDamageDetail(
      { damagedQuantity: "2", damageCreditMinor: 10000, damageTreatment: "reportedOnly", unit: "box" },
      "INR",
      formatMoney,
    ),
    "2 box dmg · Credit +₹100.00",
  );
  assert.equal(
    formatDamageDetail(
      { damagedQuantity: "0", damageCreditMinor: 0, damageTreatment: "reportedOnly", unit: "box" },
      "INR",
      formatMoney,
    ),
    "—",
  );
  assert.equal(formatPrintFilename("SUP INV/9 <test>", "thermal58"), "TradeLedger-SUP-INV-9-test-thermal58.pdf");
});

test("generated HTML renders slip and sheet layouts with escaped content and exact totals", () => {
  const settings = {
    businessName: "Garv Traders <Wholesale>",
    address: "12 Main Bazaar\nJaipur",
    phone: "+91 98765 00000",
    defaultPaperSize: "a4",
  };
  const hints = getPurchasePrintHints(sampleInvoice, settings);

  for (const preset of paperSizes) {
    const metrics = getPrintPageMetrics(preset, hints);
    const html = buildPurchaseInvoiceHtml(sampleInvoice, settings, preset, {
      formatMoney,
      formatBusinessDate,
      pageHeightMm: metrics.heightMm,
    });

    assert.match(html, /^<!DOCTYPE html>/);
    assert.ok(html.includes(`size: ${preset.widthMm}mm ${metrics.heightMm}mm;`));
    assert.ok(html.includes("Garv Traders &lt;Wholesale&gt;"));
    assert.ok(html.includes("12 Main Bazaar<br />Jaipur"));
    assert.ok(html.includes("Alpha Dairy &lt;Fresh &amp; Co&gt;"));
    assert.ok(html.includes("Milk 500ml &quot;Gold&quot; &amp; Cream"));
    assert.ok(!html.includes("<Wholesale>"));
    assert.ok(html.includes("PUR-000042"));
    assert.ok(html.includes("SUP-INV/9"));
    assert.ok(html.includes("₹5,000.00"));
    assert.ok(html.includes("−₹500.00"));
    assert.ok(html.includes("₹4,500.00"));
    assert.ok(html.includes("₹4,200.00"));
    assert.ok(html.includes("PAY-000007"));
    assert.ok(html.includes("₹2,200.00"));
    assert.ok(!/GST|CGST|SGST|IGST/i.test(html));

    if (preset.layout === "sheet") {
      assert.ok(html.includes("<thead>"));
      assert.ok(html.includes("display: table-header-group;"));
    } else {
      assert.ok(html.includes("slip-item"));
    }
  }
});

test("legacy invoice payload without optional line LESS or damageTreatment still prints cleanly", () => {
  const legacyInvoice = {
    ...sampleInvoice,
    payments: [],
    paidMinor: 0,
    outstandingMinor: 420000,
    suppliers: [
      {
        ...sampleInvoice.suppliers[0],
        paidMinor: 0,
        outstandingMinor: 420000,
        items: [
          {
            ...sampleInvoice.suppliers[0].items[0],
            less: null,
            damageTreatment: null,
            grossAmountMinor: null,
            damageDeductionMinor: null,
            damageCreditMinor: 0,
          },
        ],
      },
    ],
  };

  const preset = getPaperSize("a4");
  const html = buildPurchaseInvoiceHtml(legacyInvoice, defaultPrintSettings, preset, {
    formatMoney,
    formatBusinessDate,
    pageHeightMm: preset.heightMm,
  });

  assert.ok(html.includes("TradeLedger"));
  assert.ok(html.includes("−₹500.00"));
  assert.ok(html.includes("Reported only"));
  assert.ok(!html.includes("Payment receipts (separate records)"));
});

test("crate purchase lines render package columns on A4 and piece breakdowns on A5 and slips", () => {
  const crateInvoice = {
    ...sampleInvoice,
    suppliers: [
      {
        ...sampleInvoice.suppliers[0],
        items: [
          {
            ...sampleInvoice.suppliers[0].items[0],
            productName: "Perfect Atta Bread - 450g",
            unit: "crate",
            piecesPerCrate: 12,
            crateCount: 2,
            loosePieces: 4,
            quantity: "28",
            damagedQuantity: "3",
            unitPriceMinor: 2000,
            less: { type: "none", percentage: null, amountMinor: null },
            grossAmountMinor: 56000,
            discountAmountMinor: 0,
            totalAmountMinor: 56000,
            damageCreditMinor: 0,
          },
        ],
      },
    ],
  };

  assert.equal(
    formatDamageDetail(crateInvoice.suppliers[0].items[0], "INR", formatMoney),
    "3 pcs dmg · Reported only",
  );

  const a4 = getPaperSize("a4");
  const a4Html = buildPurchaseInvoiceHtml(crateInvoice, defaultPrintSettings, a4, {
    formatMoney,
    formatBusinessDate,
    pageHeightMm: a4.heightMm,
  });
  assert.ok(a4Html.includes(">Pkgs<"));
  assert.ok(a4Html.includes(">Pcs/Pkg<"));
  assert.ok(a4Html.includes(">Qty (Pcs)<"));
  assert.ok(a4Html.includes(">Rate/Unit<"));
  assert.ok(a4Html.includes("2C + 4 pcs"));
  assert.ok(a4Html.includes("28 pcs"));
  assert.ok(a4Html.includes("3 pcs dmg"));

  const a5 = getPaperSize("a5");
  const a5Html = buildPurchaseInvoiceHtml(crateInvoice, defaultPrintSettings, a5, {
    formatMoney,
    formatBusinessDate,
    pageHeightMm: a5.heightMm,
  });
  assert.ok(!a5Html.includes(">Pkgs<"));
  assert.ok(a5Html.includes("28 pcs (2 crates × 12 + 4 pcs)"));
  assert.ok(a5Html.includes("3 pcs dmg"));

  const slip = getPaperSize("thermal58");
  const slipHtml = buildPurchaseInvoiceHtml(crateInvoice, defaultPrintSettings, slip, {
    formatMoney,
    formatBusinessDate,
    pageHeightMm: 180,
  });
  assert.ok(slipHtml.includes("28 pcs (2 crates × 12 + 4 pcs) × ₹20.00"));
  assert.ok(slipHtml.includes("3 pcs dmg"));
});

test("trade discounts and signed round-off print on sheet and slip layouts", () => {
  const discountedInvoice = {
    ...sampleInvoice,
    grossTotalMinor: 6258290,
    discountTotalMinor: 85296,
    tradeDiscount1TotalMinor: 191750,
    tradeDiscount2TotalMinor: 185438,
    roundOffTotalMinor: -6,
    netTotalMinor: 5795800,
    payableMinor: 5795800,
    paidMinor: 0,
    outstandingMinor: 5795800,
    creditEarnedMinor: 0,
    creditAppliedMinor: 0,
    payments: [],
    suppliers: [{
      ...sampleInvoice.suppliers[0],
      tradeDiscount1Minor: 191750,
      tradeDiscount2Minor: 185438,
      roundOffMinor: -6,
      netTotalMinor: 5795800,
      payableMinor: 5795800,
      paidMinor: 0,
      outstandingMinor: 5795800,
      creditEarnedMinor: 0,
      creditAppliedMinor: 0,
      creditBalanceMinor: 0,
    }],
  };

  for (const sizeId of ["a4", "thermal80"]) {
    const preset = getPaperSize(sizeId);
    const html = buildPurchaseInvoiceHtml(discountedInvoice, defaultPrintSettings, preset, {
      formatMoney,
      formatBusinessDate,
      pageHeightMm: preset.heightMm ?? 220,
    });
    assert.ok(html.includes("Trade Discount (1)"));
    assert.ok(html.includes("−₹1,917.50"));
    assert.ok(html.includes("Trade Discount (2)"));
    assert.ok(html.includes("−₹1,854.38"));
    assert.ok(html.includes("Sub total"));
    assert.ok(html.includes("₹57,958.06"));
    assert.ok(html.includes("Round off (R/O)"));
    assert.ok(html.includes("−₹0.06"));
    assert.ok(html.includes("₹57,958.00"));
  }
});
