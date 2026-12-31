# Payments and receipts

## What it is

A payment receipt records money paid to a supplier on a specific business date, linked to one or more finalized purchase invoices through **allocations**. It is stored in its own `payments` collection separately from `purchases`.

## Why it is separate from purchases

- Buying goods and paying for them often happen on different dates or in different amounts.
- Storing payments separately guarantees a payment is never counted as a second purchase.
- Daily summaries can report **purchases by purchase date** and **cash paid by payment date**.
- Every payment gets its own immutable sequential receipt number (`PAY-000001`, `PAY-000002`, ...) from `counters`.

## How allocations and balances work

Each receipt belongs to one supplier and contains `allocations: [{ purchaseId, amountMinor }]`:

- **Partial payments:** paying ₹4,000 against a ₹10,000 invoice leaves ₹6,000 outstanding.
- **Multi-invoice payments:** one ₹16,000 payment can split into ₹6,000 for Invoice #1 and ₹10,000 for Invoice #2.
- **Strict matching:** `sum(allocations)` must exactly equal `amountMinor` (no overpayments or unallocated/advance payments).
- **Multi-supplier invoices:** when a purchase invoice contains multiple suppliers, `purchaseCredits` stores each supplier's individual `payableMinor`, so Supplier A's payment only reduces Supplier A's share.
- **Derived balances:** `paidMinor` and `outstandingMinor` are computed from `status: "recorded"` payment allocations rather than mutating the original invoice totals.

Example:

| Event | Invoice #1 (Supplier A) | Recorded Paid | Remaining Due |
| --- | ---: | ---: | ---: |
| Purchase saved (Dec 28) | ₹100.00 | ₹0.00 | ₹100.00 |
| `PAY-000001` (Dec 30, ₹40.00) | ₹100.00 | ₹40.00 | ₹60.00 |
| `PAY-000002` (Dec 30, ₹60.00) | ₹100.00 | ₹100.00 | ₹0.00 |
| Cancel `PAY-000002` | ₹100.00 | ₹40.00 | ₹60.00 |

## Concurrency, idempotency, and audit trail

- **Idempotency:** the mobile form creates one `idempotencyKey` per draft and keeps it across uncertain network errors so retrying never creates a duplicate receipt. Reusing a key with different fields returns `409 Conflict`.
- **Safe concurrent writes:** `savePayment` runs in a MongoDB transaction and increments the shared `paymentReceipt` counter inside that transaction, serializing concurrent payments so two simultaneous requests cannot overpay the same invoice.
- **Immutable cancellation:** receipts are never hard-deleted. `POST /payments/:id/cancel` requires a reason, flips `status` to `cancelled` with optimistic concurrency, and writes the previous snapshot into `auditLogs`.

## Codebase layout

- Pure backend validation & math: `backend/src/utils/payment-validation.ts`
- Transaction-backed service & balances: `backend/src/services/payment-service.ts`
- Express routes: `backend/src/routes/payment-routes.ts`
- Frontend allocation check: `src/features/payments/allocation.ts`
- Mobile API client: `src/features/payments/payment-api.ts`
- Screens: `src/app/purchases/payments/` (`index.tsx`, `new.tsx`, `[id].tsx`) and `src/features/payments/payment-form-screen.tsx`
