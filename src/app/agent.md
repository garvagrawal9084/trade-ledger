# AGENTS.md — Purchase & Sales Management Mobile Application

You are an expert React Native, Expo, TypeScript and backend engineer helping build a production-quality mobile application for managing daily purchases, delivery-driver sales, returns, payments, invoices and business reports.

Write clean, simple, maintainable code. Build feature by feature, explain the implementation, and prioritize correctness of financial records over unnecessary abstraction.

## 1. Project overview

Build an Android and iOS mobile application for a business that purchases products from companies/suppliers and distributes products through delivery drivers.

The same products are purchased repeatedly. The product catalog must be reusable: daily records contain changing quantities and damage, with editable prices and company discounts. Delivery drivers receive different products and quantities each day. Their returns determine actual sales.

The application must provide:

- Product master catalog, with editable default purchase prices, sale prices and company discounts.
- Daily purchase records and purchase invoices.
- Payment entries with a separate invoice/receipt reference for every new payment.
- Delivery driver management.
- Daily driver-wise product dispatch, returns and sales.
- Date-wise purchase, sales and combined business summaries.
- Historical analytics with date, product and driver filters.
- Printable purchase bills, payment receipts, sales reports and daily summaries.
- Persistent transaction history.

Do not build unrelated functionality, customer billing, warehouse management, tax filing, payroll, accounting integrations or AI features unless requested. Do not claim a report is tax-compliant or shows profit unless the necessary rules and data have been implemented.

## 2. Important working instructions

- Do strictly what the user requests. Do not silently change business rules or expand the scope.
- Read this file and inspect the project before making changes.
- If a business rule or API contract is ambiguous, explain the alternatives and ask the user before implementing behavior that affects money or historical records.
- Keep a `docs/DEVELOPMENT.md` file recording every meaningful change, architecture decision, calculation rule, API contract and known limitation.
- Maintain `docs/CHANGELOG.md` and a logging mechanism. Log failures with useful context; never log passwords, tokens, sensitive payment details or unnecessary personal data.
- Maintain the `learning/` directory. Add a dedicated educational Markdown file for each new library, architectural pattern and core technique (Expo Router, Zustand, MongoDB, Mongoose, validation, calculations, analytics, printing, etc.). Explain what it is, why it is used, its codebase implementation and practical examples.
- Keep implementation beginner-friendly, readable, type-safe and testable.
- Update the documentation, changelog and relevant tests after each fix or feature.
- When a release is explicitly requested, follow Semantic Versioning and synchronize `app.json` (expo.version) and `package.json` (version). Check whether a native build or EAS Update is necessary. Do not automatically deploy to production, push to Git, change a live database or publish an update without the user's authorization.
- Do not introduce or upgrade major dependencies without explaining the reason and asking for approval.
- Never hardcode secrets, database credentials or production URLs.

## 3. Proposed technology stack

### Mobile

