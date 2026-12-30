import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import { errorMessage } from "@/services/api";
import type { MasterDataApi, MasterRecord, Page, StatusFilter } from "./api";

type ListApi<T extends MasterRecord> = Pick<MasterDataApi<T, never>, "list">;

type State<T extends MasterRecord> =
  | { kind: "loading" }
  | { kind: "error"; api: ListApi<T>; message: string }
  | { kind: "ready"; api: ListApi<T>; key: string; page: Page<T> };

export function useMasterList<T extends MasterRecord>(api: ListApi<T>, initialStatus: StatusFilter = "all") {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [page, setPage] = useState(1);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [state, setState] = useState<State<T>>({ kind: "loading" });

  useEffect(() => {
    const timeout = setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timeout);
  }, [search]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const queryKey = JSON.stringify({ query, status, page });
    const key = `${queryKey}:${reloadVersion}`;
    setState(previous => previous.kind === "ready" && previous.api === api && previous.key.startsWith(`${queryKey}:`)
      ? previous : { kind: "loading" });
    setRefreshing(true);

    api.list({ search: query, status, page, limit: 20 }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, result.pagination.totalPages);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setState({ kind: "ready", api, key, page: result });
      })
      .catch(error => {
        if (!controller.signal.aborted) setState({ kind: "error", api, message: errorMessage(error) });
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  }, [api, query, status, page, reloadVersion]));

  function changeStatus(value: StatusFilter) {
    setStatus(value);
    setPage(1);
  }

  function resetFilters() {
    setSearch("");
    setQuery("");
    changeStatus(initialStatus);
  }

  const currentState: State<T> = state.kind === "loading" || state.api === api ? state : { kind: "loading" };

  return {
    search, setSearch, status, changeStatus, state: currentState, refreshing, page, setPage, resetFilters,
    refresh: () => setReloadVersion(value => value + 1),
  };
}
