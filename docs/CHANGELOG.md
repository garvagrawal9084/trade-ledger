# Changelog

## Unreleased

### Added

- NativeWind 4 and Tailwind CSS 3 styling support, including Metro, Babel and TypeScript integration.
- Shared global stylesheet and a NativeWind-styled home screen.
- Development documentation and learning guides for the styling setup.
- Standard Expo ESLint configuration for validating source files.
- Separate TypeScript backend foundation with private MongoDB Atlas environment configuration, Mongoose connection handling and a database ping command.
- Eight initial Mongoose schemas for master data, purchases, payments, driver sales, counters and audit history.
- Atlas collection initialization with strict database validators, unique references, reporting indexes and model-validation tests.
- Express backend with product, supplier and driver listing, search, pagination, creation, retrieval, partial updates and deactivation APIs.
- Strict API request validation, optimistic concurrency for master-data edits, sanitized error logging, and database health endpoint.
- Master-data API contract and isolated Atlas integration tests covering creation, retrieval, validation, edits, deactivation and preservation of transaction history.
- Mobile product catalog, supplier and delivery driver lists with search, active-status filters, pagination, and create/edit forms connected to the backend APIs.
- Exact rupee-to-paise form conversion, explicit discount modes, protected drafts, deactivation confirmation and API error recovery.
- Shared NativeWind color palette, accessible management navigation, a centralized HTTP client, and local-network development configuration.
- Hosted Vercel API configuration for the mobile client through `EXPO_PUBLIC_API_URL`, with successful live health and master-data API verification.
- Linked the mobile app to its EAS project and configured the production build's public API URL.
- New purchase invoice entry route with active supplier and product selectors, catalog default price and discount prefills, business date and exact quantity validation, and draft review.
- Supplier-specific product prices and LESS terms, calculated purchase invoices, manually entered damage credits carried forward, and atomic supplier credit application when saving purchases.
- Persistent master-data list caching for products, suppliers and delivery drivers (`expo-file-system` on iOS/Android, `localStorage` on web) with stale-while-revalidate on app reopen, schema validation on hydration, atomic writes, and cache invalidation on writes.
- Supplier payment tracking and immutable receipt workflows: `/payments` REST APIs (`GET /payments`, `GET /payments/outstanding`, `GET /payments/:id`, `POST /payments`, `POST /payments/:id/cancel`), atomic transaction-backed overpayment protection and idempotency, audited cancellations in `auditLogs`, paid/outstanding balance enrichment on purchases, and mobile screens under `/purchases/payments/`.
- Purchase invoice preview, printing, and PDF export via `expo-print` and `expo-sharing` at `/purchases/print/[id]`, with selectable paper presets (`58 mm` slip, `80 mm` slip, `A5` sheet, `A4` sheet), isolated web iframe printing/preview, locally persisted business header and default print size settings (React Native `Modal` editor with size chips), optional stored `less`/`damageTreatment`/`currency` enrichment in `GET /purchases/:id`, automated printing tests, and documentation/learning notes.
- Dedicated **Settings → Business & invoice details** screen at `/settings/business` (linked from Home) sharing header fields, paper-size picker, and a live invoice header preview with the print modal, focus-synced reload on Home and Print/PDF screens, address shown in the print header summary, and `trySavePrintSettings` write verification.
- Delivery-driver dispatch, final invoice settlement, editing, and audited cancellation (Phase 1 — damaged bread returns deferred to Phase 2): `/driver-sales` REST APIs (`GET /driver-sales`, `GET /driver-sales/:id`, `POST /driver-sales`, `PATCH /driver-sales/:id`, `POST /driver-sales/:id/settle`, `POST /driver-sales/:id/cancel`), exact Decimal128/BigInt calculations (`DSP-000001` via `counters`), optimistic concurrency (`__v`) and immutable `auditLogs` history for edits and cancellations, mobile routes under `/sales/dispatches/` linked from Home, unit/integration tests, and docs/learning notes.
- Area-based selling prices for wholesale dispatches: `areas` and `areaProducts` collections and REST APIs (`/areas`, `/area-products`), strict `collMod` migration adding nullable `areaId`/`areaName` snapshots to `driverSales` (required on new dispatches, preserved on edits/idempotency), `areaId` list filtering, mobile routes under `/sales/areas/` and `/sales/area-pricing/[id]` linked from Home, and area selection with price prefill, fallback to `defaultSalePriceMinor`, and safe price-refresh prompts in driver dispatches.
- Crate packaging for products and purchases: inline `Pieces` / `Crate` / `Other` unit selector and `piecesPerCrate` field on Add/Edit Product with live per-crate price previews; `piecesPerCrate` on `products` (serialized on `supplier-products` too) and immutable `piecesPerCrate`/`crateCount`/`loosePieces` snapshots on `purchases.items` with server-side `BigInt` piece-total calculation (`crateCount × piecesPerCrate + loosePieces`), `collMod` validator upgrade paths in `initialize-schema.ts`, `Crates` + optional `Loose pcs` inputs and piece-based `Damaged qty (pcs)` validation in purchase entry, crate-aware displays on product lists, supplier pricing, invoice details, and printing/PDF (`Pkgs`, `Pcs/Pkg`, `Qty (Pcs)`, `Rate/Unit` columns on A4 sheets; inline breakdown on A5 and slips), plus unit and integration tests. Driver dispatches/sales are intentionally unchanged for now.
- UI design refinement from `docs/SKILL.md`: shared 4-role type scale (`src/theme/type-scale.json`: `meta` 13, `body` 16, `heading` 20, `metric` 40), 8-point spacing grid across screens and components, cross-platform `GlassSurface` (`expo-glass-effect` on iOS 26+, CSS backdrop-filter on web, opaque fallback on Android/reduced transparency), restrained `AmbientBackdrop` radial glow on Home and hero-led detail screens, softened hero/card shadows, and simplified Home visual hierarchy (single dominant emerald hero, grouped panels, no competing gradient slabs or redundant decorative badges).
- Live daily dashboard & five-tab navigation: replaced the static Home hub with `NativeTabs` on iOS/Android (`expo-router/native-tabs`) and bottom `Tabs` on web (`Home`, `Purchases`, `Sales`, `Analytics`, `Settings`) while keeping all existing detail/form URLs unchanged; installed `zustand` for shared `selectedBusinessDate` and `reportRevision` refresh state (`src/stores/ledger-store.ts`); added `GET /reports/daily` in `backend/` with exact `BigInt` money and unit-safe quantity aggregation (purchases, LESS discounts, damage credits earned/applied, payments by payment date, finalized net sales, pending dispatch value, driver-wise summary grouped by `driverId`, and non-profit comparison); added a live client-side `404` fallback for older deployed backends; added unit tests, `learning/zustand.md`, and `learning/daily-dashboard-and-tabs.md`.

