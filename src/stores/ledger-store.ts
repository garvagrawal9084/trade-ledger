import {
  currentBusinessDate,
  isBusinessDate,
  shiftBusinessDate,
} from "../features/purchases/business-date";
import { createLedgerStore } from "./ledger-store-factory";

export type { LedgerStoreState } from "./ledger-store-factory";

/**
 * Shared client-only ledger state (never stores canonical server records).
 */
export const useLedgerStore = createLedgerStore({
  currentBusinessDate,
  isBusinessDate,
  shiftBusinessDate,
});
