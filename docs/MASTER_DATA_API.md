# Product, supplier and driver management API

These REST endpoints manage reusable catalog and directory records. All requests with a body use `Content-Type: application/json`. The development API listens at `http://127.0.0.1:3000` by default.

## Routes

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/products`, `/suppliers`, `/drivers` | Search and list records |
| GET | `/products/:id`, `/suppliers/:id`, `/drivers/:id` | Retrieve a single record by its MongoDB ObjectId |
| POST | `/products`, `/suppliers`, `/drivers` | Create a master record |
| PATCH | `/products/:id`, `/suppliers/:id`, `/drivers/:id` | Edit provided fields or change active status |

Deactivation uses `PATCH` with `{"active": false}`. Set `active` to true to reactivate a record. Master records retain their original IDs and transaction references. The API updates defaults for future records. Historical purchase and dispatch snapshots remain as originally recorded.

Names are searchable display values and are not unique identifiers. Use the returned `id` for selecting and updating records.

## Request fields

### Products

| Field | Type | Create | Description |
| --- | --- | --- | --- |
| `name` | string | Required | Nonempty product name |
| `unit` | string or null | Optional | Unit of measure (e.g. `piece`, `crate`), or null to clear it. Case-insensitive `"crate"` is normalized to `"crate"` |
| `piecesPerCrate` | integer or null | Required when `unit` is `"crate"` | Positive integer pieces inside one crate; must be null for non-crate units |
| `defaultPurchasePriceMinor` | integer | Required | Nonnegative unit purchase price in paise |
| `defaultSalePriceMinor` | integer | Required | Nonnegative unit sale price in paise |
| `defaultLess` | object or null | Optional | Explicit default discount configuration |
| `active` | boolean | Optional | Defaults to true |

The schema's default currency is INR. The API returns the currency, while currency-change policy remains a future business decision.

Each non-null `defaultLess` includes an explicit `type`. Supported forms are:

| Discount mode | Example object |
| --- | --- |
| None | `{"type":"none"}` |
| Percentage | `{"type":"percentage","percentage":"10.5"}` |
| Fixed per unit | `{"type":"perUnit","amountMinor":100}` |
| Fixed per line | `{"type":"fixedLine","amountMinor":500}` |

The percentage is an exact decimal string between `0` and `100`. A fixed discount uses a nonnegative safe integer in minor units. Null clears the configured default. Discount application, damage handling and rounding have to be confirmed before purchase calculations are implemented.

Example product creation:

```json
{
  "name": "Example product",
  "unit": "piece",
  "defaultPurchasePriceMinor": 5000,
  "defaultSalePriceMinor": 6000,
  "defaultLess": { "type": "percentage", "percentage": "10.5" }
}
```

### Suppliers and drivers

Each accepts a required nonempty `name` on creation and an optional boolean `active` (default true).

```json
{"name": "Example supplier"}
```

All PATCH bodies contain one or more of the resource's editable fields. Fields omitted from a PATCH remain unchanged. Unknown fields, invalid types and empty updates are rejected.

## List queries and pagination

Example: `GET /products?search=example&status=active&page=1&limit=20`.

| Parameter | Default | Behavior |
| --- | --- | --- |
| `search` | empty | Case-insensitive literal substring search of the name, up to 200 characters |
| `status` | `all` | `active`, `inactive` or `all` |
| `page` | `1` | Positive page number |
| `limit` | `20` | Number of records per page, from 1 to 100 |

Results are ordered by name and stable ID. List responses include the pagination object with `page`, `limit`, `total` and `totalPages`. Single-record responses contain `data`.

## Responses

- `201 Created` for a successful POST.
- `200 OK` for a list, retrieval or update.
- `400 Bad Request` for invalid fields, identifiers or pagination parameters.
- `404 Not Found` for a valid identifier that does not exist.
- `409 Conflict` when another edit changes the record concurrently.
- `413 Payload Too Large` or `415 Unsupported Media Type` for invalid request bodies at the transport level.
- `503 Service Unavailable` for database connectivity failures.

Every record response includes `id`, editable resource fields, `active`, `createdAt` and `updatedAt`. Product responses also include `currency` and a nullable `defaultLess` object with the exact percentage string or integer amount.

Errors use a consistent format. The request ID allows a failure to be correlated with sanitized backend logs.

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "name must be a nonempty string.",
    "requestId": "example-request-id"
  }
}
```

