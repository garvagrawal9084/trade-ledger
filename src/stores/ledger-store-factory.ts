import { create } from "zustand";

export type LedgerStoreState = {
  /** Shared YYYY-MM-DD business date viewed across Home and Analytics. */
  selectedBusinessDate: string;
  /** Incremented after transaction writes so daily summaries reload promptly. */
  reportRevision: number;
  setBusinessDate: (date: string) => void;
  stepBusinessDate: (deltaDays: number) => void;
  resetToToday: () => void;
  markReportsDirty: () => void;
};

type DateHelpers = {
  currentBusinessDate: () => string;
  isBusinessDate: (value: string) => boolean;
  shiftBusinessDate: (value: string, deltaDays: number) => string;
};

export function createLedgerStore(helpers: DateHelpers) {
  return create<LedgerStoreState>((set) => ({
    selectedBusinessDate: helpers.currentBusinessDate(),
    reportRevision: 0,
    setBusinessDate: (date) => {
      if (!helpers.isBusinessDate(date)) return;
      set({ selectedBusinessDate: date });
    },
    stepBusinessDate: (deltaDays) =>
      set((state) => ({
        selectedBusinessDate: helpers.shiftBusinessDate(state.selectedBusinessDate, deltaDays),
      })),
    resetToToday: () => set({ selectedBusinessDate: helpers.currentBusinessDate() }),
    markReportsDirty: () =>
      set((state) => ({ reportRevision: state.reportRevision + 1 })),
  }));
}
