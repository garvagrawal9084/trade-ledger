import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";
import { errorMessage } from "@/services/api";
import type { ListOptions, MasterListApi, MasterRecord, Page, StatusFilter } from "./api";

const subscribeToNothing = () => () => {};
const zeroRevision = () => 0;

type State<T extends MasterRecord> =
  | { kind: "loading" }
  | { kind: "error"; api: MasterListApi<T>; key: string; revision: number; message: string }
  | { kind: "ready"; api: MasterListApi<T>; key: string; revision: number; page: Page<T>; refreshError?: string };

export function useMasterList<T extends MasterRecord>(api: MasterListApi<T>, initialStatus: StatusFilter = "all") {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [page, setPage] = useState(1);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [state, setState] = useState<State<T>>({ kind: "loading" });
  const handledReloadVersion = useRef(0);
  const options = useMemo<ListOptions>(() => ({ search: query, status, page, limit: 20 }), [query, status, page]);
  const key = JSON.stringify(options);
  const revision = useSyncExternalStore(
    api.listCache?.subscribe ?? subscribeToNothing,
    api.listCache?.getRevision ?? zeroRevision,
    api.listCache?.getRevision ?? zeroRevision,
  );

  useEffect(() => {
    const timeout = setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timeout);
  }, [search]);

  useFocusEffect(useCallback(() => {
    const cached = api.listCache?.get(options);
    const forced = handledReloadVersion.current !== reloadVersion;
    handledReloadVersion.current = reloadVersion;

    if (cached) {
      const lastPage = Math.max(1, cached.page.pagination.totalPages);
      if (page > lastPage && cached.fresh && !forced) {
        setPage(lastPage);
        setRefreshing(false);
        return;
      }
      setState({ kind: "ready", api, key, revision, page: cached.page });
      if (cached.fresh && !forced) {
        setRefreshing(false);
        return;
      }
    } else {
      setState(previous => !api.listCache && previous.kind === "ready" && previous.api === api && previous.key === key
        ? previous : { kind: "loading" });
    }

    const controller = new AbortController();
    setRefreshing(true);

    api.list(options, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, result.pagination.totalPages);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setState({ kind: "ready", api, key, revision, page: result });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        const message = errorMessage(error);
        const previous = api.listCache?.get(options);
        setState(previous
          ? { kind: "ready", api, key, revision, page: previous.page, refreshError: message }
          : { kind: "error", api, key, revision, message });
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  }, [api, key, options, page, revision, reloadVersion]));

  function changeStatus(value: StatusFilter) {
    setStatus(value);
    setPage(1);
  }

  function resetFilters() {
    setSearch("");
    setQuery("");
    changeStatus(initialStatus);
  }

  const cached = api.listCache?.get(options);
  const currentState: State<T> = state.kind !== "loading" && state.api === api && state.key === key && state.revision === revision
    ? state : cached ? { kind: "ready", api, key, revision, page: cached.page } : { kind: "loading" };

  return {
    search, setSearch, status, changeStatus, state: currentState, refreshing, page, setPage, resetFilters,
    refreshError: currentState.kind === "ready" ? currentState.refreshError : undefined,
    refresh: () => setReloadVersion(value => value + 1),
  };
}