### Changed

- Removed the archived starter application, obsolete reset command, and unused frontend dependencies.
- Moved non-route markdown files (`SKILL.md`, `agent.md`, `design.md`) out of `src/app/` into `docs/`, updated their references in `docs/DEVELOPMENT.md` and `docs/CHANGELOG.md`, and refreshed stale status/roadmap documentation in `README.md` and `docs/DATABASE_SCHEMA.md`.

- Added purchase-only, sales-only and combined daily reports with canonical invoice/dispatch/receipt detail, supplier and product summaries, and A4 print/PDF sharing; added inclusive historical analytics with a daily chart, filterable tables, unit-safe return rates, pending dispatches and current outstanding balances.
- Added A4 print previews and PDF sharing for saved payment receipts and driver dispatches/finalized sales statements, including allocations, saved historical values and explicit pending/cancelled status. Shared the A4 document renderer and print controls across all three daily reports and the new print routes.

### Fixed

- TypeScript no longer checks the archived starter example against the active app's source aliases.
- Temporary network and service failures now trigger a single retry of read-only API requests. Request timeouts have a separate error message, and uncertain saves preserve draft values.
- Reduced `POST /purchases` transaction round trips by checking idempotency before opening a transaction, batching supplier/product/pricing/credit-balance queries and balance writes inside the transaction, and returning the created response without re-reading. Raised the write request timeout from 15 seconds to 30 seconds without automatic retries, with an explicit message prompting users to check saved records before editing after a timeout.
- Replaced the nested `@expo/ui` `BottomSheet`/`Host`/`Picker` wrapper in `PrintSettingsSheet` with a standard React Native `Modal` and inline paper-size chips to fix a native Android crash when opening **Business header**. Also fixed slip preview top dashed border override in `InvoicePaperPreview`.
