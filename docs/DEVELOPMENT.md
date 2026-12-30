# Development

## Styling foundation

The mobile app uses NativeWind v4 with Tailwind CSS v3 for utility-based styling across Android, iOS and web. The stable NativeWind 4.2.7 release is used with Expo SDK 58 and the project's existing versions of Reanimated, Worklets and Safe Area Context.

Configuration lives in the project root:

- `tailwind.config.js` scans the `src/` directory and loads the NativeWind preset. Add shared design tokens to its theme as the application grows.
- `babel.config.js` enables the NativeWind JSX transform while retaining the Expo Babel preset.
- `metro.config.js` connects NativeWind to the Expo bundler and the shared `src/global.css` stylesheet.
- `nativewind-env.d.ts` references Expo's CSS declarations and NativeWind's `className` types so typechecking works before the development server generates its own declarations.

TypeScript excludes the archived `example/` starter directory, which has been retained for reference and is outside the active app.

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
