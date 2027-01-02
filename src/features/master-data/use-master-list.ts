import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";
import { errorMessage } from "@/services/api";
import { catalogPollMs } from "./catalog-cache";
import type { ListOptions, MasterListApi, MasterRecord, Page, StatusFilter } from "./api";

const subscribeToNothing = () => () => {};
const zeroRevision = () => 0;

type State<T extends MasterRecord> =
  | { kind: "loading" }
  | { kind: "error"; api: MasterListApi<T>; key: string; revision: number; message: string }
  | { kind: "ready"; api: MasterListApi<T>; key: string; revision: number; page: Page<T>; refreshError?: string };

export function useMasterList<T extends MasterRecord>(api: MasterListApi<T>, initialStatus: StatusFilter = "all") {
  const [search, setSearchValue] = useState("");
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState({ manual: 0, periodic: 0 });
  const [refreshing, setRefreshing] = useState(false);
  const [state, setState] = useState<State<T>>({ kind: "loading" });
  const handledReloadVersion = useRef(0);
  const options = useMemo<ListOptions>(() => ({ search, status, page, limit: 20 }), [search, status, page]);
  const key = JSON.stringify(options);
  const revision = useSyncExternalStore(
    api.listCache?.subscribe ?? subscribeToNothing,
    api.listCache?.getRevision ?? zeroRevision,
    api.listCache?.getRevision ?? zeroRevision,
  );

  // The focused screen periodically checks freshness; the cache itself decides
  // whether a network request is needed. No polling runs while the picker is closed.
  useFocusEffect(useCallback(() => {
    const timer = setInterval(() => {
      if (api.listCache && !api.listCache.get(options)?.fresh) setReload(value => ({ ...value, periodic: value.periodic + 1 }));
    }, catalogPollMs);
    return () => clearInterval(timer);
  }, [api, options]));

  useFocusEffect(useCallback(() => {
    const cached = api.listCache?.get(options);
    const forced = handledReloadVersion.current !== reload.manual;
    handledReloadVersion.current = reload.manual;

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

    api.list(options, controller.signal, forced)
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
  }, [api, key, options, page, revision, reload]));

  function changeStatus(value: StatusFilter) {
    setStatus(value);
    setPage(1);
  }

  function setSearch(value: string) {
    setSearchValue(value);
    setPage(1);
  }

  function resetFilters() {
    setSearch("");
    changeStatus(initialStatus);
  }

  const cached = api.listCache?.get(options);
  const currentState: State<T> = state.kind !== "loading" && state.api === api && state.key === key && state.revision === revision
    ? state : cached ? { kind: "ready", api, key, revision, page: cached.page } : { kind: "loading" };

  return {
    search, setSearch, status, changeStatus, state: currentState, refreshing, page, setPage, resetFilters,
    refreshError: currentState.kind === "ready" ? currentState.refreshError : undefined,
    refresh: () => setReload(value => ({ ...value, manual: value.manual + 1 })),
  };
}
