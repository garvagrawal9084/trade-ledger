# Purchase invoices and supplier credit

Supplier pricing stores the reusable price and LESS terms for a supplier/product pair. The purchase screen selects a supplier, displays its active products, and copies their current terms into the invoice draft. Editing a line changes only that invoice's terms.

The shared purchase calculation uses integer minor-unit money and exact decimal arithmetic. LESS is calculated on the full delivered quantity and rounded to the nearest paise. A manually entered damage credit increases the supplier's available balance after the invoice is saved. Applying prior credit reduces the amount payable while retaining the original invoice total and its historical snapshots.

The backend validates each request, recalculates amounts independently and commits the invoice, credit movement, balance and document number together in a database transaction. To minimize transaction latency on multi-supplier invoices, the service checks idempotency first, batches supplier, product, pricing and balance queries and balance updates within the transaction (kept sequential per MongoDB session), and constructs the response from the newly written records. A request ID allows an invoice submission to be safely recognized if a previous response was lost. The client keeps the draft while a save cannot be confirmed.
