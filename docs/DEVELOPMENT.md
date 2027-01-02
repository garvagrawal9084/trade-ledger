# Development

## Styling foundation

The mobile app uses NativeWind v4 with Tailwind CSS v3 for utility-based styling across Android, iOS and web. The stable NativeWind 4.2.7 release is used with Expo SDK 58 and the project's existing versions of Reanimated, Worklets and Safe Area Context.

Configuration lives in the project root:

- `tailwind.config.js` scans the `src/` directory and loads the NativeWind preset. Add shared design tokens to its theme as the application grows.
- `babel.config.js` enables the NativeWind JSX transform while retaining the Expo Babel preset.
- `metro.config.js` connects NativeWind to the Expo bundler and the shared `src/global.css` stylesheet.
- `nativewind-env.d.ts` references Expo's CSS declarations and NativeWind's `className` types so typechecking works before the development server generates its own declarations.

The archived starter application, its demo images, and its reset script have been removed. The project uses the active application under `src/`. Unused device, image, and web browser libraries from the starter template have also been removed from the dependency manifest and lockfile.

The root Expo Router layout imports `src/global.css` once. The index screen uses NativeWind utilities for its existing centered layout and text, providing a simple visual check of the integration.

The styling layer introduces no business calculations or API contracts.

The project also has the standard Expo ESLint configuration, generated during the initial lint check. TypeScript and ESLint are used to validate changes before they are tested at runtime.

### References

