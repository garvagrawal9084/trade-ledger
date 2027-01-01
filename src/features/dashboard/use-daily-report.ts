import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import type { DailyReportResult } from "./daily-report";
import { getDailyReport } from "./report-api";

type Snapshot = {
  businessDate: string;
  revision: string;
  data: DailyReportResult;
};

export function useDailyReport() {
  const selectedDate = useLedgerStore((state) => state.selectedBusinessDate);
  const reportRevision = useLedgerStore((state) => state.reportRevision);
  const [reload, setReload] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [errorState, setErrorState] = useState<{ businessDate: string; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const revision = `${reportRevision}:${reload}`;

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      setLoading(true);
      getDailyReport(selectedDate, controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          setSnapshot({ businessDate: selectedDate, revision, data });
          setErrorState(null);
        })
        .catch((failure) => {
          if (controller.signal.aborted) return;
          setErrorState({ businessDate: selectedDate, message: errorMessage(failure) });
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
      return () => controller.abort();
    }, [selectedDate, revision]),
  );

  // Never show numbers from a previously selected business date.
  const current = snapshot?.businessDate === selectedDate ? snapshot.data : null;
  const error = errorState?.businessDate === selectedDate ? errorState.message : null;
  const refreshing = loading && current !== null;
  const initialLoading = loading && current === null;

  const refresh = useCallback(() => {
    invalidateScreenReads();
    setReload((value) => value + 1);
  }, []);

  return {
    selectedDate,
    data: current,
    report: current?.report ?? null,
    initialLoading,
    refreshing,
    error,
    refresh,
  };
}
