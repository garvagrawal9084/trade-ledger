# Daily dashboard & five-tab navigation

## Five-tab Expo Router architecture

Route groups in parentheses — like `(tabs)` and `(home)` — organize layouts without changing the URL path. That lets TradeLedger keep every existing detail/form URL unchanged (`/purchases/new`, `/purchases/invoice/[id]`, `/sales/dispatches/[id]`, `/settings/business`, etc.) while presenting five bottom tabs:

```text
src/app/
├── _layout.tsx                  # Root Stack wrapping (tabs) and full-screen detail/form routes
└── (tabs)/
    ├── _layout.tsx              # NativeTabs (iOS Liquid Glass + Android Material 3)
    ├── _layout.web.tsx          # Bottom Tabs on web
    ├── (home)/                  # `/` -> Daily dashboard
    ├── (purchases)/             # `/purchases` -> Purchase workflows & catalog
    ├── (sales)/                 # `/sales` -> Dispatches, drivers & areas
    ├── (analytics)/             # `/analytics` -> Historical analytics and daily report links
    └── (settings)/              # `/settings` -> Business header & master-data shortcuts
```

Because `NativeTabs` does not draw a screen header, each tab group nests a `<Stack>` layout for its title. Opening any form or invoice pushes onto the root `<Stack>` over the tab bar so sticky bottom action bars never fight tab navigation.

## Native vs web tab bars

- **iOS & Android (`_layout.tsx`)**: Uses `NativeTabs` from `expo-router/native-tabs` (SDK 58 stable export) with paired SF Symbols (`sf`) and Material Symbols (`md`).
- **Web (`_layout.web.tsx`)**: Uses `Tabs` from `expo-router/tabs` so web displays a clean bottom navigation bar matching the app's light/dark palette instead of the default fixed floating top menu.

## Daily report endpoint and financial accuracy rules

`GET /reports/daily?businessDate=YYYY-MM-DD` computes a day's summary directly from canonical MongoDB documents (`purchases`, `purchaseCredits`, `payments`, and `driverSales`). Pure aggregation logic lives in `backend/src/utils/daily-report.ts` so it can be unit-tested without a live database.

Key financial rules enforced in both the backend endpoint and the mobile fallback:

- **Damage credits vs net purchases**: Under the supplier-credit policy, `damageTotalMinor` is `0` while manually entered damage credits are tracked in `purchaseCredits.earnedMinor` (carried forward to future invoices). They are never deducted twice from `netTotalMinor`.
- **Payments by payment date**: Recorded payment receipts are aggregated by `Payment.businessDate` separately from purchases, so paying an older invoice never counts as a second purchase.
- **Paid/outstanding against the day's invoices**: Reported inside the Purchases card by summing recorded payment allocations pointing to that day's finalized purchases.
- **Pending dispatch value vs finalized net sales**: Dispatches with `status: "dispatched"` have unconfirmed returns (`null`). They are shown separately as **Pending dispatch value** and excluded from finalized sales.
- **Driver-wise summary**: Grouped by stable `driverId` (never `driverName`), displaying the latest name snapshot on that date.
- **Unit-safe quantities**: Quantities are added using exact `BigInt` decimal arithmetic within matching normalized units (never adding crates and pieces together).
- **Sales minus purchases**: Explicitly labeled **not profit**, since profit requires COGS, inventory valuation, and expenses.

## Client 404 fallback

If the app talks to an older deployed backend that does not yet expose `GET /reports/daily`, `src/features/dashboard/report-api.ts` detects the `404` and aggregates live data from `/purchases`, `/purchases/:id`, `/payments?businessDate=...`, and `/driver-sales?businessDate=...` using bounded pagination and concurrency. If the pagination scan limit is hit or an older invoice lacks `grossTotalMinor`/`discountTotalMinor`, the UI shows an explicit notice rather than silently displaying incomplete numbers as zero.
