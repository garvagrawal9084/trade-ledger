# MongoDB database schema

The database uses fourteen collections. An invoice, payment, dispatch or damage handover is an independent document with its own business date and reference. Product, area and driver records are stored separately and reused across transactions.

## Collections and relationships

```mermaid
erDiagram
    PRODUCTS ||--o{ PURCHASES : "product snapshots"
    SUPPLIERS ||--o{ PURCHASES : supplies
    SUPPLIERS ||--o{ PAYMENTS : receives
    PURCHASES }o--o{ PAYMENTS : "invoice allocations"
    AREAS ||--o{ AREA_PRODUCTS : prices
    PRODUCTS ||--o{ AREA_PRODUCTS : "area selling price"
    AREAS ||--o{ DRIVER_SALES : "area snapshot"
    PRODUCTS ||--o{ DRIVER_SALES : "product snapshots"
    DRIVERS ||--o{ DRIVER_SALES : delivers
    PURCHASES ||--o{ AUDIT_LOGS : corrections
    PAYMENTS ||--o{ AUDIT_LOGS : corrections
    DRIVER_SALES ||--o{ AUDIT_LOGS : corrections
```

The relationships use MongoDB ObjectId references. Purchase lines, payment allocations and driver sales lines are embedded within their owning document. The `counters` collection is reserved for independent document-number sequences if the numbering policy requires them.

## Shared storage conventions

| Type | Storage |
| --- | --- |
| ID | MongoDB ObjectId, unless a counter uses its sequence name as an ID |
| Money | Nonnegative, safe integer in currency minor units. For INR, 100 paise represents ₹1 |
| Quantity or percentage | BSON Decimal128, supporting exact fractional inputs |
| Business date | Valid date string in `YYYY-MM-DD` format |
| Timestamps | UTC BSON dates, maintained by Mongoose |
| Currency | Three-letter currency code, defaulting to INR |

Each transaction number and idempotency key is unique within its collection. Idempotency keys will allow retry-safe writes when transaction APIs are implemented. No date or supplier uniqueness rule prevents multiple invoices or dispatches on the same date.

## Master data

### `products`

| Field | Purpose |
| --- | --- |
| `name`, `unit`, `piecesPerCrate` | Product name, optional unit of measure, and positive integer pieces per crate (required when `unit` is `"crate"`, null otherwise) |
| `currency` | Currency used for default prices |
| `defaultPurchasePriceMinor`, `defaultSalePriceMinor` | Default unit prices |
| `defaultLess` | Optional reusable discount configuration |
| `active` | Product availability for future transactions |
| `createdAt`, `updatedAt` | Record timestamps |

The discount object supports the explicit types `none`, `percentage`, `perUnit` and `fixedLine`. A percentage uses the `percentage` Decimal128 field. Fixed discounts use `amountMinor`. The default may be unspecified until the user chooses a discount policy.

### `suppliers`, `areas` and `drivers`

All three contain a stable ObjectId, `name`, `active`, `createdAt` and `updatedAt`. Historical purchase or sale documents store the corresponding name at the time of the transaction.

### `supplierProducts`

Each unique supplier/product pair stores its own purchase unit price, explicit LESS configuration, active status and timestamps. A product can have separate terms with multiple suppliers. Active purchase selection requires both the assignment and its referenced supplier and product to be active.

### `areaProducts`

Each unique area/product pair stores its own selling unit price (`salePriceMinor`), active status and timestamps, overriding `products.defaultSalePriceMinor` for future dispatches in that area. Active area price selection requires both the assignment and its referenced area and product to be active. Products without an active area override fall back to `products.defaultSalePriceMinor`.

### `supplierCreditBalances` and `purchaseCredits`

The first collection holds each supplier's available credit balance in paise. The second stores an immutable record for each supplier included in a saved invoice, with a unique index on the invoice and supplier pair. Each record includes manually entered per-product damage credits, credit earned, prior credit applied, amount payable, resulting supplier credit balance and a request fingerprint for idempotency. The invoice and both credit collections are updated in a transaction. Existing purchase documents retain their financial meaning, with zero immediate damage deduction for damage credits carried forward.

## `purchases`