## Development scope

These endpoints are available through the local backend. Authentication, remote backend deployment and client connectivity will be implemented after the corresponding requirements are confirmed. The API must be secured before it is exposed publicly or used for real business records.

`GET /health` performs a MongoDB ping and returns the API's database connection status.

## Supplier pricing and purchase invoices

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/supplier-products?supplierId=...&status=active` | Paginated product pricing for a supplier |
| POST | `/supplier-products` | Assign a catalog product with supplier-specific `purchasePriceMinor`, explicit `less`, `productId`, `supplierId` and optional `active` |
| PATCH | `/supplier-products/:id` | Edit the purchase price, LESS or active status |
| GET | `/purchases/credit-balance/:supplierId` | Available supplier credit in paise |
| POST | `/purchases` | Save one finalized purchase invoice and update each included supplier's credit balance |
| GET | `/purchases` | Paginated saved purchase history |
| GET | `/purchases/:id` | Saved invoice details and credit snapshots |

Purchase creation accepts `businessDate`, a unique `idempotencyKey`, and a nonempty `suppliers` array. Each supplier entry contains `supplierId`, optional `supplierInvoiceNumber`, `creditAppliedMinor`, and `items`. Each item contains `productId`, `quantity` and `damagedQuantity` as exact decimal strings, `unitPriceMinor`, an explicit `less` object, and the manually entered `damageCreditMinor`. For products configured with `unit: "crate"` and `piecesPerCrate`, items may provide integer `crateCount` (>= 0) and optional integer `loosePieces` (>= 0, defaulting to `0`) with at least one crate or loose piece; the server authoritatively loads `product.piecesPerCrate`, computes total `quantity = crateCount × piecesPerCrate + loosePieces`, rejects mismatched submitted `quantity` values, enforces `damagedQuantity <= totalPieces` (always in pieces), and snapshots `piecesPerCrate`, `crateCount` and `loosePieces` on the saved line. A supplier can appear once per invoice and a product can appear once per supplier. The same product may be supplied by several suppliers at different prices. The API calculates each supplier's gross, LESS, net and payable amounts and combines them into the invoice totals. Newly earned damage credit is available for future purchases from the same supplier. Applied credit cannot exceed that supplier's prior balance or net purchase amount. Existing single-supplier requests with these fields at the top level remain supported.

The purchase, invoice sequence, and all included suppliers' credit balances and movements are committed in a single transaction. Repeating an equivalent request with the same idempotency key returns the original saved invoice. Reusing the key for different content returns a conflict. A successful response includes the invoice reference, combined purchase totals, earned and applied credit, amount payable, and per-supplier payable amounts and remaining credit balances. History lists the combined invoice once, and the detail endpoint groups its lines and credit movements by supplier. Purchase list and detail responses also include `paidMinor` and `outstandingMinor` derived from recorded supplier payments; the detail endpoint includes a `payments` list of linked recorded receipts.

## Payments and receipts

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/payments` | Paginated payment receipts (filter by `supplierId`, `purchaseId`, `status`, `businessDate`) |
| GET | `/payments/outstanding?supplierId=...` | Unpaid finalized purchase shares for a supplier (oldest first) and `totalOutstandingMinor` |
| GET | `/payments/:id` | Full receipt details, enriched invoice allocations, and cancellation audit info |
| POST | `/payments` | Atomically record a payment receipt allocated across one or more unpaid invoices |
| POST | `/payments/:id/cancel` | Cancel a recorded receipt with a required `reason` and record an `auditLogs` snapshot |

Payment creation requires `businessDate`, `supplierId`, a unique `idempotencyKey`, positive integer `amountMinor`, and a nonempty `allocations` array of `{ purchaseId, amountMinor }` entries, with optional `reference` and `notes` strings. Partial payments and splitting one payment across multiple invoices for the same supplier are supported. The exact sum of `allocations[].amountMinor` must equal `amountMinor` (overpayments and unallocated/advance amounts are rejected). On multi-supplier invoices, each supplier's payable share is resolved from `purchaseCredits` (`payableMinor`). Inactive suppliers remain payable so historical balances can be settled. Repeating an identical request with the same `idempotencyKey` returns the existing receipt; reusing the key for different content returns `409 Conflict`. Cancelled receipts are excluded from paid totals and cannot be cancelled twice.
