# TradeLedger

**Manage purchases. Track sales. Simplify business.**

TradeLedger is a mobile-first business management application designed to streamline daily product purchases, delivery-driver sales, product returns, payment records, invoicing, and business analytics. It helps businesses maintain accurate transaction history, monitor daily performance, and generate printable reports from a single mobile application.

![React Native](https://img.shields.io/badge/React_Native-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Expo](https://img.shields.io/badge/Expo-000020?style=flat-square&logo=expo&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![MongoDB Atlas](https://img.shields.io/badge/MongoDB_Atlas-00684A?style=flat-square&logo=mongodb&logoColor=white)

> **Project status:** Active development. Product and supplier management, multi-supplier purchase invoices, trade discounts, supplier payments, driver dispatches, good and damaged returns, supplier damage handovers, printable invoices and receipts, and historical business analytics are implemented in the codebase. Authentication, production hardening, and end-to-end native device verification remain on the roadmap.

## Overview

TradeLedger is built around three daily operations:

1. **Purchases:** Record products received from suppliers, including quantities, prices, company discounts (LESS), damaged products, and invoice totals.
2. **Sales:** Assign different products to delivery drivers each day, record good and damaged returns, calculate actual sales, and track damaged stock handed back to suppliers.
3. **Daily reporting:** Review purchases, sales, payments, and driver performance with date-wise summaries, historical analytics, and printable documents.

Products and drivers are created once and reused across daily transactions. Historical records retain the original transaction prices and discounts, even when master catalog prices change.

## Features

### Product & Master Data Management (Implemented)

- Reusable product catalog with configurable purchase and sale prices.
- Crate packaging support (`unit: "crate"` and `piecesPerCrate`) with per-piece pricing.
- Editable company discounts (LESS) and default product details.
- Suppliers with supplier-specific product pricing and LESS terms.
- Delivery areas with area-specific selling price overrides.
- Complete master catalogs and supplier/area pricing are downloaded in 100-record batches, stored locally, and searched, filtered, and paginated on-device.
- Catalogs refresh after five minutes while in use or when reopened, on manual refresh, and immediately after relevant master-data writes. Persisted data is scoped to the backend and pricing scope; failed refreshes retain the last catalog with an error notice.
- Historical price snapshots to preserve past financial records.

### Purchase Management (Implemented)

- Create, edit, and cancel daily single- or multi-supplier purchase invoices with transaction history.
- Track quantities (including crates and loose pieces), product prices, company discounts (LESS), damaged units, and manually entered damage credits carried forward.
- Apply supplier-level trade discounts (TD1 and TD2) and signed round-off adjustments, with an optional nearest-rupee rounding suggestion.
- Select products from supplier pricing, review invoice totals before saving, and confirm saved records after uncertain network responses.
- Calculate line totals, invoice totals, and atomic supplier credit application server-side.
- Create and retrieve date-wise purchase records with derived paid and outstanding balances.
- Preview, print, and export purchase and damage invoices as PDF (`58 mm`, `80 mm`, `A5`, and `A4`), individually or together when damaged quantities are present.

### Payment Management (Implemented)

- Record supplier payments independently of purchases.
- Generate a unique payment receipt (`PAY-000001`) for each new payment.
- Link payments to one or more finalized purchase invoices for the same supplier, including partial payments.
- Reject overpayments and unallocated/advance amounts.
- Cancel mistaken receipts with an audited reason (`auditLogs`) instead of deleting financial records.
- Preview, print, and share A4 payment receipts, including invoice allocations and cancellation status.

### Delivery Driver & Sales Management (Implemented)

- Add and manage delivery drivers and delivery areas.
- Assign different products and quantities to each driver daily, prefilled from area-specific or default selling prices.
- Record product dispatches (`DSP-000001`), including crate and loose-piece quantities, explicit good and damaged returns (including zero), and finalized sales.
- Calculate gross dispatch value, good-return value, damaged-return value, and net sales.
- Edit open or finalized invoices with optimistic concurrency and audited history, and cancel with a required reason.
- Preview, print, and share A4 driver dispatches and finalized sales statements.

### Damaged Returns & Supplier Credits (Implemented)

- Track damaged quantities from finalized driver sales and the quantities still pending supplier handover.
- Record partial or full supplier handovers (`HND-000001`) with agreed credit amounts and historical dispatch references.
- Apply earned supplier credits to future purchase invoices through the supplier credit balance.
- Prevent duplicate handovers of the same damaged quantities and audit cancellations. Cancellation is restricted when the credit has been consumed and the balance is insufficient to reverse it.

### Dashboard & Analytics (Implemented)

- Five-tab mobile navigation (`Home`, `Purchases`, `Sales`, `Analytics`, `Settings`) with a shared business-date selector (`Asia/Kolkata`).
- Live daily purchase, payment (by payment date), confirmed sales, and pending dispatch summaries.
- Driver-wise sales summary grouped by driver ID and non-profit sales-minus-purchases comparison.
- Separate pending dispatches from confirmed sales.
- Date-range reports with daily purchase, sales and payment trends, driver/product breakdowns, good and damaged returns, trade discounts, round-off, damage credits and outstanding balances.

### Printing & Export

- Purchase invoices with preview, native printing, PDF sharing, paper presets (`58 mm`, `80 mm`, `A5`, `A4`), and locally saved business header settings (implemented).
- Separate supplier damage invoices showing damaged products and quantity totals, with an option to print or share both documents together.
- Payment receipts (A4 portrait preview, print and PDF).
- Individual driver dispatches and finalized sales statements (A4 landscape preview, print and PDF).
- Daily purchase reports (A4 landscape print/PDF).
- Daily sales reports (A4 landscape print/PDF).
- Combined business summaries (A4 landscape print/PDF).
- Direct Bluetooth/USB ESC-POS communication is unsupported. Use a compatible system print service or share the PDF to a printer app.

## Technology Stack

| Layer | Technology |
| --- | --- |
| Mobile application | React Native, Expo |
| Programming language | TypeScript |
| Navigation | Expo Router |
| Styling | NativeWind (Tailwind CSS) |
| Client state | Zustand |
| Backend | Node.js, Express |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| API | REST API |
| Analytics | Server-side exact decimal aggregation (`/reports/*`, `/analytics`) |
| Printing | Expo Print |
| PDF sharing | Expo Sharing |
| Automated checks | Node.js test runner, ESLint, TypeScript, GitHub Actions |

## System Architecture

```mermaid
flowchart LR
    A["React Native / Expo"] --> B["REST API"]
    B --> C["Express + TypeScript"]
    C --> D["Business Services"]
    D --> E["Mongoose"]
    E --> F[("MongoDB Atlas")]
    D --> G["Reporting & Analytics"]
    G --> B
    A --> H["PDF / Native Printing"]
```

The mobile application communicates with a centralized backend through REST APIs. MongoDB Atlas acts as the persistent source of truth, while backend services validate transactions, calculate financial totals, and generate aggregated reports.

Database credentials remain on the backend and are never exposed to the mobile application.

## Database Design

MongoDB Atlas is used to store reusable master data and independent transactional documents. Purchase invoices and driver sales contain embedded arrays of product lines, allowing each transaction to contain a different set of products.

| Collection | Purpose |
| --- | --- |
| `products` | Product catalog, crate packaging, unit prices, and default discounts |
| `suppliers` | Company and supplier details |
| `supplierProducts` | Supplier-specific product purchase prices and LESS terms |
| `supplierCreditBalances` | Available damage credit balance per supplier |
| `purchaseCredits` | Immutable per-supplier damage credit and payable snapshots per invoice |
| `areas` | Delivery area directory |
| `areaProducts` | Area-specific product selling price overrides |
| `drivers` | Delivery driver information |
| `purchases` | Date-wise multi-supplier purchase invoices and product line snapshots |
| `payments` | Individual payment receipts and invoice allocations |
| `driverSales` | Driver-wise dispatches, good and damaged returns, and finalized sales |
| `damageHandovers` | Damaged stock handed over to suppliers, source dispatch references, and earned credits |
| `counters` | Document number sequences (`PUR-`, `PAY-`, `DSP-`, `HND-`) |
| `auditLogs` | Financial record corrections, cancellations, and audit history |

```mermaid
flowchart TD
    P[Products] --> PU[Purchase Invoices]
    P --> DS[Driver Sales]
    S[Suppliers] --> PU
    S --> PY[Payments]
    PU --> PY
    DR[Delivery Drivers] --> DS
    DS --> DH[Damage Handovers]
    S --> DH
    DH --> SC[Supplier Credits]
    SC --> PU
    PU --> R[Reports and Analytics]
    PY --> R
    DS --> R
```

### Data Integrity

- Stable IDs link transactions to products, suppliers, and drivers.
- Purchase and sale documents retain historical names, prices, and discount snapshots.
- Unique indexes prevent duplicate invoice, receipt, and dispatch numbers.
- Server-side validation prevents invalid quantities, returns, and financial amounts.
- Monetary values use integer minor units or exact decimal arithmetic.
- Atomic writes and multi-document transactions protect operations that must remain consistent.
- Reports aggregate stored transactions without altering historical data.

## Business Workflow

### Purchase

```mermaid
flowchart LR
    A[Select supplier and products] --> B[Enter quantity and price]
    B --> C[Apply LESS and damage policy]
    C --> G[Apply trade discounts and round-off]
    G --> D[Review totals]
    D --> E[Save invoice]
    E --> F[Print or share]
```

Each new purchase is saved independently under its business date. Existing supplier pricing and product records are reused across invoices.

The payable amount follows the agreed supplier billing policy, including configured discounts, earned credits and round-off. Damaged quantities can also be printed as a separate damage invoice.

### Driver Sales

```mermaid
flowchart LR
    A[Select driver] --> B[Dispatch products]
    B --> C[Record good and damaged returns]
    C --> D[Calculate net sales]
    D --> E[Finalize settlement]
    E --> F[Generate report]
```

Once returns are confirmed:

```text
Sold Quantity = Dispatched Quantity - Good Returns - Damaged Returns

Gross Dispatch Value = Dispatched Quantity × Sale Unit Price

Good Return Value = Good Returns × Sale Unit Price

Damage Return Value = Damaged Returns × Sale Unit Price

Net Sales = Gross Dispatch Value - Good Return Value - Damage Return Value
```

The following example shows a driver receiving 50 units at ₹20 per unit and returning 6 good units and 2 damaged units.

| Metric | Amount |
| --- | ---: |
| Dispatched quantity | 50 |
| Good returns | 6 |
| Damaged returns | 2 |
| Sold quantity | 42 |
| Gross dispatch value | ₹1,000 |
| Good return value | ₹120 |
| Damage return value | ₹40 |
| Net sales | ₹840 |

Pending dispatches are not counted as confirmed sales until their returns are reconciled. Net sales represent sales value, not necessarily cash collected or profit.

### Supplier Damage Handovers

```mermaid
flowchart LR
    A[Finalized damaged returns] --> B[Select pending damaged stock]
    B --> C[Record quantities and agreed supplier credit]
    C --> D[Save handover]
    D --> E[Apply available credit to purchases]
```

## Project Structure

```text
TradeLedger/
├── src/
│   ├── app/                  # Expo Router routes only
│   │   ├── (tabs)/           # Home, Purchases, Sales, Analytics, Settings
│   │   ├── purchases/        # Products, suppliers, pricing, invoices, payments, print
│   │   ├── sales/            # Areas, area pricing, drivers, dispatches, damage handovers
│   │   ├── reports/          # Daily purchase, sales, and combined reports
│   │   └── settings/         # Business header and print defaults
│   ├── components/ui/        # Shared UI primitives
│   ├── features/             # Domain APIs, forms, and screens
│   │   ├── areas/
│   │   ├── dashboard/
│   │   ├── drivers/
│   │   ├── master-data/
│   │   ├── payments/
│   │   ├── printing/
│   │   ├── products/
│   │   ├── purchases/
│   │   ├── reports/
│   │   ├── sales/
│   │   └── suppliers/
│   ├── services/             # HTTP client and storage adapters
│   ├── stores/               # Zustand client state
│   ├── theme/                # Palette, tokens, and type scale
│   └── utils/                # Money and quantity helpers
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── scripts/
│   │   ├── services/
│   │   ├── utils/
│   │   └── validators/
│   └── tests/
├── .github/workflows/        # Automated frontend, backend, and integration checks
├── docs/                     # Schema, API contract, changelog, dev notes, design refs
├── learning/                 # Concept and architecture guides
├── tests/                    # Frontend automated tests
├── AGENTS.md
└── README.md
```

## Getting Started

The mobile foundation can connect to the hosted Vercel backend or run against a local backend during development.

### Development prerequisites

- Node.js 24 and npm
- Expo-compatible development environment
- MongoDB Atlas account and database cluster
- Android emulator, iOS simulator, or compatible physical device

### Backend environment configuration

The backend requires a MongoDB Atlas connection string. Keep actual credentials in a local, untracked environment file or a deployment secret manager.

```dotenv
# backend/.env.example
MONGODB_URI=
MONGODB_DB_NAME=billing_dev
HOST=127.0.0.1
PORT=3000
CORS_ORIGINS=http://localhost:8081,http://127.0.0.1:8081
```

```dotenv
# .env.example (hosted API URL configuration)
EXPO_PUBLIC_API_URL=
```

From the repository root, install frontend dependencies and create the local environment file.

```bash
npm ci
cp .env.example .env.local
```

For the hosted backend, set `EXPO_PUBLIC_API_URL` in `.env.local` to the deployed HTTPS API address. Start Expo with `npx @expo/agent-cli start` and connect your phone using Expo Go. Keep database credentials exclusively in the backend environment and out of Git.

### Run the backend

```bash
cd backend
npm ci
cp .env.example .env
```

Set `MONGODB_URI` in `backend/.env` and choose a development database name, then initialize and start the backend.

```bash
npm run db:check
npm run db:init
npm start
```

See the [database schema](docs/DATABASE_SCHEMA.md) and [master-data API contract](docs/MASTER_DATA_API.md). The backend defaults to local development on `http://127.0.0.1:3000`.

To use the local backend on a physical phone connected to the same trusted network, leave `EXPO_PUBLIC_API_URL` empty, run `npm run dev:lan` in `backend/`, then `npx @expo/agent-cli start` from the project root. The frontend uses the development machine's network address automatically.

### Automated checks

Run the frontend checks from the repository root.

```bash
npm run test:frontend
npx @expo/agent-cli typecheck
npx @expo/agent-cli lint
```

Run the backend checks from the `backend/` directory.

```bash
npm test
npm run typecheck
npm run test:integration
```

Integration tests require a configured MongoDB replica set, such as MongoDB Atlas, and use isolated temporary databases. GitHub Actions runs frontend and backend checks on pushes and pull requests, including integration tests against a temporary MongoDB replica set.

## Development Roadmap

- [x] Initialize mobile and backend projects
- [x] Configure MongoDB Atlas and Mongoose (14 defined collections)
- [x] Implement product, supplier, supplier pricing, driver, area, and area pricing APIs and mobile screens (including crate packaging for products and purchases)
- [x] Implement daily multi-supplier purchase invoices, LESS calculations, damage credits, and history
- [x] Add purchase invoice editing and cancellation, trade discounts, round-off, and save confirmation
- [x] Implement supplier payment records, partial/multi-invoice allocations, and audited receipt cancellations
- [x] Implement purchase invoice preview, PDF printing, and sharing (`58 mm`, `80 mm`, `A5`, `A4`) with local business header settings
- [x] Add separate purchase damage invoices with quantity totals
- [x] Implement daily product dispatch, return settlement, invoice editing, and audited cancellation
- [x] Build five-tab navigation, live daily dashboard, and combined daily report (`GET /reports/daily` implemented locally with a client-side `404` fallback)
- [ ] Verify the hosted backend uses the current schema and supports the latest purchase, sales, damage handover, and reporting APIs
- [x] Implement damaged returns and supplier handover credits
- [x] Add PDF printing and sharing for purchase-only, sales-only and combined daily reports
- [x] Add PDF printing and sharing for payment receipts and driver sales statements
- [x] Build date-range reports, product-wise analytics, and historical trends
- [x] Add GitHub Actions for frontend, backend, and database integration checks
- [ ] Add authentication, authorization, and production security hardening
- [ ] Complete native iOS/Android runtime verification and end-to-end financial workflow testing

## Development Principles

TradeLedger prioritizes reusable data models, accurate financial calculations, clean architecture, secure API access, and a simple mobile user experience. Expo and repository workflow rules are maintained in [AGENTS.md](./AGENTS.md), and the original project specification, business rules, documentation practices, and acceptance criteria are archived in [docs/agent.md](./docs/agent.md).

## Author

**Garv Agrawal**

[GitHub](https://github.com/garvagrawal9084) · [LinkedIn](https://www.linkedin.com/in/garv-agrawal-b11a14318/)

---

**TradeLedger — Simplifying daily business management, one transaction at a time.**