| Field | Purpose |
| --- | --- |
| `businessDate` | Date selected for the purchase |
| `invoiceNumber`, `idempotencyKey` | Unique internal references |
| `suppliers` | Supplier references, name snapshots, optional external invoice references, optional `tradeDiscount1Minor`, `tradeDiscount2Minor` and signed `roundOffMinor` for all deliveries included in one invoice |
| `supplierId`, `supplierName`, `supplierInvoiceNumber` | Single-supplier compatibility fields and invoice supplier name summary |
| `currency` | Currency for the recorded purchase |
| `items` | Embedded purchased product lines |
| `grossTotalMinor`, `damageTotalMinor`, `discountTotalMinor`, `tradeDiscount1TotalMinor`, `tradeDiscount2TotalMinor`, `roundOffTotalMinor`, `netTotalMinor` | Recorded invoice totals (`roundOffTotalMinor` is signed; `netTotalMinor = sum(line.totalAmountMinor) - tradeDiscount1TotalMinor - tradeDiscount2TotalMinor + roundOffTotalMinor`) |
| `status` | `draft`, `finalized` or `cancelled` |

Each item keeps its `supplierId` for grouped invoices, `productId`, `productName`, optional `unit`, nullable crate snapshots (`piecesPerCrate`, `crateCount`, `loosePieces`), `unitPriceMinor` (per piece when `piecesPerCrate` is set), `quantity` (total pieces for crate lines), `damagedQuantity` (always in pieces for crate lines), `less` and `damageTreatment`, as well as the recorded line amounts `grossAmountMinor`, `damageDeductionMinor`, `discountAmountMinor` and `totalAmountMinor`. When crate fields are present, `quantity` must equal `crateCount × piecesPerCrate + loosePieces`.

Damage cannot exceed the purchased quantity. Finalized purchases require confirmed discount and damage terms, at least one product line, and the corresponding invoice and line totals. Uncalculated draft amounts may be null.

## `payments`

Each independent payment contains its own `businessDate`, unique `receiptNumber`, unique `idempotencyKey`, optional supplier link and name snapshot, `currency`, `amountMinor`, `allocations`, optional `reference` and `notes`, and `status` (`recorded` or `cancelled`).

An allocation has a `purchaseId` and `amountMinor`. The model rejects duplicate invoice allocations within a payment and rejects allocations whose sum exceeds the payment amount. The payment service further enforces that every payment belongs to one supplier, supports partial and multi-invoice allocations, rejects overpayments and unallocated/advance amounts (`sum(allocations) === amountMinor`), and generates unique `PAY-000001`-style receipt numbers using `counters` (`paymentReceipt`). Cancelling a payment updates `status` to `cancelled` and writes an immutable `auditLogs` entry with the reason and previous snapshot; recorded payments are never deleted.

## `driverSales`

The dispatch document contains `businessDate`, unique `dispatchNumber`, unique `idempotencyKey`, `driverId`, `driverName`, nullable `areaId` and `areaName` snapshots (required for new dispatches; nullable for legacy records), `currency`, `items`, and the recorded totals `grossTotalMinor`, `returnTotalMinor`, nullable `damageReturnTotalMinor`, and `netSalesTotalMinor`.

Each item contains the product ID, name and unit snapshots, nullable crate snapshots (`piecesPerCrate`, `crateCount`, `loosePieces`), `saleUnitPriceMinor`, `dispatchedQuantity`, `returnedQuantity` (good unsold returns), nullable `damagedQuantity` (retailer damaged returns), `soldQuantity`, `grossAmountMinor`, `returnAmountMinor`, nullable `damageReturnAmountMinor` and `netSalesAmountMinor`.

Its status is `draft`, `dispatched`, `finalized` or `cancelled`. A missing return is represented by null. Confirming zero returns requires storing decimal zero explicitly. Good returns, damaged returns (treated as 0 for legacy null lines) and sold quantities cannot exceed dispatch quantities and together must account for the dispatched quantity once recorded. Finalization requires confirmed return, damaged return and net sales amounts.

## `damageHandovers`

Stores supplier handovers of retailer-damaged bread collected from finalized `driverSales`. Contains `businessDate`, unique immutable `handoverNumber` (`HND-000001`), unique immutable `idempotencyKey`, `supplierId`, `supplierName`, `currency`, `items` (each referencing `driverSaleId`, `dispatchNumber`, `dispatchBusinessDate`, `driverId`, `driverName`, `productId`, `productName`, `unit`, nullable `piecesPerCrate`, positive `quantity` and `creditMinor`), `totalCreditMinor`, `creditBalanceAfterMinor`, optional `reference` and `notes`, and `status` (`recorded` or `cancelled`). Recording atomically increments `supplierCreditBalances`; cancelling verifies the credit has not been spent, decrements `supplierCreditBalances`, writes an immutable `auditLogs` entry (`entityType: "damageHandover"`), and releases the damaged quantity back to pending handover.

## `counters` and `auditLogs`