- [NativeWind v4 installation](https://www.nativewind.dev/docs/getting-started/installation)
- [Expo Tailwind CSS guide](https://docs.expo.dev/guides/tailwind/)

## MongoDB Atlas database connection

The project uses MongoDB Atlas Free as its cloud database. The separate Node.js backend uses Mongoose to connect to Atlas. The Expo product catalog, supplier and driver screens use the backend's master-data APIs.

The backend reads its credentials from `backend/.env`. A safe template is available at `backend/.env.example`.

- `MONGODB_URI` contains the database connection string.
- `MONGODB_DB_NAME` selects the application database. The default development name in the template is `billing_dev`.

From the `backend/` directory, install the backend dependencies and verify the connection:

```sh
npm ci
npm run db:check
npm run typecheck
```

The connection check opens a Mongoose connection, sends a MongoDB `ping` command and closes the connection. It does not insert business records or create collections. A failed connection produces an error exit code and a sanitized log entry.

The actual environment file and the downloaded Atlas credentials file are excluded from Git. Credentials belong only in the backend environment. The deployed Vercel backend reads its Atlas credentials from the project environment. Backups, authentication and transaction APIs remain subsequent implementation steps.

### References

- [MongoDB Atlas free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/)
- [Mongoose connections](https://mongoosejs.com/docs/connections.html)

## Initial MongoDB schema

The Mongoose models are in `backend/src/models/`. The `db:init` command creates their MongoDB collections with strict JSON Schema validators and builds the defined indexes. Initialization is repeatable and checks existing validators. It upgrades the previous purchase validator for multi-supplier invoices and replaces the old unique purchase-credit index with the unique invoice and supplier pair index. Existing invoices remain readable. Any other unexpected validator difference requires an explicit migration. No sample or financial records are inserted.

```sh
cd backend
npm run db:init
npm test
```

Refer to [Database schema](DATABASE_SCHEMA.md) for the document fields, relationships, storage types, indexes and business decisions that remain open.

Document amounts are nonnegative, safe integer minor units. Quantities and percentages use BSON Decimal128 so fractional values are stored exactly. Transaction documents preserve the names, prices and terms used at the time of entry. Business dates and UTC creation or update timestamps are separate.

The models enforce structural constraints, including unique transaction references, pending versus confirmed returns, and payment allocation sums. MongoDB enforces field types, required fields, enum values, monetary bounds and integer precision. Cross-field validation is also performed by Mongoose. Reference existence, transactional writes, authorization, financial calculation policies, and audited correction workflows must be implemented in the feature service layer before the app is used for real business records.

## Master-data management APIs

The Express backend now provides list, retrieval, creation and partial-update endpoints for products, suppliers and drivers. The [master-data API contract](MASTER_DATA_API.md) defines the request and response fields, error codes, pagination and discount representations.

Start the local backend from its project directory:

```sh
cd backend
npm ci
npm start
```

The default address is `http://127.0.0.1:3000`, configurable through `HOST` and `PORT` in the private backend environment file. `GET /health` checks MongoDB connectivity. Credentials stay in the backend.

Routes parse and validate JSON requests before calling the corresponding service. The shared master-data service performs paginated, stable-order queries and saves partial edits using Mongoose optimistic concurrency. It serializes ObjectIds, exact percentage values and timestamps for the API response. There are no hard-delete routes. Deactivating or renaming a master record preserves its ID and all existing transaction snapshots.

The centralized error handler uses safe response codes and a generated request ID. Failure logs include the request ID, resource, method, status and error category. Request bodies, credentials and raw database errors are excluded from logging.

The backend checks can be run with:

```sh
npm run typecheck
npm test
npm run test:integration
```

The integration suite creates its own randomly named temporary database in the configured Atlas cluster and initializes its collections with the application's validators. It verifies successful CRUD operations, searches, pagination, errors, optimistic concurrency, explicit deactivation and preservation of finalized transaction snapshots. It removes the temporary database after the tests. The configured business database is not used for test writes.

Verification passed for ten automated validation tests, two Atlas integration tests and the four read-only requests (`/health`, `/products`, `/suppliers` and `/drivers`) on the configured database. All eight configured collection validators matched their definitions, and all eight collections remained empty after testing.

The APIs are deployed to Vercel for development and integration testing. Product currency changes, financial calculation policies and authentication remain subject to confirmed business requirements. The hosted endpoints must be protected before real business use.

## Product catalog, supplier and driver screens

The mobile app's current home screen is a management hub linking to three implemented master-data areas. The list and form routes live under `src/app/purchases/products/`, `src/app/purchases/suppliers/` and `src/app/sales/drivers/`. They are positioned under their planned purchase and sales domains. The full five-tab dashboard navigation will be added as its remaining features are implemented.

Each area loads real backend records, supports debounced name search, active-status filtering, server-side pagination, pull-to-refresh, creation and partial edits. Forms preserve draft values after unsuccessful requests, prevent repeated taps while saving and confirm deactivation and unsaved changes. Products expose explicit default discount modes. Rupee inputs are converted to integer paise with exact integer arithmetic, and percentage values are passed as decimal strings. The API returns stable IDs and record timestamps. No master-data edit changes an existing transaction snapshot.

The shared HTTP client in `src/services/api.ts` handles JSON responses, request timeouts, cancellation, error messages and sanitized request diagnostics. Resource-specific API modules and screen state are under `src/features/`. NativeWind provides reusable layout and theme styles. The Expo UI package provides the native status switch and discount picker. The root layout follows device appearance on mobile and synchronizes NativeWind's dark-mode class with appearance on web.

### Hosted backend connection

The mobile app is configured to use the deployed Vercel HTTPS API through `EXPO_PUBLIC_API_URL` in the ignored root `.env.local` file. This explicitly configured address takes precedence over Metro's development host, so Expo Go and locally exported release bundles connect to the hosted service without starting the local Express server. The public base URL is resolved centrally and no database credentials are placed in the app.

Copy `.env.example` to `.env.local` on a new development machine and set `EXPO_PUBLIC_API_URL` to the deployed HTTPS backend address. The app is linked to an EAS project through `app.json`, and its production environment contains the same public API variable with plain-text visibility. Cloud release builds using that environment receive the configured backend address. Reload the app after changing the local value. See the [Expo environment variables guide](https://docs.expo.dev/guides/environment-variables/) and [EAS environment variables guide](https://docs.expo.dev/eas/environment-variables/) for configuration behavior.

### Local connection

For development on a phone connected to the same trusted local network as the Mac, start the backend with its explicitly enabled LAN listener:

```sh
cd backend
npm run dev:lan
```

Start Expo from the project root in a separate terminal:

```sh
npx @expo/agent-cli start
```

When `EXPO_PUBLIC_API_URL` is empty, the development client uses Metro's host address with the default backend port `3000`. For local web development, `npm start` in `backend/` keeps the backend on loopback. The web client can connect from the configured `CORS_ORIGINS` (default `http://localhost:8081` and `http://127.0.0.1:8081`). A release build requires an explicit HTTPS backend URL. Do not expose the unauthenticated development backend to an untrusted network.

### Validation

Use `npm run test:frontend` for exact amount conversion, percentage validation and API URL tests. Backend validation and integration checks are run from the backend directory. The frontend was verified in a headless web browser against an isolated temporary Atlas database. Creation, editing, deactivation, filtering and recovery from a failed save were exercised, and the test database was removed afterward. A read-only database check confirmed the configured application's eight collections remained empty. Frontend and backend TypeScript checks, lint, automated tests and Android, iOS and web bundling passed. Native runtime testing was deferred to respect the user's instruction to keep the emulator closed.

Hosted connection verification used the frontend API modules without a device. The health endpoint confirmed Atlas connectivity, and product, supplier and driver list responses were decoded successfully. Missing-record retrieval returned the expected `404`, and invalid creation and update payloads returned `400` validation errors. No live records were created or updated. The three frontend automated tests, typecheck and lint passed. Android, iOS and web exports were also verified to contain the configured hosted URL. Native runtime testing remains deferred.

### Intermittent connection recovery

Repeated read-only checks of the hosted health, product, supplier and driver endpoints returned successful responses, with observed response times ranging from approximately 0.5 to 4.9 seconds. The intermittent phone error could not be reproduced from the development machine.

The HTTP transport in `src/services/api-request.ts` allows 15 seconds per `GET` attempt and 30 seconds for `POST`/`PATCH` write requests (to accommodate serverless cold starts and atomic multi-document transactions). It retries a `GET` once after 500 milliseconds for network errors, timeouts, or temporary HTTP statuses 408, 500, 502, 503 and 504. Cancellation stops pending retries. Other response errors are reported promptly. Create and update requests are submitted once, and their unconfirmed outcomes preserve the editor's draft and prompt the user to check saved records before editing or retrying unchanged. The client distinguishes network failures, timeouts, invalid responses and server errors, and logs the final failure's request identifier when available.

To keep `POST /purchases` fast and predictable as invoices include multiple suppliers, `savePurchase` in `backend/src/services/purchase-service.ts` checks idempotency before opening a transaction, batches supplier, product, pricing and credit-balance lookups and balance updates inside the transaction (keeping operations sequential per MongoDB session), and builds the response directly from the created documents instead of re-reading them.

Automated frontend tests simulate transient failures, retry exhaustion, validation errors, cancellation and unconfirmed saves. The live API checks use read-only requests and native runtime testing remains deferred.

### Persistent master-data list cache

Product, supplier and delivery-driver list caches (`src/features/master-data/list-cache.ts`) persist to device storage so previously loaded pages are shown immediately whenever the app reopens (stale-while-revalidate). Cached entries remain fresh for 30 seconds and stay retained across restarts (up to 32 pages per resource, LRU-evicted) so reopening the app displays the last cached list right away while refreshing from the backend in the background. If a background refresh fails, the cached list stays visible with the refresh error notice. Creating or updating a record invalidates both the in-memory and persisted cache for that resource.

Platform storage adapters live under `src/services/`:

- Native (iOS/Android): `cache-storage.ts` writes versioned JSON files atomically (temp file + overwrite move) under `Paths.document/cache` via the bundled `expo-file-system` package (no extra native dependency or dev-client rebuild required).
- Web: `cache-storage.web.ts` stores the same versioned JSON payloads in `localStorage` with SSR guards.

Hydration runs lazily on first access, validates payload shape and record schemas with each resource's decoder, safely clears corrupt storage, and treats backward clock jumps as stale.

## New purchase invoice entry

The home screen links to `/purchases/new` and purchase history. The invoice editor lets the user choose a business date, search and select an active supplier, enter an optional supplier invoice reference and add products with active supplier pricing. The product selector is paginated, supports multiple selections and prevents adding the same product twice. Each line starts with its supplier-specific purchase price, unit and explicit LESS configuration. Quantity, damage and the credit amount are entered for the current purchase. Users can edit the copied price and discount without changing catalog defaults.

The invoice draft is held in screen state. Each supplier has its own price and LESS terms for a catalog product. Existing products can be assigned from the supplier details screen. Changing suppliers clears the selected lines after confirmation. Date validation uses the India business day, and quantity validation ensures damage does not exceed delivered quantity.

The confirmed calculation applies LESS to the full delivered quantity, with nearest-paise half-up rounding. Damage credit is entered manually and is recorded separately from the current invoice amount. Existing supplier credit can be applied up to the prior balance and current net invoice amount. New damage credit becomes available when the invoice is saved and can be applied to any later invoice from the same supplier. The backend recalculates all amounts and atomically saves the invoice, credit movement, supplier balance and document number. A unique request ID prevents accidental duplicate saves and credits. Historical price, discount, quantity, and credit snapshots are retained independently of later catalog edits.

The database initialization command creates three additional collections with strict validators and indexes. Existing product and purchase validators are unchanged. Integration tests in an isolated Atlas database confirmed supplier-specific pricing, purchase totals, immediate damage credit, credit application, overdraw rejection, and repeated invoice submissions. The test database was removed afterward.

## Supplier payments and receipts

Payments are recorded independently from purchases under `/payments` in the backend and `/purchases/payments/` in the mobile app. Each receipt uses the existing `payments` collection validator without requiring a database schema migration, storing `businessDate`, `receiptNumber` (`PAY-000001` via `counters._id = "paymentReceipt"`), `idempotencyKey`, `supplierId`, `supplierName`, `currency`, `amountMinor`, `allocations`, optional `reference` and `notes`, and `status` (`recorded` or `cancelled`).

Confirmed business rules:

- One supplier per payment receipt; inactive suppliers can still be selected to settle historical unpaid balances.
- Partial payments and splitting a single payment across multiple finalized invoices for that supplier are supported.
- Strict allocation: `sum(allocations[].amountMinor)` must exactly equal `amountMinor`, and each allocation cannot exceed that supplier's remaining unpaid balance (`payableMinor − recordedPaidMinor`). Overpayments and unallocated/advance payments are rejected.
- Multi-supplier purchase invoices track each supplier's payable share independently through `purchaseCredits`.
- Mistaken payments are never deleted: `POST /payments/:id/cancel` requires a reason, flips `status` to `cancelled` using optimistic concurrency, and writes an immutable `auditLogs` entry containing the previous version and snapshot. Cancelled receipts are excluded from paid totals.
- Existing `reference` and `notes` fields capture payment mode/details (e.g., Cash, UPI/UTR, NEFT) without introducing a separate payment method schema field.

Inside `savePayment`, idempotency is checked before opening a transaction, lookups are batched sequentially inside the transaction session, and incrementing the shared `paymentReceipt` counter serializes concurrent payments so overlapping requests cannot overpay an invoice. `GET /purchases` and `GET /purchases/:id` derive `paidMinor` and `outstandingMinor` directly from `status: "recorded"` payment allocations (never duplicating a payment as a purchase). Saved receipts support print preview and PDF export.

## Purchase invoice printing and PDF export

Saved purchase invoices can be previewed, printed, and exported as PDF from `/purchases/print/[id]` (linked from both the saved invoice detail screen and the confirmation screen after saving a new purchase). Reprinting is strictly read-only: it fetches the canonical saved invoice via `GET /purchases/:id`, never creates or modifies records, and preserves the original invoice number and amounts.

### Payment receipts, driver statements and daily reports

- Payment receipt details link to `/purchases/payments/print/[id]`, which fetches the saved receipt using `GET /payments/:id`. The A4 document includes the original receipt number, payment date, supplier, payment reference, notes, allocations to purchase invoices and total paid. Cancelled receipts are labelled clearly with the reason and original amount.
- Driver details link to `/sales/dispatches/print/[id]`, which fetches the canonical dispatch using `GET /driver-sales/:id`. The A4 landscape document preserves the driver, area, dispatch number, revision, saved item prices, quantities, crate breakdowns where available, good and damaged return values, and totals. Open dispatches label returns and sales as pending. Finalized statements show actual saved return and sales values. Cancelled transactions identify their status, reason and original values.
- The receipt and dispatch previews render the same document data passed to `buildA4DocumentHtml`. Daily purchase, sales and combined reports use that renderer and their existing report tables, maintaining their distinct scope and selected business date. Payment receipts use A4 portrait. Daily reports and driver statements use A4 landscape to accommodate detailed tables.
- `A4PrintActions` provides a single print/PDF workflow with a duplicate-action guard, loading and error feedback, named PDF sharing on native platforms, and the browser print dialog on web. Export is disabled when loading or refreshing saved data fails. All documents read the locally configured business header. Individual purchases continue to offer the existing four paper presets.
- Direct ESC-POS transport remains outside this implementation. A supported printer model and connection method are required for a future native hardware integration.

### Dependencies

Added SDK 58-compatible packages via `npx @expo/agent-cli install expo-print expo-sharing` (both are included in Expo Go; no custom development build is required, and `expo-sharing` added its config plugin entry to `app.json`).

### Print sizes and layouts

Presets live in `src/features/printing/paper-sizes.ts`:

- **58 mm slip** (`thermal58`): 58 mm thermal roll width with dynamic height estimated from item, supplier, payment, and contact counts (140–1800 mm), single-column dashed receipt layout.
- **80 mm slip** (`thermal80`): 80 mm thermal roll width with dynamic height, single-column dashed receipt layout.
- **A5 sheet** (`a5`): 148 × 210 mm portrait, compact tabular invoice layout with repeating table headers (`thead { display: table-header-group; }`).
- **A4 sheet** (`a4`, default): 210 × 297 mm portrait, full tabular invoice layout with repeating table headers and page-break-safe summary cards.

Printing goes through the platform's system print dialog and PDF generation flow (not direct Bluetooth/USB ESC-POS hardware commands). Monochrome-friendly typography avoids heavy ink usage and keeps thermal receipts sharp. No GST/tax fields, statutory invoice disclosures, or signature blocks are invented.

### Business header and default size

Editable business header details (`businessName`, optional `address`, optional `phone`, and `defaultPaperSize`) are stored locally on the device under key `print-settings-v1` using the existing `cacheStorage` adapter (`expo-file-system` on iOS/Android, `localStorage` on web). Defaults fall back to `TradeLedger` and `a4`. Validation enforces non-empty business name and length limits, corrupt persisted JSON is cleared safely, and `trySavePrintSettings` reads back the persisted payload to catch silent storage write failures. The editor is accessible both from the Home screen under **Settings → Business & invoice details** (`/settings/business`, with a live header preview card) and via the **Business header** button on `/purchases/print/[id]`; both reuse the shared controls in `src/features/printing/print-settings-fields.tsx`, and the Home and Print screens reload settings on focus. The modal editor uses a cross-platform React Native `Modal` with inline paper-size chips instead of nesting `@expo/ui` `BottomSheet` and `Picker` `Host` views, which caused a native Android crash when opening the sheet.

### Platform behavior and snapshot enrichment

- **iOS/Android**: `Print.printAsync` opens native printing and `Print.printToFileAsync` creates a PDF staged in `Paths.cache` as `TradeLedger-<ref>-<size>.pdf`, then shared/saved via `Sharing.shareAsync` (`mimeType: "application/pdf"`, `UTI: "com.adobe.pdf"`). On iOS, native `margins` (in points) are passed while print CSS resets `.paper` padding to zero to avoid double margins; on Android, `@page` margins control spacing.
- **Web**: Because `expo-print`'s web implementation prints the entire host page (`window.print()`), `print-actions.ts` prints the generated invoice HTML inside an isolated hidden `<iframe>` (`srcDoc`) with `@page` sizing so only the formatted invoice prints and “Save as PDF” produces the selected paper size. Preview on web renders the exact generated HTML inside a sandboxed `<iframe sandbox="">`; preview on native renders a faithful React Native receipt/sheet preview from the same saved invoice data and formatting helpers without requiring a WebView dependency.
- **Snapshot fields**: `getPurchase` in `backend/src/services/purchase-service.ts` (and `formatPurchaseResult`) now also returns stored `currency`, `damageTotalMinor`, and per-line `less`, `damageTreatment`, `grossAmountMinor`, and `damageDeductionMinor`. The mobile decoder treats these new fields as optional so printing works immediately against the currently deployed backend and displays richer discount/damage detail once the updated backend is deployed.

Known limitations:

- Direct Bluetooth/USB ESC-POS thermal printer communication is not implemented; thermal printers must be exposed via system print drivers / PDF share apps.
- Web PDF download relies on the browser's print dialog (“Save as PDF”).
- Runtime checks on physical iOS/Android printers and simulators remain deferred until tested on a device.

## Delivery-driver dispatch, final invoice & editing (Phase 1)

Phase 1 covers normal bread/product dispatch to delivery drivers, recording unsold good returns to produce the final invoice, editing open or finalized driver invoices, and audited cancellations. Damaged bread returns returned from retailers (and handover back to suppliers for credit) are intentionally deferred to Phase 2. No MongoDB validator migration is required because Phase 1 uses the existing `driverSales` and `auditLogs` schemas.

### Backend API (`/driver-sales`)

- `GET /driver-sales`: paginated list (`page`, `limit` up to 100, optional `status`: `all | dispatched | finalized | cancelled`, `driverId`, `businessDate`), sorted newest business date first.
- `GET /driver-sales/:id`: full dispatch/invoice detail including product lines and newest-first `auditLogs` entries (`entityType: "driverSale"`).
- `POST /driver-sales`: creates an open dispatch (`status: "dispatched"`) with unique server-generated `DSP-000001` (`counters._id = "driverDispatch"`) and retry-safe `idempotencyKey`. Requires active driver and active INR products with unique `productId` per dispatch and positive Decimal128 quantities. All return/sales fields stay `null` until settlement so unreturned stock never counts as confirmed sales.
- `POST /driver-sales/:id/settle`: transitions `dispatched` → `finalized` inside a transaction with optimistic concurrency (`version === __v`). Requires explicit `returnedQuantity` (including `"0"`) for every product line, rejects `returnedQuantity > dispatchedQuantity`, computes `soldQuantity`, `returnAmountMinor`, `netSalesAmountMinor` (`grossAmountMinor - returnAmountMinor` so totals always reconcile under rounding), and sets invoice totals.
- `PATCH /driver-sales/:id`: edits either a `dispatched` or `finalized` invoice inside a transaction with optimistic concurrency (`version === __v`). Preserves historical driver/product name and unit snapshots when unchanged (even if later renamed or deactivated), validates active status only when switching drivers or adding new products, requires a `reason` when editing a `finalized` invoice (optional note for open dispatches), recalculates all amounts server-side, and records an immutable `auditLogs` entry (`action: "corrected"`, `previousVersion`, `previousSnapshot`).
- `POST /driver-sales/:id/cancel`: requires a `reason`, flips `status` to `"cancelled"` (never hard-deletes), and writes an immutable `auditLogs` entry (`action: "cancelled"`).

### Mobile screens

Routes under `src/app/sales/dispatches/` (linked from the Home screen **Driver dispatches** card):

- `index.tsx`: list with status filter tabs (`All`, `Pending`, `Finalized`, `Cancelled`), pull-to-refresh, pagination, and **New dispatch** action.
- `new.tsx`: create dispatch form with `BusinessDateField`, searchable active driver picker, multi-select catalog product picker (`defaultSalePriceMinor` prefilled and editable per dispatch), live gross preview, review screen, and save confirmation.
- `[id].tsx`: open dispatch settlement form (blank return fields requiring explicit `0`, plus an **All sold (0)** shortcut, live net-sales preview, and **Finalize invoice**), finalized invoice breakdown, **Edit invoice** action, audit history list, and reason-required cancellation form.
- `edit/[id].tsx`: reuses `DispatchFormScreen` in edit mode for both open dispatches and finalized invoices (showing return quantity fields and a required edit reason when finalized).

Known limitations:

- Damaged bread returns from retailers and supplier handover credits are deferred to Phase 2.
- PDF printing for driver dispatches/invoices is not yet wired into this phase.
- Runtime checks on physical devices/simulators remain deferred until tested on a device.

## Crate packaging for products and purchases

Products can now be configured with `unit: "crate"` and a positive integer `piecesPerCrate` (for example, `1 crate = 12 pcs`), alongside `Pieces` (`unit: "piece"`) and `Other` (custom unit strings such as `box` or `packet`).

### Rules & storage

- Prices (`defaultPurchasePriceMinor`, `defaultSalePriceMinor`, `supplierProducts.purchasePriceMinor`, and purchase line `unitPriceMinor`) remain **per piece**, matching the Bill of Supply format (`No of Pkgs × Pcs per Pkgs = Quantity`, `Quantity × Rate/Unit = Gross Amount`).
- In purchases, crate products accept whole `crateCount` (>= 0) plus optional whole `loosePieces` (>= 0), requiring at least 1 total piece.
- `damagedQuantity` is always entered and validated in **pieces** (`damagedQuantity <= totalPieces`).
- The backend reads `product.piecesPerCrate` authoritatively inside the purchase transaction, computes `quantity = crateCount × piecesPerCrate + loosePieces` with `BigInt`, rejects mismatched client-supplied `quantity`, calculates line amounts using total pieces, and snapshots `piecesPerCrate`, `crateCount`, and `loosePieces` onto `purchases.items`. Subsequent edits to `product.piecesPerCrate` do not alter saved invoices.
- Non-crate products and existing idempotency fingerprints remain unchanged.
- `initializeDatabaseSchema()` supports upgrading existing `products` and `purchases` JSON Schema validators via `collMod`. Run `cd backend && npm run db:init` before deploying against an existing live database.

### Scope & known limitations

- Crate entry applies to **purchases only** in this step; driver dispatches and sales remain unchanged until requested.
- A4 printed sheets display `Pkgs`, `Pcs/Pkg`, `Qty (Pcs)`, and `Rate/Unit` columns when any line in a supplier block uses crates. A5 sheets and thermal slips display the inline breakdown (for example, `28 pcs (2 crates × 12 + 4 pcs)`) and `dmg` in `pcs`.
- Live Atlas schema migration (`npm run db:init`) and backend redeployment must be run explicitly before saving crate fields in production.

## UI design refinement (`docs/SKILL.md`)

Applied the five coordinated refinement principles across shared tokens, UI primitives, Home, list screens, document details, forms, and print settings:

- **Visual hierarchy**: Simplified the Home hub to a single dominant emerald hero card, removed competing violet/magenta and sky gradient slabs, removed redundant decorative badges (`Invoices`, `Receipts`), dropped the miniature fake bar-chart graphic, grouped core modules and directories inside hairline-divided panels, and removed double-nested search field wrappers on list/picker screens.
- **8-point spacing grid**: Updated `spacing` in `src/theme/tokens.ts` to `{ xs: 4, sm: 8, md: 16, lg: 24, xl: 32, 2xl: 40, 3xl: 48, 4xl: 64, 5xl: 80 }` and snapped off-grid gaps/padding (`gap-0.5`, `gap-1.5`, `gap-3`, `gap-5`, `p-5`, `px-5`, `px-3.5`, `py-2.5`) across app screens and shared components to the 8pt rhythm (4pt for compact optical adjustments). Added `sm:px-6` horizontal breathing room on wider viewports.
- **Compact 4-role type scale**: Added `src/theme/type-scale.json` shared between `tailwind.config.js` (`text-meta`, `text-body`, `text-heading`, `text-metric`) and `src/theme/tokens.ts` (`13/18`, `16/24`, `20/26`, `40/46`), replacing ad-hoc `text-[10px]`, `text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`, and `text-[32px]` across screen UI (paper invoice HTML/previews remain unchanged so printed documents keep true print typography).
- **Layered glass**: Added `src/components/ui/glass-surface.tsx` (native `GlassView` from `expo-glass-effect` on iOS 26+ when `isLiquidGlassAvailable()` and `isGlassEffectAPIAvailable()` are true and Reduce Transparency is off; CSS `backdrop-filter` `.glass-surface`/`.glass-bar` with opaque fallbacks and `prefers-reduced-transparency` handling in `src/global.css` on web; nearly opaque fallback with subtle border/shadow on Android/older iOS) and applied it to `BottomActionBar` and the Home quick-action Bento cards while keeping dense lists and forms opaque for legibility.
- **Ambient light**: Added `src/components/ui/ambient-backdrop.tsx` using restrained top-edge radial gradients (`colors.ambient`) derived from the emerald and slate-blue palette on Home and hero-led detail screens, softened gradient card shadows, and replaced hard white circles in hero cards with diffused radial specular washes.

Note: `SKILL.md`, `design.md`, and `agent.md` were moved from `src/app/` into `docs/` (`docs/SKILL.md`, `docs/design.md`, `docs/agent.md`) so `src/app/` holds only Expo Router route files.

## Daily dashboard, five-tab navigation, and Zustand state

Replaced the static Home hub (`src/app/index.tsx`) with a five-tab Expo Router layout and a live daily business dashboard backed by `GET /reports/daily` (with a live client-side fallback for older deployed backends) and a minimal Zustand store.

### Navigation layout

- `src/app/_layout.tsx` hosts the root `<Stack>` with `<Stack.Screen name="(tabs)" options={{ headerShown: false }} />` and retains every existing detail/form route URL (`/purchases/*`, `/sales/*`, `/settings/business`) unchanged so existing links and deep links stay intact.
- `src/app/(tabs)/_layout.tsx` uses SDK 58's stable `NativeTabs` from `expo-router/native-tabs` with five static triggers (`Home`, `Purchases`, `Sales`, `Analytics`, `Settings`) and paired SF Symbol (`sf`) + Material Symbol (`md`) icons.
- `src/app/(tabs)/_layout.web.tsx` renders a palette-aware bottom `<Tabs>` navigator on web (`expo-router/tabs`) instead of the default fixed floating top menu.
- Each tab group (`(home)`, `(purchases)`, `(sales)`, `(analytics)`, `(settings)`) wraps its root screen in a nested `<Stack>` for native headers. Pushing any workflow or detail route covers the tab bar so sticky `BottomActionBar` controls remain unobstructed.
- Shared `GroupedNavRow` / `GroupedNavCard` primitives live in `src/components/ui/grouped-nav-row.tsx`. The **Settings** tab exposes business printing settings and master-data shortcuts only (no placeholder auth/logout actions). The **Analytics** tab renders the live Combined Daily Report for the shared selected business date (no fake charts or demo data).

### Shared client state (`zustand`)

- Installed `zustand` via `npx @expo/agent-cli install zustand` (pure JavaScript, zero native code, Expo Go compatible).
- `src/stores/ledger-store.ts` holds only client-side coordination state: `selectedBusinessDate` (defaults to `Asia/Kolkata` today, shared between Home and Analytics) and `reportRevision` (incremented after successful purchase, payment, and driver-sale writes so summaries refresh promptly). Canonical server records are never duplicated in Zustand.
- Added pure UTC calendar stepping `shiftBusinessDate(value, deltaDays)` in `src/features/purchases/business-date.ts`.

### Daily report API (`GET /reports/daily`)

- Added `backend/src/utils/daily-report.ts` (pure aggregation and query validation), `backend/src/services/report-service.ts` (canonical queries across `purchases`, `purchaseCredits`, `payments`, and `driverSales`), and `backend/src/routes/report-routes.ts` mounted at `/reports` in `backend/src/app.ts`.
- Enforced financial rules:
  - Finalized purchases only (draft/cancelled excluded and counted separately); `damageTotalMinor` (immediate deduction) and `damageCreditEarnedMinor` (carried forward via `purchaseCredits`) are reported separately without double deduction.
  - Payments aggregated strictly by `Payment.businessDate` (`status: "recorded"`), separate from purchase totals; allocations paid against the date's finalized bills are shown inside the Purchases card.
  - Finalized sales (`status: "finalized"`) and pending dispatch value (`status: "dispatched"`) are never merged; cancelled trips are excluded.
  - Quantities are summed with exact `BigInt` decimal arithmetic per normalized unit (never combining incompatible units).
  - Driver-wise summaries group strictly by `driverId`, keeping the latest `driverName` snapshot on that date.
  - `salesMinusPurchasesMinor` is explicitly labeled **Sales minus purchases (not profit)**.
  - Mixed currencies and overpaid invoice anomalies throw rather than silently summing or clamping.
- `src/features/dashboard/report-api.ts` calls `GET /reports/daily?businessDate=...`. If the deployed backend returns `404` (endpoint not deployed yet), it falls back to aggregating live `/purchases` + `/purchases/:id`, `/payments?businessDate=...`, and `/driver-sales?businessDate=...` + `/driver-sales/:id` with bounded pagination (5 pages × 100) and concurrency (4). Partial scans or missing legacy purchase breakdowns display explicit warning notices.

### Known limitations & follow-up

- `GET /reports/daily` (plus `/reports/purchases`, `/reports/sales`, and `/analytics`) is deployed to Vercel at `https://trade-ledger-backend-tau.vercel.app` (verified live on 2026-12-31 with `GET /health`, `GET /reports/daily`, invalid-date `400` check, and `GET /analytics`). Added root `.vercelignore` so CLI deployments exclude local `.env` files and `atlas-credentials.env`.
- New query performance indexes defined in `backend/src/models/` have not been built on the live database yet (`autoIndex: false`); run `cd backend && npm run db:init` explicitly when ready.
- Date-range historical analytics, product-wise breakdowns and independent daily PDF exports are implemented in the reporting phase below.
- Native iOS/Android runtime verification (tab bar, compact date picker, pull-to-refresh) remains pending until tested on a simulator or physical device.

## Daily reports and historical analytics

The Analytics tab provides date-range trends and detailed breakdowns. Daily reports are accessible from Home, Analytics, Purchases and Sales. Each report shares the business date stored in the ledger, supports drill-down to saved purchases, receipts and dispatch invoices, and offers independent A4 print and PDF sharing.

### Read-only API contract

All responses use the existing `{ data: ... }` envelope and error format.

| Endpoint | Query | Data |
| --- | --- | --- |
| `GET /reports/purchases` | `businessDate` | Purchase totals, supplier and product breakdowns, finalized invoices and payment receipts |
| `GET /reports/sales` | `businessDate` | Settled sales, pending dispatches, driver and product breakdowns, dispatch line snapshots |
| `GET /reports/daily` | `businessDate` | Combined summary and both sets of breakdowns and records |
| `GET /analytics` | `startDate`, `endDate` | Period summary, inclusive daily trend, product/supplier/driver breakdowns |

Daily dates default to the current Asia/Kolkata business date. Both range boundaries are required in `YYYY-MM-DD` format, up to 366 inclusive days. Invalid or reversed dates and unexpected query keys receive HTTP 400. Every day in the range is returned, including zero-activity days. The daily response retains the dashboard's original `purchases`, `payments`, `sales`, `drivers`, and `salesMinusPurchasesMinor` fields.

Reports load dated canonical records and batch purchase-credit and payment-allocation queries by purchase ID. The existing invoice and dispatch serialization logic provides historical names, prices and line amounts. Analytics groups products and drivers by stable ID and compatible unit, with crate-packaged purchase quantities expressed in pieces. Return rate is rounded to two decimal places from finalized good and damaged returns divided by dispatched quantities, with `null` for a zero denominator. Good and damaged return quantities and amounts are displayed separately, and dispatched crate packaging is expressed in pieces. Pending quantities and values have separate fields. Outstanding balances are current balances of finalized invoices issued within the selected date range, including recorded allocations made after the range ends. Payments on the trend follow receipt dates independently of invoice dates. No report writes to the database.

The mobile UI has date presets, native date inputs, range validation, accessible grouped daily bars, horizontally scrollable tables with progressive row display and product/driver breakdown searches. The PDF generator uses the same table values as the screen and escapes every dynamic string. The existing print actions supply native print/share and web printing. Detailed reports and analytics require the updated backend to be deployed, and report data is fetched on focus, on refresh and after transaction writes.

## Driver sales Phase 2, dispatch crates, purchase filters & audited purchase edits

- **Driver sales Phase 2 (`/damage-handovers` & `/driver-sales`)**:
  - `driverSales.items` supports nullable `damagedQuantity` and `damageReturnAmountMinor`, with `damageReturnTotalMinor` on the invoice. Settlement accepts optional `damagedQuantity` (default `"0"` for backward compatibility) and enforces `returned + damaged + sold === dispatched` and `returnAmount + damageReturnAmount + netSalesAmount === grossAmount` using exact `BigInt` arithmetic.
  - Added the `damageHandovers` collection (`HND-000001` via `counters._id = "damageHandover"`), `GET /damage-handovers/pending`, `GET /damage-handovers`, `GET /damage-handovers/:id`, `POST /damage-handovers`, and `POST /damage-handovers/:id/cancel`. Recording atomically credits `supplierCreditBalances` and prevents over-handover across finalized dispatches. Cancelling checks that granted credit has not been spent, reverses `supplierCreditBalances`, writes an `auditLogs` entry (`entityType: "damageHandover"`), and frees the damaged quantities. Dispatch cancellation and reducing `damagedQuantity` below already-handed-over quantities are blocked with `409 CONFLICT`.
  - Mobile routes under `src/app/sales/damage-handovers/` (`index.tsx`, `new.tsx`, `[id].tsx`), linked from the Sales tab and finalized dispatch detail screens.
- **Crate packaging for driver dispatches**:
  - `driverSales.items` now stores nullable `piecesPerCrate`, `crateCount`, and `loosePieces` snapshots alongside `dispatchedQuantity` (total pieces) with per-piece `saleUnitPriceMinor`. The backend computes and validates total pieces authoritatively using `BigInt` inside the transaction and normalizes crate dispatch quantities to `"piece"` in daily reports and analytics.
  - `DispatchFormScreen` and `src/app/sales/dispatches/[id].tsx` display crate/loose-piece inputs and `formatCrateBreakdown` summaries.
- **Purchase history filters (`GET /purchases` & `src/app/purchases/history.tsx`)**:
  - `parsePurchaseListOptions` supports `status`, `businessDate` or `startDate`/`endDate`, `supplierId`, `productId`, and `invoiceNumber` (matching system, invoice-level, and supplier-level references), combining multiple `$or` clauses via `$and`.
  - Mobile `history.tsx` provides status tabs (`All`, `Finalized`, `Cancelled`), debounced invoice search, removable active filter chips, and a cross-platform `Modal` filter sheet with date presets and supplier/product `CatalogPicker` screens (`status="all"`).
- **Purchase edits & audited cancellation (`PATCH /purchases/:id` & `POST /purchases/:id/cancel`)**:
  - Both routes execute inside MongoDB transactions with optimistic concurrency (`__v`), snapshot previous `purchase` and `purchaseCredits` documents into `auditLogs`, preserve historical supplier/product/crate snapshots for unchanged lines, reject removal or payable reduction below recorded payment allocations (`409 CONFLICT`), block cancellation when recorded payments exist (`409 CONFLICT`), and verify supplier credit balances never go negative if earned damage credit was already spent.
  - Mobile `PurchaseInvoiceScreen` supports `mode="edit"` via `src/app/purchases/edit/[id].tsx`; `src/app/purchases/invoice/[id].tsx` exposes **Edit invoice**, **Cancel invoice**, cancelled banner, and **Edit & cancellation history**.
- **Rollout note**: Run `cd backend && npm run db:init` (which upgrades `driverSales`, `auditLogs`, and `purchases` indexes and creates `damageHandovers`) and redeploy the backend before using these features against the live Atlas database.

Verification covers exact return-rate rounding and zero denominators, date boundaries and inactive dates, supplier credit and payment allocation reconciliation, settled versus cancelled/pending dispatches, successful report route responses, and escaped print HTML. The payments and driver-sales integration suites use separate temporary Atlas databases and remove them after testing. Mobile and backend type checks, mobile lint and automated tests pass. The Android bundle and initial runtime smoke check pass, and the iOS bundle compiles. The route-specific Android screenshot check is pending because the dedicated emulator failed to install Expo Go. iOS simulator testing requires Xcode simulator tooling. Native report PDF layout remains unverified on-device.