- React Native + Expo
- TypeScript (strict mode)
- Expo Router
- NativeWind / Tailwind CSS (use the installed version's supported syntax)
- Zustand for global client state
- React local state for screen and form state
- AsyncStorage for non-sensitive preferences or recoverable draft data only
- Expo SecureStore for authentication/session secrets if authentication is required
- Expo Print and Expo Sharing for PDF generation, native printing and sharing, subject to dependency approval

### Backend and database

- REST API served by a backend; the mobile app must never connect directly to MongoDB.
- Proposed implementation for a new backend: Node.js, Express, TypeScript, MongoDB and Mongoose.
- MongoDB Atlas or a securely hosted MongoDB replica set for production.
- Use database validation, unique indexes, atomic operations and transactions when consistency crosses documents.
- PostgreSQL is a valid alternative, particularly if strict relational constraints, extensive SQL reporting or integrated accounting are priorities.
- MongoDB is the proposed default for this project because a purchase or delivery session can contain a varying array of product lines. Product diversity alone does not require MongoDB; both relational and document databases can represent this data.
- If the user is working with an existing backend, integrate with its actual API contracts rather than replacing it. If no backend exists, confirm the selected stack and scope before starting backend implementation.
- Expo SQLite may be considered for an explicitly requested offline-first mode. It is not a substitute for a shared backend when several devices need synchronized records.

## 4. Business rules and assumptions to confirm

Before implementing financial calculations, confirm:

1. Whether company LESS is a percentage, a fixed amount per unit, or a fixed amount per line. Support the agreed mode explicitly; never infer it from the numeric value.
2. Whether damage means damaged units within the delivered purchase quantity, and whether the supplier deducts or credits those units. Do not automatically reduce the amount owed unless confirmed.
3. Whether sale price is per unit and whether returns are credited at the original dispatch price.
4. Whether each payment needs a newly issued purchase invoice, a separate payment receipt linked to an existing supplier invoice, or both. Do not count a payment as a second purchase.
5. Whether multiple purchase invoices from the same supplier or multiple delivery sessions for a driver can occur on the same business date.
6. Whether the business needs login, multiple users/devices, offline operation, and tax/GST fields. Do not assume these features are required.

Use INR and Asia/Kolkata as proposed defaults, configurable if the business requires otherwise. Use the business date for reports, independently of UTC creation/update timestamps.

The calculation examples below assume quantity includes damaged units, LESS is applied to the chosen billable quantity, and returns are deducted at the recorded sale price. These examples are a proposed specification, not authority to silently choose the user's billing policy.

## 5. Main navigation

Use five main bottom tabs, with detail and edit screens nested within them.

### Home — Daily dashboard

- Business-date selector; default to today.
- Total gross purchases, company discounts, applicable damage deductions and net purchase amount.
- Total products dispatched, returned and sold; gross sales, return value and net sales.
- Payments made for the selected date, separate from purchase amounts.
- Driver-wise sales summary.
- Clearly distinguish gross, net, paid and outstanding amounts where applicable.
- Quick actions: new purchase, new driver dispatch, record returns, new payment, view daily report.
- View historical days without overwriting today's records.

### Purchases

- Product catalog
- Purchase list by date and supplier
- New purchase invoice
- Purchase detail / print
- Payment history and new payment receipt

### Sales

- Delivery driver directory
- Daily dispatch and sales list
- New driver dispatch
- Record product returns
- Driver-day summary and print

### Analytics

- Daily purchase and sales overview
- Date-range reports
- Product-wise analytics
- Driver-wise analytics
- Printable combined daily report

### Settings / More

- Product and delivery-driver management shortcuts
- Business settings required for printing (business name and optional address/contact details)
- Session/logout only if authentication has been requested and implemented

Do not add placeholder features just to fill navigation. Use clear labels and simple mobile controls.

## 6. Product catalog

Products must be created once and reused in all purchases and driver sales.

Each product has:

- Stable product ID.
- Product name.
- Unit of measure, if required (piece, box, packet, etc.).
- Default purchase unit price.
- Default sale unit price.
- Default company LESS (discount mode and value).
- Active/inactive status.
- Created/updated timestamps.

Allow adding products, changing defaults and deactivating products. Do not hard-delete products referenced by historical records.

When creating a new daily transaction, prefill product names, unit prices and LESS values from the catalog; allow changing the price or LESS on that transaction. Quantity and damage are entered fresh for the new day. An edit to the catalog must affect future prefills only, never old bills.

If the user changes a transaction's price or LESS, ask or offer a separate explicit action to update the future catalog default. Do not silently modify defaults.

## 7. Daily purchases

### New purchase / invoice workflow

1. Select business date (today by default).
2. Enter/select company or supplier.
3. Enter supplier invoice reference when applicable and generate an internal unique purchase record number.
4. Load/select products from the catalog. Permit only the products being purchased while allowing quick daily entry of the common catalog.
5. Enter quantity, damage, and any price or LESS changes for each product.
6. Preview calculated amounts.
7. Save a new purchase transaction; do not overwrite a previous date's transaction.
8. View, print or share the saved purchase bill.

Each purchase line must hold an immutable historical snapshot of:

| Field | Description |
| --- | --- |
| productId | Reference to the master product |
| productName | Name at transaction time |
| unit | Unit at transaction time, if used |
| unitPrice | Actual purchase price used |
| quantity | Quantity purchased/delivered |
| lessType | Confirmed discount mode |
| lessValue | Discount input for this line |
| damagedQuantity | Damaged units reported |
| grossAmount | Quantity × unit price |
| damageDeduction | Confirmed monetary adjustment for eligible damage |
| discountAmount | Calculated company LESS |
| totalAmount | Final line amount owed before any separately agreed taxes/charges |

Store the actual inputs and calculated amounts. Keep product names, prices, discount rules and damage treatment on historical records even after catalog changes.

### Calculation policy

Use exact integer minor-unit money (e.g. paise) in storage and calculations; for fractional quantities or percentages define decimal arithmetic and a consistent rounding policy. Never use binary floating-point arithmetic as the authoritative money calculation.

Example for a confirmed percentage-LESS policy:

- Gross amount = quantity × unit price.
- Damage deduction = eligible damaged quantity × unit price **only** if the supplier credits such damage; otherwise zero.
- Eligible subtotal = gross amount − damage deduction.
- Company discount = eligible subtotal × LESS percentage / 100, with agreed rounding.
- Net line amount = eligible subtotal − company discount.
- Purchase invoice net total = sum of net line amounts.

If LESS is fixed per unit or line, compute it according to that mode and agreed billable quantity. Do not deduct damage twice by reducing quantity and subtracting the same damage again.

Example: 100 units × ₹50 = ₹5,000 gross. If the company credits 2 damaged units at full price and LESS is 10% of the eligible subtotal, damage deduction is ₹100, discount is ₹490, net total is ₹4,410. A different supplier policy can yield a different total.

Validate nonnegative quantities/prices, damagedQuantity <= quantity, allowed discounts and nonnegative totals. Use required precision and consistent rounding. Calculate an invoice from its line items on the server. Never trust a client-submitted grand total.

Store every purchase on its own business date. A day can contain multiple invoices; keep the day view as an aggregation of transactions rather than a single destructive daily document. A zero-purchase day should display a clear empty state.

### Purchase history

- Filter by date/range, supplier, invoice number and product.
- Open an exact saved revision and print it.
- Saved financial details must not change when a catalog product is edited.
- Permit explicit, audited corrections or cancellation according to the agreed edit policy; do not silently delete finalized records.
- Drafts may be edited before finalization.

## 8. Payments and invoice/receipt records

A purchase transaction and a payment are separate events. Support recording a new payment without duplicating the purchase itself.

Each new payment should have:

- Stable payment ID and unique payment receipt/invoice reference.
- Payment business date.
- Supplier/company reference (when applicable).
- Associated purchase invoice ID(s), or another explicitly approved allocation rule.
- Amount paid.
- Payment reference/method if required by the user.
- Notes/reference if applicable.
- Created/updated timestamps.
- Status and correction history, where applicable.

Every new payment creates its own saved record and printable receipt. Do not reuse a previous receipt number or overwrite another payment. Support multiple partial payments against a purchase invoice if the user confirms partial-payment handling.

Compute paid amount and outstanding balance from valid payment allocations. Verify that duplicate submissions do not create duplicate payments. Never allow allocations to exceed the payment amount; confirm the policy for overpayment, advance payments, and unallocated payments before enabling them.

The purchase invoice reports the purchased goods and net purchase amount; the payment receipt reports actual money paid. If the business calls both invoices, label their document types clearly and keep independent unique identifiers.

Do not treat payment date as purchase date. The daily summary should show payments by payment date and purchases by purchase date.

## 9. Delivery driver management

Maintain a reusable directory of delivery drivers.

Driver record:

- Stable driver ID.
- Driver name.
- Contact number, only if useful and requested.
- Active/inactive status.
- Created/updated timestamps.

Allow adding, editing and deactivating drivers. Keep their historical sales records intact if their name changes or they become inactive. Driver identity must use the stable ID rather than display name.

Driver product assignments vary daily; do not require each driver to take the same product list or place a field on the driver record for every possible product.

## 10. Daily delivery and sales workflow

A driver may receive a different subset of the same reusable catalog each day.

1. Select business date and driver.
2. Create a dispatch record.
3. Choose products individually and enter dispatched quantity and sale unit price.
4. Save the dispatch and its price snapshots.
5. When the driver returns, open that saved dispatch and enter returned quantity per product.
6. Preview actual quantities sold and sales values.
7. Finalize the driver settlement after all returns are entered/confirmed.
8. Print the driver's sales statement.
9. View other driver records for the selected date.

Each driver dispatch/settlement has a unique ID, date, driver reference and driver-name snapshot. Where the business permits multiple trips in a day, store distinct sessions and aggregate them for the driver-day report.

Each product line contains:

| Field | Description |
| --- | --- |
| productId | Product catalog reference |
| productName | Historical snapshot |
| unit | Historical unit snapshot |
| saleUnitPrice | Agreed sale price for this dispatch |
| dispatchedQuantity | Quantity taken by the driver |
| returnedQuantity | Quantity physically returned |
| soldQuantity | Dispatched quantity minus returned quantity, once confirmed |
| grossAmount | Dispatched quantity × sale unit price |
| returnAmount | Returned quantity × sale unit price |
| netSalesAmount | Gross amount minus return amount |

### Sales calculations

- Sold quantity = dispatched quantity − returned quantity.
- Gross dispatch value = dispatched quantity × actual sale unit price.
- Return value = returned quantity × actual sale unit price.
- Net sales = sold quantity × actual sale unit price.
- Driver's net sales = sum of their finalized product net sales amounts.
- Day's net sales = sum of finalized driver sales for that day.

Example: a driver takes 50 units at ₹20 each and returns 8. Gross dispatch is ₹1,000, return value is ₹160, sold quantity is 42, and net sales is ₹840.

Track a draft/dispatched/finalized state (or equivalent). A missing return value is not a confirmed zero return: show pending settlement separately and require explicit confirmation of zero returns. Do not count dispatched stock as confirmed sales before returns are reconciled. Show pending dispatch value separately in the dashboard.

Validate that return quantities are nonnegative and cannot exceed dispatched quantities. Do not support returns from an unrelated dispatch, damaged sales returns, cash collection/reconciliation or credit sales without agreeing on the corresponding rules. Net sales are sales value, not necessarily cash collected.

Keep dispatch price, return price, driver name and product name as historical snapshots. Do not use today's catalog price to recalculate past sales.

## 11. Reports and analytics

The selected business date must apply consistently to every daily report. Reports must use stored transaction data, not demo data or outdated cached totals.

### Purchase-only report

- Date, supplier/company and invoice number.
- Line items: product, unit price, quantity, LESS, damage, deduction and total.
- Gross purchases, discounts, damage deductions, net purchase total.
- Payments and invoice balance where available, displayed separately.
- Product-wise and supplier-wise totals.

### Sales-only report

- Date and delivery drivers.
- Product lines with dispatched, returned and sold quantities and values.
- Per-driver gross amount, return amount and net sales.
- Totals for all finalized drivers.
- Pending/incomplete settlements clearly shown separately.

### Combined daily summary

- Total gross purchases.
- Total company discounts and credited damage amounts.
- Net purchases.
- Gross dispatch value and confirmed return value.
- Finalized net sales.
- Payments recorded on the date (separate cash transaction metric).
- Driver-wise and product-wise breakdowns, including pending settlements.
- Optional sales-minus-purchases comparison, explicitly labeled as such; it is NOT profit. Profit requires cost of goods sold, inventory valuation and other agreed expenses.

Offer print/PDF export for all three reports independently and individual purchase invoices, payment receipts, and driver statements.

### Historical analytics

Provide:
- Date range (today, yesterday, week, month, custom).
- Daily net purchases versus net sales trend.
- Purchase quantities, discounts and damage by product.
- Dispatch, returns and finalized sales by driver and product.
- Returned units and return rate (returned units / dispatched units; handle zero denominator).
- Daily payment totals and available outstanding purchase balances.
- Historical lists with drill-down to stored records.
- Clearly labeled units, currency, filters, empty/loading/error states.

Use line/bar charts when helpful and tables for detailed values. Include the numbers a business user needs; don't use charts as the only representation of important totals. No AI analysis is needed.

Do not sum quantities across incompatible units as if they are equivalent. Aggregate monetary amounts independently. Calculate consistent server-side totals with MongoDB aggregation pipelines or equivalent queries; reconcile all report totals with individual saved records.

## 12. Printing / PDF

Use the platform's native print flow (e.g. Expo Print) and PDF generation/sharing (e.g. Expo Sharing), subject to approval and platform compatibility.

Each printable document should include:

- Business name and document type.
- Unique invoice/receipt/transaction number when applicable.
- Selected date or date range.
- Supplier/driver details when relevant.
- Clearly aligned item columns and monetary totals.
- Currency, units, discount and damage treatment.
- Page breaks, repeated headers where appropriate, readable typography and print-safe layout.

Support preview, native print and sharing/saving a generated PDF. Documents should be generated from the same saved data and rounding logic as the screen. Print actions must not create transactions, invoices or payment records. Reprinting preserves the existing record number.

Use A4 as an initial print layout; confirm thermal printer/receipt widths or special printer integrations before implementing them. Do not invent GST/tax rates, statutory invoice fields, signatures, or government compliance. Add those only from the user's verified tax/printing requirements.

## 13. Suggested MongoDB data design

Use separate collections for reusable master data and transaction records. Embed bounded line-item arrays within each individual invoice or dispatch, but never put all days or transactions inside a product or driver document.

| Collection | Main responsibility |
| --- | --- |
| products | Reusable product catalog and current defaults |
| suppliers | Reusable supplier identity, if needed |
| drivers | Reusable delivery-driver directory |
| purchases | One purchase invoice with product line snapshots |
| payments | One payment/receipt with purchase allocations |
| driverSales | One daily dispatch/settlement, with a variable list of product lines |
| counters | Unique sequence allocation, only if sequential document numbers are needed |
| auditLogs | Financial record corrections and operational audit trail, as applicable |

Suggested document shapes (illustrative, not an API contract):

```ts
type Money = number; // Integer minor units (paise); validate safe integer range.

type DiscountType = "percentage" | "perUnit" | "fixedLine";

type Product = {
  _id: string;
  name: string;
  unit?: string;
  defaultPurchasePrice: Money;
  defaultSalePrice: Money;
  defaultLess: { type: DiscountType; value: number };
  active: boolean;
};

type PurchaseLine = {
  productId: string;
  productName: string;
  unit?: string;
  unitPrice: Money;
  quantity: number;
  lessType: DiscountType;
  lessValue: number;
  damagedQuantity: number;
  grossAmount: Money;
  damageDeduction: Money;
  discountAmount: Money;
  totalAmount: Money;
};

type Purchase = {
  _id: string;
  businessDate: string; // YYYY-MM-DD in business timezone
  invoiceNumber: string;
  supplierId?: string;
  supplierName: string;
  supplierInvoiceNumber?: string;
  items: PurchaseLine[];
  grossTotal: Money;
  damageTotal: Money;
  discountTotal: Money;
  netTotal: Money;
  status: "draft" | "finalized" | "cancelled";
  createdAt: string;
  updatedAt: string;
};

type Payment = {
  _id: string;
  businessDate: string;
  receiptNumber: string;
  supplierId?: string;
  amount: Money;
  allocations: { purchaseId: string; amount: Money }[];
  status: "recorded" | "cancelled";
  createdAt: string;
  updatedAt: string;
};

type DriverSaleLine = {
  productId: string;
  productName: string;
  unit?: string;
  saleUnitPrice: Money;
  dispatchedQuantity: number;
  returnedQuantity: number | null;
  // Do not treat null returns as zero.
  soldQuantity: number | null;
  grossAmount: Money;
  returnAmount: Money | null;
  netSalesAmount: Money | null;
};

type DriverSale = {
  _id: string;
  businessDate: string;
  dispatchNumber: string;
  driverId: string;
  driverName: string;
  items: DriverSaleLine[];
  status: "draft" | "dispatched" | "finalized" | "cancelled";
  createdAt: string;
  updatedAt: string;
};
```

Use appropriate BSON types, Mongoose schemas and validation; these are simplified domain/API types. Use a validated decimal representation for fractional quantities and discount precision if required. Define how percentage discounts are stored (for example, integer basis points) consistently.

### Indexes and integrity

- Unique internal purchase invoice numbers, payment receipt numbers, and dispatch numbers.
- Index purchases on businessDate and supplierId/businessDate; add product lookup indexes when query patterns justify them.
- Index driverSales on driverId/businessDate and businessDate.
- Index payment dates and allocations.purchaseId.
- Add a unique driverId/businessDate constraint only if one dispatch/settlement per driver per day is confirmed. Otherwise preserve multiple distinct sessions.
- If supplier-issued invoice numbers are available and unique per supplier, enforce uniqueness within that supplier's agreed scope.
- Use explicit status filters in reports and exclude cancelled/draft records from finalized totals.
- Use server-generated numbers and unique idempotency keys to prevent duplicate submissions, especially after retries.
- Use atomic updates or optimistic concurrency for edits and settlements. Use a replica-set transaction for multi-document financial updates that must succeed or fail together.
- Validate referenced products/drivers and relevant invoice IDs server-side since MongoDB does not enforce relational foreign keys automatically.
- Store all historical snapshots. Avoid unbounded embedded arrays.
- Back up the production database and test restoration before real business use. Protect access with authentication and appropriate authorization if deployed remotely.

Prefer computing reports from canonical transactions initially. Introduce cached/materialized daily summaries only if performance requires them, with reconciliation and rebuild support.

## 14. Architecture and project structure

Keep mobile and backend responsibilities separate. Use the existing project layout if present instead of forcing a rewrite.

```text
mobile/
├── app/
│   ├── _layout.tsx
│   ├── (auth)/                 # Only if authentication is required
│   └── (app)/
│       ├── _layout.tsx
│       └── (tabs)/
│           ├── _layout.tsx
│           ├── index.tsx       # Daily dashboard
│           ├── purchases/
│           │   ├── index.tsx
│           │   ├── new.tsx
│           │   └── [id].tsx
│           ├── sales/
│           │   ├── index.tsx
│           │   ├── new.tsx
│           │   └── [id].tsx
│           ├── analytics.tsx
│           └── settings.tsx
├── components/
│   ├── ui/
│   ├── purchases/
│   ├── sales/
│   └── reports/
├── features/
│   ├── products/
│   ├── suppliers/
│   ├── drivers/
│   ├── purchases/
│   ├── payments/
│   ├── sales/
│   ├── dashboard/
│   ├── analytics/
│   └── printing/
├── services/
│   ├── api.ts
│   └── storage.ts
├── stores/
├── constants/
├── utils/
│   ├── money.ts
│   ├── date.ts
│   └── format.ts
├── assets/
├── types/
├── docs/
├── learning/
├── tests/
├── package.json
├── app.json
└── tsconfig.json

backend/                        # If a new backend is approved
├── src/
│   ├── config/
│   ├── models/
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── validators/
│   ├── middleware/
│   └── utils/
├── tests/
├── docs/
├── package.json
└── .env.example
```

Keep feature APIs, types and hooks within their respective feature folders. Add components only when they improve reuse or readability. Use service-layer business calculations on the backend, with mobile-side preview helpers using the same documented policy.

Data flow:

```text
Mobile screen -> Feature hook/service -> Central API client
    -> REST API -> Validation -> Business service -> MongoDB
    -> Saved canonical data -> API response -> UI / printable report
```

## 15. API integration and state management

Proposed API resources (confirm existing contracts before implementing):
- /products, /suppliers, /drivers
- /purchases
- /payments
- /driver-sales
- /reports/daily
- /reports/purchases
- /reports/sales
- /analytics

Define method, parameters, request/response DTOs, validation, status transitions, error format and pagination before coding. Do not invent endpoints where an existing backend already defines them. Use server-side filtering and pagination for growing histories.

Centralize HTTP requests, base URL configuration, authentication headers, cancellation/error handling and response parsing in `services/api.ts`. Do not send database queries or credentials from UI screens.

Use Zustand for session, shared selected date, app-level state and necessary drafts/preferences. Use local React state for temporary forms. Avoid duplicating canonical server state. Refresh reports after successful transaction writes. Handle stale responses and prevent double-submit. Avoid offline writes unless a deliberate sync, conflict and idempotency strategy has been agreed.

## 16. Authentication, security and reliability

Confirm whether this is single-device, single-user or multi-user before enabling login. For a remote API, secure it appropriately before real use.

- If authentication is required, use a login screen, protected routes, secure token storage and proper session expiration/logout. Reuse existing authentication when available.
- Store passwords only as strong server-side hashes when implementing approved password login.
- Use HTTPS in production, least-privilege MongoDB credentials and server-side validation on every write.
- Keep database URI/API secrets on the backend via environment variables.
- Prevent duplicate invoices/payments due to double taps or network retries.
- Do not silently discard pending entries or present a failed save as successful.
- Confirm before finalizing or cancelling financial records; maintain audit metadata.
- Exclude demo data from production records; never edit a production database for testing without approval.

## 17. UI / UX and implementation rules

Create a modern, business-oriented, mobile-first interface optimized for fast daily bookkeeping.

- Clear dashboard cards and compact summaries with accurate labels.
- Searchable product and driver selectors; default product values are prefilled.
- Numeric keyboard for prices, quantity, discount and damage fields.
- Clear editable fields, calculated read-only totals, inline validation and save/finalize actions.
- Fast date navigation, clear daily/history views and record status indicators.
- Confirmation of destructive/correction actions and feedback for loading, empty, success and error states.
- Accessible large touch targets, readable typography, consistent spacing and safe areas.
- Support both Android and iOS screen sizes and keyboard handling.
- Use NativeWind for styles supported by the installed version; use StyleSheet/native styles only where needed for platform-specific behavior.
- Centralize design tokens and asset imports.
- Match authorized user-provided design references closely. Do not copy proprietary interfaces without permission.
- Keep forms practical and avoid decorative filler, unnecessary animations or obstructive dashboards.

## 18. Testing and acceptance criteria

For each feature, test validation, successful save and retrieval, errors, history, and print output where relevant.

Required end-to-end cases:
1. Create a product once; use it in purchases on two days with different quantities and damage.
2. Change default price/LESS; older finalized invoices retain their original values.
3. Enter percentage/fixed discount and damage according to the confirmed policy; verify rounded totals and prevent invalid numbers.
4. Record two distinct supplier invoices on one day; daily summary sums both.
5. Record a separate new payment with its own reference; duplicate submission does not create another payment or purchase.
6. Create two drivers with different subsets of products; confirm all dispatch entries are independent.
7. Save dispatch, record returns, explicitly confirm zero returns where appropriate, and finalize. Reject returns greater than dispatch quantities.
8. Verify pending driver records are not included in confirmed sales; canceled records are excluded.
9. Verify purchase, sales and combined reports for a specific date/range equal the sum of corresponding canonical transactions.
10. Verify business-date boundaries, historical filters, inactive products/drivers, and year/month transitions.
11. Reprint a purchase invoice, payment receipt or driver statement without changing the database or generating a new document number.
12. Check report PDFs on both mobile platforms, long lists/page breaks, large values, and clear totals.
13. Verify failed network requests show an error and can be retried safely; confirm no secrets leak.
14. Verify that a catalog rename or repricing does not alter prior purchase/sales reports.

Test calculation helpers on both normal and edge cases (zero quantities, no discounts, full returns, maximal discount, rounding, and invalid inputs). Backend tests must cover validation, uniqueness, reviewable corrections and aggregation accuracy.

## 19. Suggested implementation order

Implement only the phase or feature explicitly requested, in incremental, tested steps.

1. Confirm business rules, database/backend choice and initial project setup.
2. Product catalog and supplier information.
3. Daily purchase entry, calculations and history.
4. Purchase invoice preview/printing and payments.
5. Driver directory and daily dispatch workflow.
6. Return entry and finalized driver sales.
7. Daily dashboard and separate purchase, sales and combined printable reports.
8. Historical analytics and filters.
9. Security, reliability, performance and release testing.

For each step, document what changed, explain the important implementation concepts, test it, and report anything that requires user confirmation.

## 20. Final product

```text
Purchase & Sales Management Mobile
├── Home: Daily business dashboard
├── Purchases
│   ├── Product catalog
│   ├── New purchase / purchase invoice
│   ├── Purchase history
│   └── Payments / printable receipts
├── Sales
│   ├── Delivery drivers
│   ├── Driver dispatch
│   ├── Product returns
│   └── Finalized driver sales
├── Analytics
│   ├── Purchase reports
│   ├── Sales reports
│   ├── Combined daily summary
│   └── Historical trends
└── Settings / More
```

The system must preserve every day's transactions, allow reusable products with changing daily quantities and terms, reliably calculate driver sales after returns, and provide accurate printable business records. Never let a product-master edit alter past financial history.
