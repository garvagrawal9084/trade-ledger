# Reports and historical analytics

Reports compute business totals from stored invoice, payment and dispatch records. The same saved transaction can be viewed by date, product, supplier or driver without recalculating its historical price.

## Server-side aggregation

The report service fetches transactions for an inclusive range of business dates. It batches the lookup of supplier credits and recorded payment allocations, then uses the existing transaction serializers and exact arithmetic to build summaries and breakdowns. A daily trend includes a row for every date, even when no activity occurred.

For a driver with 10 finalized pieces dispatched, 2 good pieces returned, 1 damaged piece returned and a further 5 pieces pending, the total return rate is `3 / 10 × 100 = 30%`. Pending stock remains in separate fields. If finalized dispatch quantity is zero, the rate is unavailable. Product and driver quantity totals are grouped by compatible unit, and money is summed in integer paise.

A payment made on a later date reduces the current balance on its allocated invoice. The payment's cash total appears on its own receipt date. This is why an invoice's current outstanding amount and the period's daily payment trend are different metrics.

## Mobile implementation

- `report-api.ts` validates the server response and reuses existing invoice and dispatch decoders.
- `use-report.ts` cancels outdated requests and reloads when the business-date range or transaction revision changes.
- `report-tables.ts` prepares readable table data, with links to saved records and daily reports.
- `trend-chart.tsx` uses a common monetary scale across purchases, sales and payments, with exact amounts available in the table.
- `report-print.ts` produces an escaped A4 HTML document from the same report tables, using the existing print actions for PDF sharing and native printing.
