<div align="center">

# Trade Ledger

### Purchase, sales & distribution management

A mobile-first business application for managing supplier purchases, delivery-driver sales, product returns, payments, and financial reports.

![Development status](https://img.shields.io/badge/Status-In%20Development-f59e0b?style=flat-square)
![Android](https://img.shields.io/badge/Android-34A853?style=flat-square&logo=android&logoColor=white)
![iOS](https://img.shields.io/badge/iOS-111827?style=flat-square&logo=apple&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)

![Expo](https://img.shields.io/badge/Expo-SDK%2058-171717?style=flat-square&logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.88-087EA4?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![NativeWind](https://img.shields.io/badge/NativeWind-4.2-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)

[About](#about) ·
[Features](#features) ·
[Business workflow](#business-workflow) ·
[Architecture](#architecture) ·
[Getting started](#getting-started) ·
[Roadmap](#roadmap)

</div>

---

## About

Trade Ledger is designed for distributors and businesses that purchase products from suppliers and distribute them through delivery drivers.

In this type of business, the same products are purchased repeatedly, but the quantities, prices, supplier discounts, and damaged goods can change every day. Each driver receives a different set of products, and their actual sales can only be established after the remaining products are returned.

Trade Ledger brings these operations into a single daily workflow. A business can maintain a reusable product catalog, record supplier invoices, track separate payments, reconcile driver sales, and review historical records from any business date.

The application is intended for business owners, billing operators, dispatch managers, and anyone responsible for daily purchase and sales records.

> [!NOTE]
> The project is in active development. The mobile application foundation is ready, and the business modules, backend, and persistent records described here are planned.

## Features

| Module | What it will provide |
| :--- | :--- |
| 📦 **Product catalog** | Reusable products with purchase and sale prices, units, default supplier discounts, and active status. |
| 🧾 **Purchases & invoices** | Daily supplier invoices with product quantities, editable prices, damaged goods, company LESS, and purchase history. |
| 💳 **Payments & receipts** | Separate supplier payments with unique receipt references, invoice allocations, and outstanding balances. |
| 🚚 **Delivery drivers** | A reusable driver directory with daily product assignments and driver-wise transaction history. |
| 🔄 **Dispatch & returns** | Product dispatch records, return reconciliation, confirmed quantities sold, and finalized driver sales. |
| 📊 **Business dashboard** | Date-wise purchases, discounts, damage deductions, sales, pending dispatches, and payments. |
| 📈 **Analytics** | Historical trends with date-range, supplier, product, and driver filters. |
| 🖨️ **Printing & PDF** | Printable purchase invoices, payment receipts, driver statements, and individual or combined business reports. |

### Planned application navigation

| 🏠 Home | 🧾 Purchases | 🚚 Sales | 📊 Analytics | ⚙️ Settings |
| :--- | :--- | :--- | :--- | :--- |
| Daily overview | Product catalog | Driver directory | Daily reports | Business details |
| Date selector | Purchase entry | Product dispatch | Historical trends | Master data |
| Quick actions | Invoice history | Returns | Product reports | Printing settings |
| Business totals | Payments | Driver settlements | Driver reports | Preferences |

The interface will be designed for fast daily bookkeeping, with searchable product selectors, numeric input, readable financial totals, clear transaction statuses, and accessible mobile controls.

## Business workflow

```mermaid
flowchart TD
    A["Product catalog"] --> B["Supplier purchases"]
    A --> C["Driver dispatch"]
    B --> D["Purchase invoices"]
    D --> E["Supplier payments"]
    C --> F["Product returns"]
    F --> G["Finalized sales"]
    D --> H["Daily dashboard"]
    E --> H
    G --> H
    H --> I["Reports & historical analytics"]
    I --> J["Print / PDF"]
```

### Purchasing products

1. Select the business date and supplier.
2. Choose the products purchased from the master catalog.
3. Enter the purchased quantity, unit price, damaged units, and applicable discount (LESS).
4. Review the calculated amounts and save a new purchase invoice.
5. Print, share, or retrieve the invoice from purchase history.

Multiple invoices can be maintained for the same business date. Every saved invoice preserves the actual values used during that purchase.

### Recording supplier payments

Payments are independent transactions linked to supplier invoices according to the agreed allocation policy. Each payment has its own date, amount, and receipt number. This allows the business to review paid amounts, payment history, and outstanding purchase balances.

### Managing drivers and sales

1. Select a driver and the business date.
2. Assign products with their dispatched quantities and sale prices.
3. Save the dispatch record.
4. Record unsold quantities when the driver returns.
5. Confirm the returns, calculate actual sales, and finalize the settlement.
6. Generate the driver's sales statement.

Drivers can carry different products and quantities each day. Dispatches remain pending until the actual returns are confirmed.

## Financial calculations

### Purchase example

An illustrative purchase of 100 units at ₹50 per unit, with two damaged units credited by the supplier and a 10% discount on the eligible subtotal.

| Description | Amount |
| :--- | ---: |
| Gross purchase | ₹5,000 |
| Damage credit | −₹100 |
| Eligible subtotal | ₹4,900 |
| Company LESS (10%) | −₹490 |
| **Net purchase amount** | **₹4,410** |

Discount modes, damage credits, eligible quantities, and rounding will follow the confirmed business policy.

### Sales example

A driver receives 50 units at ₹20 each and returns 8 unsold units.

| Description | Quantity | Amount |
| :--- | ---: | ---: |
| Dispatched products | 50 | ₹1,000 |
| Returned products | 8 | ₹160 |
| **Actual sales** | **42** | **₹840** |

```text
Sold quantity = Dispatched quantity − Returned quantity
Net sales     = Sold quantity × Recorded sale unit price
```

### Financial record integrity

The planned transaction model prioritizes accurate, reproducible financial records.

- Preserve the historical product names, prices, discounts, quantities, and driver details on each saved record.
- Maintain independent business dates and unique references for purchases, payments, and dispatches.
- Use exact minor-unit money (such as paise), consistent rounding, and authoritative server-side calculations.
- Validate amounts, discounts, damaged quantities, and product returns.
- Prevent duplicate records when users retry or submit transactions repeatedly.
- Retain traceable corrections and provide access to historical transactions.

The proposed business defaults are INR (₹) and the Asia/Kolkata timezone.

## Reports & analytics

Reports will be generated from saved transactions for the selected business date or date range.

| Report | Key information |
| :--- | :--- |
| Purchase report | Supplier invoices, purchased quantities, damaged goods, discounts, and net purchase totals |
| Sales report | Driver dispatches, confirmed returns, quantities sold, and net sales |
| Payment history | Receipt references, payment amounts, invoice allocations, and balances |
| Daily business summary | Purchases, finalized sales, payments, and pending driver settlements |
| Product analytics | Purchase quantities, sales volumes, returns, damages, and discounts by product |
| Driver analytics | Driver-wise quantities dispatched, returned, sold, and sales values |
| Historical trends | Daily, weekly, monthly, and custom date-range comparisons |

### Documents & printing

The application will support previewing, printing, and sharing PDFs of saved purchase invoices, payment receipts, driver statements, and business reports.

Documents will contain the business details, unique record numbers, relevant dates, itemized product quantities, prices, deductions, and totals. Reprinting will preserve the original transaction reference.

## Technology stack

### Mobile application

| Technology | Responsibility |
| :--- | :--- |
| React Native 0.88 / React 19 | Cross-platform mobile interface |
| Expo SDK 58 | Application runtime and platform tooling |
| TypeScript 6 | Strictly typed application code |
| Expo Router | File-based navigation and typed routes |
| Expo UI | Native interface components |
| NativeWind 4.2 / Tailwind CSS 3.4 | Consistent utility-based styling |
| Reanimated 4 / Gesture Handler 3 | Animations and gesture interactions |
| ESLint 9 | Static code analysis |

### Proposed backend & additional libraries

| Technology | Planned responsibility |
| :--- | :--- |
| Node.js, Express & TypeScript | REST API and backend business services |
| MongoDB & Mongoose | Persistent transaction and master data |
| Zustand | Shared client state and preferences |
| Expo Print & Expo Sharing | PDF generation, printing, and document sharing |

The proposed stack and additional dependencies remain subject to confirmation.

## Architecture

The planned architecture separates the mobile user interface from backend business logic and persistent financial records.

```mermaid
flowchart LR
    A["Mobile app"] --> B["Features & services"]
    B --> C["REST API"]
    C --> D["Business logic & validation"]
    D --> E[("Database")]
```

The mobile application will manage navigation, forms, transaction previews, and report presentation. The backend will handle validation, financial calculations, transaction persistence, document numbering, and reporting queries.

### Proposed data model

| Entity | Responsibility |
| :--- | :--- |
| Products | Reusable product catalog and default pricing |
| Suppliers | Supplier identity and related purchase records |
| Drivers | Delivery driver directory |
| Purchases | Individual invoices and historical product line details |
| Payments | Receipts and purchase invoice allocations |
| Driver sales | Dispatch, return, and sales settlement records |
| Counters | Unique document number allocation, if needed |
| Audit logs | Traceable financial record corrections |

The backend will be designed around validated inputs, protected credentials, consistent transaction writes, and clear error handling. Authentication, offline operation, and synchronization depend on the confirmed business requirements.

## Getting started

### Requirements

- Node.js 24 (24.3.0 or later)
- npm and Git
- A physical mobile device, an iOS simulator (macOS), or an Android emulator

### Installation

```bash
git clone https://github.com/garvagrawal9084/trade-ledger.git
cd trade-ledger
npm ci
npm start
```

Follow the terminal instructions to open the application on a mobile device or simulator. Expo Go or a compatible development build can be used as appropriate.

### Available commands

| Command | Description |
| :--- | :--- |
| `npm start` | Start the development server |
| `npm run android` | Launch the Android app |
| `npm run ios` | Launch the iOS app |
| `npm run web` | Start the web development server |
| `npm run lint` | Check code quality with ESLint |
| `npx tsc --noEmit` | Run TypeScript checks |

The current mobile app is configured as Billing and runs without a backend connection or environment variables.

## Project structure

```text
trade-ledger/
├── src/
│   ├── app/
│   │   ├── _layout.tsx      # Root navigation layout
│   │   └── index.tsx        # Initial home screen
│   └── global.css          # Shared styles
├── assets/                 # Application icons and splash screen
├── docs/
│   ├── DEVELOPMENT.md      # Technical decisions and development notes
│   └── CHANGELOG.md        # Project changes
├── learning/               # Technology and implementation guides
├── app.json                # Application configuration
├── tailwind.config.js      # Styling configuration
├── babel.config.js         # JavaScript and JSX transforms
├── metro.config.js         # Application bundler configuration
├── eslint.config.js        # Code quality configuration
├── tsconfig.json           # TypeScript configuration
├── package.json            # Dependencies and scripts
└── README.md
```

Application code resides in `src/`. Screens and navigation layouts are organized under `src/app/`, with shared feature code, components, hooks, and services kept outside the route directory.

## Roadmap

| Milestone | Status |
| :--- | :--- |
| Application foundation, navigation, and styling | ✅ Complete |
| TypeScript and ESLint configuration | ✅ Complete |
| Business rules and backend setup | 📋 Planned |
| Product catalog and supplier management | 📋 Planned |
| Purchase entry and invoice history | 📋 Planned |
| Payment management and receipts | 📋 Planned |
| Driver management and dispatch | 📋 Planned |
| Returns and finalized sales | 📋 Planned |
| Daily dashboard and historical analytics | 📋 Planned |
| Printing, PDF export, and release testing | 📋 Planned |

### Decisions to confirm before implementation

- Supplier discount rules, damage handling, pricing precision, and rounding.
- Payment allocations, partial payments, and receipt numbering.
- Driver settlement frequency and multiple supplier invoices per day.
- Backend choice, authentication, device synchronization, and offline requirements.
- Tax requirements and printing formats.

## Documentation

| Resource | Description |
| :--- | :--- |
| [Product specification](src/app/agent.md) | Detailed business requirements and planned workflows |
| [Development guide](docs/DEVELOPMENT.md) | Implementation notes and technical decisions |
| [Changelog](docs/CHANGELOG.md) | Project updates |
| [Learning guides](learning/) | Technical concepts and implementation references |
| [Expo documentation](https://docs.expo.dev/) | Application framework reference |
| [NativeWind documentation](https://www.nativewind.dev/docs) | Styling reference |

## License

Trade Ledger is distributed under the [MIT License](LICENSE).

---

<div align="center">
  <strong>Trade Ledger</strong><br>
  Purchase, sales, and distribution management for everyday business operations.
</div>
