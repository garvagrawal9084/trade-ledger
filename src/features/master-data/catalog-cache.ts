import type { ListOptions, MasterRecord, Page } from "./api";
import type { CacheStorage } from "./list-cache";
import { ApiError } from "../../services/api-request.ts";

export const catalogFreshForMs = 5 * 60_000;
export const catalogPollMs = 30_000;
const pageLimit = 100;
const pageConcurrency = 4;
const retryCooldownMs = 30_000;
const cacheVersion = 1;

type Snapshot<T> = { records: T[]; fetchedAt: number };
type Options<T extends MasterRecord> = {
  fetchPage: (options: ListOptions, signal: AbortSignal) => Promise<Page<T>>;
  validate: (record: unknown) => T;
  storage: CacheStorage;
  storageKey: string;
  isActive?: (record: T) => boolean;
  searchName?: (record: T) => string;
};

function cancelled() {
  return new ApiError("Request cancelled.", "REQUEST_CANCELLED");
}

function inconsistent() {
  return new ApiError("The catalog changed while loading. Please refresh and try again.", "CATALOG_CHANGED");
}

// Each caller can cancel without cancelling the shared catalog download. This matters
// when search text changes rapidly or an invoice picker is closed and reopened.
function subscribeToRead<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(cancelled());
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = () => {
      if (finished) return false;
      finished = true;
      signal.removeEventListener("abort", cancel);
      return true;
    };
    const cancel = () => { if (finish()) reject(cancelled()); };
    signal.addEventListener("abort", cancel, { once: true });
    promise.then(
      value => { if (finish()) resolve(value); },
      error => { if (finish()) reject(error); },
    );
    if (signal.aborted) cancel();
  });
}

export function createCatalogCache<T extends MasterRecord>({
  fetchPage, validate, storage, storageKey,
  isActive = record => record.active, searchName = record => record.name,
}: Options<T>) {
  let snapshot: Snapshot<T> | undefined;
  let hydrated = false;
  let generation = 0;
  let revision = 0;
  let pending: { controller: AbortController; promise: Promise<void> } | undefined;
  let failure: { error: unknown; at: number } | undefined;
  const listeners = new Set<() => void>();

  function notify() {
    revision++;
    listeners.forEach(listener => listener());
  }

  function hydrate() {
    if (hydrated) return;
    hydrated = true;
    try {
      const raw = storage.read(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.version !== cacheVersion || !Number.isFinite(parsed.fetchedAt) || !Array.isArray(parsed.records)) {
        throw new Error("Invalid catalog cache");
      }
      const records: T[] = parsed.records.map(validate);
      if (new Set(records.map(record => record.id)).size !== records.length) throw new Error("Duplicate catalog entries");
      snapshot = { records, fetchedAt: parsed.fetchedAt };
    } catch {
      storage.remove(storageKey);
    }
  }

  function isFresh() {
    const age = snapshot ? Date.now() - snapshot.fetchedAt : -1;
    return age >= 0 && age < catalogFreshForMs;
  }

  function get(options: ListOptions) {
    hydrate();
    if (!snapshot) return undefined;
    const search = options.search.trim();
    const pattern = search ? new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
    const filtered = snapshot.records.filter(record => (
      (options.status === "all" || (options.status === "active" ? isActive(record) : !record.active)) &&
      (!pattern || pattern.test(searchName(record)))
    ));
    const start = (options.page - 1) * options.limit;
    return {
      fresh: isFresh(),
      page: {
        data: filtered.slice(start, start + options.limit),
        pagination: {
          page: options.page, limit: options.limit, total: filtered.length,
          totalPages: Math.ceil(filtered.length / options.limit),
        },
      },
    };
  }

  async function download(signal: AbortSignal): Promise<T[]> {
    const read = (page: number) => fetchPage({ search: "", status: "all", page, limit: pageLimit }, signal);
    const first = await read(1);
    const { total, totalPages } = first.pagination;
    const records: T[] = [];
    function append(result: Page<T>, page: number) {
      if (signal.aborted) throw cancelled();
      const pagination = result.pagination;
      if (pagination.page !== page || pagination.limit !== pageLimit || pagination.total !== total ||
        pagination.totalPages !== totalPages || result.data.length !== Math.min(pageLimit, Math.max(0, total - (page - 1) * pageLimit))) {
        throw inconsistent();
      }
      records.push(...result.data);
    }
    if (totalPages !== Math.ceil(total / pageLimit)) throw inconsistent();
    append(first, 1);
    for (let page = 2; page <= totalPages; page += pageConcurrency) {
      const pages = Array.from({ length: Math.min(pageConcurrency, totalPages - page + 1) }, (_, index) => page + index);
      const results = await Promise.all(pages.map(read));
      results.forEach((result, index) => append(result, pages[index]));
    }
    if (records.length !== total || new Set(records.map(record => record.id)).size !== total) throw inconsistent();
    return records;
  }

  function refresh(force: boolean): Promise<void> {
    if (pending) return pending.promise;
    if (!force && failure && Date.now() >= failure.at && Date.now() - failure.at < retryCooldownMs) {
      return Promise.reject(failure.error);
    }
    const controller = new AbortController();
    const started = generation;
    const promise = download(controller.signal).then(records => {
      if (started !== generation || controller.signal.aborted) throw cancelled();
      snapshot = { records, fetchedAt: Date.now() };
      failure = undefined;
      // Storage errors are non-fatal; the validated in-memory catalog is still usable.
      try { storage.write(storageKey, JSON.stringify({ version: cacheVersion, ...snapshot })); } catch { /* best effort */ }
      notify();
    }).catch(error => {
      if (started === generation && !controller.signal.aborted) failure = { error, at: Date.now() };
      controller.abort();
      throw error;
    }).finally(() => {
      if (pending?.controller === controller) pending = undefined;
    });
    pending = { controller, promise };
    return promise;
  }

  async function load(options: ListOptions, signal?: AbortSignal, force = false): Promise<Page<T>> {
    hydrate();
    if (signal?.aborted) throw cancelled();
    const cached = get(options);
    if (!force && cached?.fresh) return cached.page;
    const started = generation;
    try {
      await subscribeToRead(refresh(force), signal);
    } catch (error) {
      if (signal?.aborted) throw cancelled();
      if (started !== generation) return load(options, signal, force);
      throw error;
    }
    if (signal?.aborted) throw cancelled();
    if (started !== generation) return load(options, signal, force);
    const result = get(options);
    if (!result) throw inconsistent();
    return result.page;
  }

  return {
    get, load,
    invalidate() {
      hydrated = true;
      generation++;
      snapshot = undefined;
      failure = undefined;
      pending?.controller.abort();
      pending = undefined;
      storage.remove(storageKey);
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getRevision: () => revision,
  };
}
