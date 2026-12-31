# Delivery-driver dispatch, settlement & invoice editing

## What it is

A two-step sales workflow where stock loaded onto a delivery driver's vehicle is tracked separately from finalized sales:

1. **Dispatch (`status: "dispatched"`)**: Morning load of products, quantities, and agreed sale prices (`DSP-000001`). Return and sales totals stay `null` so unreturned stock is never mistaken for confirmed sales.
2. **Final invoice (`status: "finalized"`)**: Evening entry of unsold good stock returned (`returnedQuantity`, explicitly `0` if everything sold). The server computes `soldQuantity = dispatchedQuantity − returnedQuantity`, `returnAmountMinor`, and `netSalesAmountMinor = grossAmountMinor − returnAmountMinor`.
3. **Audited editing & cancellation**: Both open dispatches and finalized invoices can be edited (`PATCH /driver-sales/:id`) or cancelled (`POST /driver-sales/:id/cancel`) without hard-deleting history. Every edit or cancellation writes an immutable snapshot to `auditLogs`.

## Why it is structured this way

- **Exact decimal & integer money math**: Quantities use `Decimal128` + `BigInt` normalization/subtraction; amounts use safe integer paise with half-up rounding. Computing `netSalesAmountMinor = grossAmountMinor − returnAmountMinor` ensures `return + netSales === gross` even for fractional quantities.
- **Snapshot preservation**: Existing driver and product names/units are kept from the saved invoice when editing, so renaming or deactivating a catalog item never rewrites history. Only newly added products or a switched driver must be active.
- **Optimistic concurrency (`__v`)**: Settlement, edit, and cancel requests verify the client's `version` matches the database document version inside a MongoDB transaction, preventing stale overwrites or double finalization.
- **Retry-safe creation**: `POST /driver-sales` uses a client `idempotencyKey`. If a network retry arrives after the dispatch was later edited, `existingCreateResult` inspects the earliest `auditLogs` snapshot (`previousVersion === 0`) to confirm the original request safely.

## Codebase implementation

- Backend calculations & validators: [driver-sale-calculation.ts](file:///Users/garvagrawal/Documents/Coding/Billing/backend/src/utils/driver-sale-calculation.ts)
- Backend service & transactions: [driver-sale-service.ts](file:///Users/garvagrawal/Documents/Coding/Billing/backend/src/services/driver-sale-service.ts)
- Backend routes: [driver-sale-routes.ts](file:///Users/garvagrawal/Documents/Coding/Billing/backend/src/routes/driver-sale-routes.ts) (mounted at `/driver-sales` in [app.ts](file:///Users/garvagrawal/Documents/Coding/Billing/backend/src/app.ts))
- Mobile calculations & draft validation: [calculations.ts](file:///Users/garvagrawal/Documents/Coding/Billing/src/features/sales/calculations.ts), [draft.ts](file:///Users/garvagrawal/Documents/Coding/Billing/src/features/sales/draft.ts)
- Mobile API client & form: [driver-sale-api.ts](file:///Users/garvagrawal/Documents/Coding/Billing/src/features/sales/driver-sale-api.ts), [dispatch-form-screen.tsx](file:///Users/garvagrawal/Documents/Coding/Billing/src/features/sales/dispatch-form-screen.tsx)
- Mobile routes: `src/app/sales/dispatches/index.tsx`, `new.tsx`, `[id].tsx`, `edit/[id].tsx`
- Tests: [driver-sale-calculation.test.ts](file:///Users/garvagrawal/Documents/Coding/Billing/backend/tests/driver-sale-calculation.test.ts), [driver-sales.test.ts](file:///Users/garvagrawal/Documents/Coding/Billing/backend/tests/integration/driver-sales.test.ts), [driver-sales-draft.test.mjs](file:///Users/garvagrawal/Documents/Coding/Billing/tests/driver-sales-draft.test.mjs)
