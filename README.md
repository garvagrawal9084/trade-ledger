# Billing

Billing is a mobile-first purchase and sales management application for businesses that buy products from suppliers and distribute them through delivery drivers. It is designed to simplify daily bookkeeping, reconcile driver sales against product returns, track payments, and preserve historical financial records.

The application targets Android and iOS, with web support for development.

## Project status

Billing is in early development. The Expo project, routing, styling, and code quality tooling are configured, and the app currently opens to a basic home screen. Business workflows, persistent storage, and the backend are still to be implemented.

## Planned features

- **Product catalog** — reusable products with configurable purchase prices, sale prices, units, and supplier discounts.
- **Purchases** — daily supplier invoices with item quantities, damaged goods, discounts, and purchase history.
- **Payments** — individual payment records, receipt references, and outstanding purchase balances.
- **Driver sales** — delivery driver management, product dispatch, returns, and finalized daily sales.
- **Dashboard and analytics** — daily purchase, sales, and payment summaries with historical date, product, and driver filters.
- **Printing and export** — purchase invoices, payment receipts, driver statements, and business reports as printable documents and PDFs.

Historical transactions will retain the prices and product details recorded when they were saved, so changes to catalog defaults will not alter previous financial records.

## Technology stack

| Technology | Purpose |
| --- | --- |
| Expo SDK 58 | Cross-platform application development |
| React Native 0.88 / React 19 | Mobile user interface |
| TypeScript | Type-safe application code in strict mode |
| Expo Router | File-based navigation with typed routes |
| NativeWind 4 / Tailwind CSS 3 | Utility-based styling |
| ESLint | Static code analysis |

The proposed backend uses a REST API with Node.js, Express, TypeScript, and MongoDB. The backend and database choice remains subject to confirmation.

## Getting started

### Prerequisites

- Node.js 24 (24.3.0 or later) and npm
- Git
- Expo Go on a physical device, an iOS simulator (macOS), or an Android emulator for mobile testing

### Installation

From the project root, install the locked dependencies and start the development server.

```bash
npm ci
npm start
```

Follow the terminal instructions to open the app on your device or simulator. Use an Expo development build if native dependencies require one.

You can also launch the development server for a specific platform.

```bash
npm run android
npm run ios
npm run web
```

The current app runs without a backend or environment variables.

## Project structure

```text
Billing/
├── src/
│   ├── app/
│   │   ├── _layout.tsx      # Root navigation layout
│   │   └── index.tsx        # Home screen
│   └── global.css          # Shared Tailwind styles
├── assets/                 # App icons, splash screen, and other assets
├── docs/                   # Development documentation and changelog
├── learning/               # Technical learning guides
├── app.json                # Expo application configuration
├── babel.config.js         # Babel configuration
├── metro.config.js         # Bundler configuration
├── tailwind.config.js      # Tailwind theme and content paths
├── eslint.config.js        # ESLint configuration
├── tsconfig.json           # TypeScript configuration
└── package.json            # Dependencies and scripts
```

Screens and navigation layouts live in `src/app/`. Shared components, hooks, utilities, and feature logic belong outside the route directory. Native iOS and Android projects are generated from the Expo configuration when needed.

## Development

Run TypeScript and ESLint checks before submitting changes.

```bash
npx tsc --noEmit
npm run lint
```

Project documentation and learning resources are maintained alongside the source code.

- [Development documentation](docs/DEVELOPMENT.md)
- [Changelog](docs/CHANGELOG.md)
- [Learning guides](learning/)
- [Expo documentation](https://docs.expo.dev/)
- [NativeWind documentation](https://www.nativewind.dev/docs)

## License

This project is distributed under the [MIT License](LICENSE).
