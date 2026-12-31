# Zustand (shared client state)

Zustand is a small, hook-based state management library for React. It stores client-side state in a module outside the component tree and lets any screen subscribe to just the slice it reads.

## Why TradeLedger uses it

With a five-tab app, the user may pick a historical business date on the **Home** dashboard and switch to the **Analytics** tab expecting to inspect the same day. After saving a purchase invoice, payment receipt, or driver dispatch settlement, daily summaries should also know to refresh right away.

Zustand solves this cleanly without wrapping the app in deeply nested React contexts:

- **What belongs in Zustand**: `selectedBusinessDate` (shared across Home and Analytics) and `reportRevision` (an integer incremented after successful transaction writes).
- **What stays out of Zustand**: Canonical backend records (invoices, payments, dispatches, products). Those always come from the REST API on focus/refresh so screens never show stale financial data as truth. Temporary form fields stay in local React state.

## Implementation in this codebase

The store lives at `src/stores/ledger-store.ts`:

```ts
export const useLedgerStore = create<LedgerStoreState>((set) => ({
  selectedBusinessDate: currentBusinessDate(),
  reportRevision: 0,
  setBusinessDate: (date) => {
    if (!isBusinessDate(date)) return;
    set({ selectedBusinessDate: date });
  },
  stepBusinessDate: (deltaDays) =>
    set((state) => ({
      selectedBusinessDate: shiftBusinessDate(state.selectedBusinessDate, deltaDays),
    })),
  resetToToday: () => set({ selectedBusinessDate: currentBusinessDate() }),
  markReportsDirty: () =>
    set((state) => ({ reportRevision: state.reportRevision + 1 })),
}));
```

## Reading and updating state

Screens subscribe with narrow selector functions so they only re-render when the field they read changes:

```ts
const selectedDate = useLedgerStore((state) => state.selectedBusinessDate);
const setBusinessDate = useLedgerStore((state) => state.setBusinessDate);
```

Non-UI callbacks (such as right after `createPurchase`, `createPayment`, `cancelPayment`, `createDriverSale`, `editDriverSale`, `settleDriverSale`, or `cancelDriverSale` succeeds) call the action imperatively without subscribing the form to store changes:

```ts
useLedgerStore.getState().markReportsDirty();
```

## Further reading

- [Zustand documentation](https://zustand.docs.pmnd.rs/)
