import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import { errorMessage } from "@/services/api";
import type { MasterDataApi, MasterRecord, Page, StatusFilter } from "./api";

type State<T> =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; key: string; page: Page<T> };

export function useMasterList<T extends MasterRecord, Input>(api: MasterDataApi<T, Input>) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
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
    setState(previous => previous.kind === "ready" && previous.key.startsWith(`${queryKey}:`)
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
        setState({ kind: "ready", key, page: result });
      })
      .catch(error => {
        if (!controller.signal.aborted) setState({ kind: "error", message: errorMessage(error) });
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
    changeStatus("all");
  }

  return {
    search, setSearch, status, changeStatus, state, refreshing, page, setPage, resetFilters,
    refresh: () => setReloadVersion(value => value + 1),
  };
}
