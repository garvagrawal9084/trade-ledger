# TradeLedger

**Manage purchases. Track sales. Simplify business.**

TradeLedger is a mobile-first business management application designed to streamline daily product purchases, delivery-driver sales, product returns, payment records, invoicing, and business analytics. It helps businesses maintain accurate transaction history, monitor daily performance, and generate printable reports from a single mobile application.

![React Native](https://img.shields.io/badge/React_Native-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Expo](https://img.shields.io/badge/Expo-000020?style=flat-square&logo=expo&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![MongoDB Atlas](https://img.shields.io/badge/MongoDB_Atlas-00684A?style=flat-square&logo=mongodb&logoColor=white)

> **Project status:** Under development. The mobile foundation, MongoDB schema, and connected product, supplier and driver management screens are implemented. Transaction and reporting workflows are planned.

## Overview

TradeLedger is built around three daily operations:

1. **Purchases:** Record products received from suppliers, including quantities, prices, company discounts (LESS), damaged products, and invoice totals.
2. **Sales:** Assign different products to delivery drivers each day, record products returned, and calculate actual sales.
3. **Daily reporting:** Review purchases, sales, payments, and driver performance with date-wise summaries, historical analytics, and printable documents.

Products and drivers are created once and reused across daily transactions. Historical records retain the original transaction prices and discounts, even when master catalog prices change.

## Planned Features

### Product Management

- Reusable product catalog with configurable purchase and sale prices.
- Editable company discounts and default product details.
- Search and selection of products during daily transactions.
- Historical price snapshots to preserve past financial records.

### Purchase Management

- Record daily purchases from suppliers.
- Track quantities, product prices, company discounts, and damaged units.
- Calculate line totals and purchase invoice totals.
- Create and retrieve date-wise purchase records.
- Generate printable purchase invoices.

### Payment Management

- Record supplier payments independently of purchases.
- Generate a unique payment receipt for each new payment.
- Link payments to relevant purchase invoices.
- Track paid amounts and outstanding balances, including partial payments when supported.

### Delivery Driver & Sales Management

- Add and manage delivery drivers.
- Assign different products and quantities to each driver daily.
- Record product dispatches, returns, and finalized sales.
- Calculate gross dispatch value, return value, and net sales.
- Generate driver-wise sales statements and view historical settlements.

### Dashboard & Analytics

- Daily purchase, sales, and payment summaries.
- Product-wise and driver-wise performance reports.
- Trends across daily, weekly, monthly, and custom date ranges.
- Discount, damage, and product-return analysis.
- Separate pending dispatches from confirmed sales.

### Printing & Export

- Purchase invoices.
- Payment receipts.
- Individual driver sales statements.
- Daily purchase reports.
- Daily sales reports.
- Combined business summaries.
- PDF preview, native printing, and PDF sharing.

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
| Analytics | MongoDB Aggregation Pipeline |
| Printing | Expo Print |
| PDF sharing | Expo Sharing |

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
| `products` | Product catalog, unit prices, and default discounts |
| `suppliers` | Company and supplier details |
| `drivers` | Delivery driver information |
| `purchases` | Date-wise purchase invoices and product line items |
| `payments` | Individual payments and invoice allocations |
| `driverSales` | Driver-wise dispatches, returns, and sales |
| `counters` | Document number sequences, if required |
| `auditLogs` | Financial record corrections and audit history |

```mermaid
flowchart TD
    P[Products] --> PU[Purchase Invoices]
    P --> DS[Driver Sales]
    S[Suppliers] --> PU
    S --> PY[Payments]
    PU --> PY
    DR[Delivery Drivers] --> DS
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
    A[Select products] --> B[Enter quantity and price]
    B --> C[Apply LESS and damage policy]
    C --> D[Review totals]
    D --> E[Save invoice]
    E --> F[Print or share]
```

Each new purchase is saved independently under its business date. Existing products are reused rather than recreated every day.

The company discount and damage deduction follow the agreed supplier billing policy; damaged quantities do not automatically reduce the amount payable.

### Driver Sales

```mermaid
flowchart LR
    A[Select driver] --> B[Dispatch products]
    B --> C[Record returns]
    C --> D[Calculate net sales]
    D --> E[Finalize settlement]
    E --> F[Generate report]
```

Once returns are confirmed:

```text
Sold Quantity = Dispatched Quantity - Returned Quantity

Gross Dispatch Value = Dispatched Quantity × Sale Unit Price

Return Value = Returned Quantity × Sale Unit Price

Net Sales = Gross Dispatch Value - Return Value
```

For example, if a driver receives 50 units at ₹20 per unit and returns 8 units:

| Metric | Amount |
| --- | ---: |
| Dispatched quantity | 50 |
| Returned quantity | 8 |
| Sold quantity | 42 |
| Gross dispatch value | ₹1,000 |
| Return value | ₹160 |
| Net sales | ₹840 |

Pending dispatches are not counted as confirmed sales until their returns are reconciled. Net sales represent sales value, not necessarily cash collected or profit.

## Proposed Project Structure

```text
TradeLedger/
├── mobile/
│   ├── app/                  # Expo Router screens
│   ├── components/           # Reusable UI components
│   ├── features/
│   │   ├── products/
│   │   ├── purchases/
│   │   ├── payments/
│   │   ├── drivers/
│   │   ├── sales/
│   │   ├── dashboard/
│   │   ├── analytics/
│   │   └── printing/
│   ├── services/             # API client and storage
│   ├── stores/               # Zustand state
│   ├── utils/
│   ├── assets/
│   └── types/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── validators/
│   │   ├── middleware/
│   │   └── utils/
│   └── tests/
├── docs/
├── learning/
├── AGENTS.md
└── README.md
```

## Getting Started

The mobile foundation can connect to the hosted Vercel backend or run against a local backend during development.

### Development prerequisites

- Node.js and npm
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
```

```dotenv
# .env.example (hosted API URL configuration)
EXPO_PUBLIC_API_URL=
```

Copy `.env.example` to the root `.env.local` and set `EXPO_PUBLIC_API_URL` to the deployed HTTPS backend address. Start Expo with `npx @expo/agent-cli start` and connect your phone using Expo Go. The local backend is unnecessary when the hosted API is configured. Keep database credentials exclusively in the backend environment and out of Git.

### Run the backend

```bash
cd backend
npm ci
npm run db:check
npm run db:init
npm start
```

See the [database schema](docs/DATABASE_SCHEMA.md) and [master-data API contract](docs/MASTER_DATA_API.md). The backend defaults to local development on `http://127.0.0.1:3000`.

To use the local backend on a physical phone connected to the same trusted network, leave `EXPO_PUBLIC_API_URL` empty, run `npm run dev:lan` in `backend/`, then `npx @expo/agent-cli start` from the project root. The frontend uses the development machine's network address automatically.

## Development Roadmap

- [x] Initialize mobile and backend projects
- [x] Configure MongoDB Atlas and Mongoose
- [x] Implement product, supplier and driver management APIs
- [x] Implement mobile product, supplier and driver management screens connected to the backend
- [ ] Implement daily purchase records and invoice calculations
- [ ] Implement payment records and printable receipts
- [ ] Implement daily product dispatch
- [ ] Implement returns and sales settlement
- [ ] Build daily business dashboard
- [ ] Build purchase, sales, and combined reports
- [ ] Implement historical analytics
- [ ] Add PDF printing and sharing
- [ ] Test financial calculations, data integrity, and mobile workflows

## Development Principles

TradeLedger prioritizes reusable data models, accurate financial calculations, clean architecture, secure API access, and a simple mobile user experience. Project-specific coding guidelines, business rules, documentation practices, and acceptance criteria are maintained in [AGENTS.md](./AGENTS.md).

## Author

**Garv Agrawal**

[GitHub](https://github.com/garvagrawal9084) · [LinkedIn](https://www.linkedin.com/in/garv-agrawal-b11a14318/)

---

**TradeLedger — Simplifying daily business management, one transaction at a time.**
