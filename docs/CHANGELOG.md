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

### Fixed

- TypeScript no longer checks the archived starter example against the active app's source aliases.
- Temporary network and service failures now trigger a single retry of read-only API requests. Request timeouts have a separate error message, and uncertain saves preserve draft values.
