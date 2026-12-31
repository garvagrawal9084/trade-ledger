# Printing and PDF Generation (`expo-print` & `expo-sharing`)

## What it is

- **`expo-print`** converts HTML/CSS strings into native print jobs (AirPrint on iOS, Android Print Framework on Android) and generates PDF files locally via `printToFileAsync`.
- **`expo-sharing`** opens the platform's share/save sheet (`UIActivityViewController` on iOS, `ACTION_SEND` intent on Android) so users can save a generated PDF to Files/Drive or send it over messaging/email apps.

## Why it is used

Building PDFs from HTML gives us one reusable, print-safe layout system for thermal slips (`58 mm`, `80 mm`) and sheets (`A5`, `A4`) without low-level PDF coordinate math. Both packages are included in Expo Go on SDK 58, so they do not require a custom development build.

## Key implementation details in this codebase

- `src/features/printing/paper-sizes.ts`: Defines the four presets (`thermal58`, `thermal80`, `a5`, `a4`), converts millimeters to 72 PPI PDF points (`mm * 72 / 25.4`), and estimates continuous roll heights for slip layouts based on line count so receipts do not split awkwardly across tiny pages.
- `src/features/printing/print-settings.ts`: Validates and persists business header fields (`businessName`, `address`, `phone`) and `defaultPaperSize` locally using the existing `cacheStorage` adapter, verifies writes with `trySavePrintSettings`, and formats the combined summary with `formatBusinessHeaderSummary`. Both `/settings/business` (accessible from Home) and the `PrintSettingsSheet` modal on `/purchases/print/[id]` share `src/features/printing/print-settings-fields.tsx`.
- `src/features/printing/purchase-invoice-html.ts`: Pure HTML generator that escapes every user/server string with `escapeHtml`, formats amounts exclusively from saved integer minor units via `formatMoney`, repeats table headers across page breaks (`thead { display: table-header-group; }`), and renders two tailored monochrome-friendly layouts (dashed thermal slip vs tabular sheet).
- `src/features/printing/print-actions.ts`:
  - On **iOS/Android**, calls `Print.printAsync` for printing and `Print.printToFileAsync` for PDFs, copies the PDF into `Paths.cache` with a clean filename (`TradeLedger-<ref>-<size>.pdf`), then opens `Sharing.shareAsync` with `mimeType: "application/pdf"` and `UTI: "com.adobe.pdf"`.
  - On **iOS**, native `margins` (in points) are passed because `WKWebView` ignores `@page` margins in `UIPrintPageRenderer`, while `@media print` removes `.paper` padding to avoid double margins.
  - On **Android** and **Web**, CSS `@page { size: ...; margin: ...; }` controls dimensions and margins.
  - On **Web**, `expo-print` simply runs `window.print()` on the entire host page, so `print-actions.ts` injects the invoice HTML into an isolated hidden `<iframe>` (`srcDoc`) and calls `iframe.contentWindow.print()`.
- `src/features/printing/invoice-paper-preview.tsx`: Shows a sandboxed `<iframe sandbox="">` preview on web and a faithful React Native paper preview on mobile without adding a WebView dependency.

## Practical example

```ts
import { getPaperSize, getPrintPageMetrics } from "@/features/printing/paper-sizes";
import { downloadInvoicePdf } from "@/features/printing/print-actions";
import { buildPurchaseInvoiceHtml, formatPrintFilename, getPurchasePrintHints } from "@/features/printing/purchase-invoice-html";

const preset = getPaperSize("thermal80");
const hints = getPurchasePrintHints(invoice, settings);
const metrics = getPrintPageMetrics(preset, hints);
const html = buildPurchaseInvoiceHtml(invoice, settings, preset, {
  formatMoney,
  formatBusinessDate,
  pageHeightMm: metrics.heightMm,
});
await downloadInvoicePdf(html, preset, hints, formatPrintFilename(invoice.invoiceNumber, preset.id));
```

## Safety and data integrity

- Reprinting is purely read-only: it never creates a new transaction, never modifies stored totals, and keeps the original invoice number.
- Always HTML-escape dynamic fields (business names, supplier names, product names, references) to prevent broken markup or script injection in WebViews/iframes.
- Do not invent tax/GST breakdowns or statutory invoice fields unless the business rules require them.