- `counters` stores a sequence name as `_id` and a nonnegative integer `sequence`. Sequences in use: `purchaseInvoice` (`PUR-`), `paymentReceipt` (`PAY-`), `driverDispatch` (`DSP-`), and `damageHandover` (`HND-`).
- `auditLogs` stores the financial entity type (`purchase`, `payment`, `driverSale`, `damageHandover`) and ID, correction or cancellation action, reason, previous document version, previous record snapshot and creation time. It provides immutable history for edits and cancellations.

## Indexes

| Collection | Indexes besides `_id` |
| --- | --- |
| `products`, `suppliers`, `areas`, `drivers` | Active status and name |
| `areaProducts` | Unique area and product pair, product and active status |
| `purchases` | Unique invoice number, unique idempotency key, business date and status, status and descending date, supplier and date, product and date |
| `payments` | Unique receipt number, unique idempotency key, business date and status, allocated purchase ID |
| `driverSales` | Unique dispatch number, unique idempotency key, business date and status, driver and date, area and date, product and date |
| `damageHandovers` | Unique handover number, unique idempotency key, descending date, status and descending date, supplier and date, dispatch and product pair |
| `counters` | None required beyond the sequence key |
| `auditLogs` | Entity type, entity ID and descending timestamp |

The initialization command derives database JSON Schema validators from the Mongoose definitions and adds numeric and date-format constraints. Mongoose document validation covers contextual checks. Cross-document references, duplicate submissions, outstanding payment balances and finalized record changes require controlled service-layer operations and transactions.

## Implementation status

Confirmed and implemented in the codebase:

- **Currency and business timezone:** Defaults to `INR` (minor units in paise) and `Asia/Kolkata` business dates (`YYYY-MM-DD`).
- **Purchase LESS and damage credit policy:** Explicit discount modes (`none`, `percentage`, `perUnit`, `fixedLine`) apply to the full delivered quantity using exact `BigInt` decimal arithmetic and nearest-paise half-up rounding. Damage credits are entered manually per supplier, carried forward via `supplierCreditBalances` and `purchaseCredits`, and applied atomically up to available credit and invoice net total without reducing the current bill twice.
- **Crate packaging (purchases & driver dispatches):** Products with `unit: "crate"` require `piecesPerCrate`; purchase and dispatch lines compute total pieces (`crateCount × piecesPerCrate + loosePieces`) server-side with `BigInt`, validate damage/returns in pieces, and store immutable crate snapshots.
- **Purchase history filters, edits, and audited cancellation:** `GET /purchases` supports `status`, `businessDate` or `startDate`/`endDate`, `supplierId`, `productId`, and `invoiceNumber` filters. `PATCH /purchases/:id` and `POST /purchases/:id/cancel` run atomically inside MongoDB transactions with optimistic concurrency (`__v`), protect recorded payments and spent supplier credit, adjust `supplierCreditBalances` and `purchaseCredits`, and record immutable `auditLogs` entries.
- **Payment allocations:** Independent receipts belong to one supplier, support partial and multi-invoice allocations, enforce `sum(allocations[].amountMinor) === amountMinor` (rejecting overpayments and unallocated/advance amounts), and use audited cancellation (`auditLogs`) instead of deletion.
- **Numbering and idempotency:** Transaction writes require unique `idempotencyKey` values and generate sequential references via `counters`: `purchaseInvoice` (`PUR-000001`), `paymentReceipt` (`PAY-000001`), `driverDispatch` (`DSP-000001`), and `damageHandover` (`HND-000001`).
- **Driver dispatch, pricing, and returns (Phase 1 & Phase 2):** Area-specific selling prices (`areaProducts`, falling back to `products.defaultSalePriceMinor`) prefill new dispatches. Settlement records both good unsold returns (`returnedQuantity`) and retailer-damaged returns (`damagedQuantity`), keeping `returned + damaged + sold === dispatched`. `damageHandovers` tracks handovers of damaged returns back to suppliers for credit into `supplierCreditBalances` (preventing double handovers or conflicting dispatch edits/cancellations).
- **Daily reporting (`GET /reports/daily`):** Aggregates finalized purchases, immediate damage deductions vs. carried-forward credits, recorded payments by `Payment.businessDate`, finalized sales (separating good and damaged returns), and pending dispatches in exact `BigInt` arithmetic and per-unit quantities.

Remaining / pending confirmation or rollout:

- **Deployment & migration:** Run `cd backend && npm run db:init` and redeploy the backend before using `damageHandovers`, driver crate/Phase 2 fields, `auditLogs` `"damageHandover"` entries, or purchase filters/edits/cancellations on the live Atlas database.
- **Currency policy:** Multi-currency or product currency-change rules remain unimplemented (`INR` only).
- **Security & authorization:** Authentication, authorization, and production access controls must be implemented before exposing the API for real business use.
