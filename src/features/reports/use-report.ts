import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";

export function useReport<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const revision = useLedgerStore(state => state.reportRevision);
  const [reload, setReload] = useState(0);
  const requestVersion = `${revision}:${reload}`;
  const [state, setState] = useState<{ key: string; requestVersion: string; data?: T; error?: string; loading: boolean }>({ key, requestVersion, loading: true });
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setState(previous => ({ key, requestVersion, data: previous.key === key ? previous.data : undefined, loading: true }));
    load(controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ key, requestVersion, data, loading: false });
    }).catch(error => {
      if (!controller.signal.aborted) setState(previous => ({ ...previous, key, requestVersion, error: errorMessage(error), loading: false }));
    });
    return () => controller.abort();
  }, [key, load, requestVersion]));
  const current = state.key === key ? state : undefined;
  return { data: current?.data, error: current?.error, loading: current?.requestVersion !== requestVersion || current.loading, refresh: () => {
    invalidateScreenReads();
    setReload(value => value + 1);
  } };
}
