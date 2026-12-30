import type { ListOptions, MasterRecord, Page } from "./api";

const freshForMs = 30_000;
const defaultKeepForMs = 5 * 60_000;
const maximumPages = 32;
const cacheVersion = 1;

export type CacheStorage = {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove(key: string): void;
};

export type MasterListCacheOptions<T extends MasterRecord> = {
  storage?: CacheStorage;
  storageKey?: string;
  keepForMs?: number;
  validate?: (value: unknown) => T;
};

type CachedPage<T> = { page: Page<T>; fetchedAt: number };
type PersistedCache = { version: typeof cacheVersion; entries: unknown[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCachedPage<T extends MasterRecord>(value: unknown, validate?: (item: unknown) => T): CachedPage<T> | null {
  if (!isRecord(value)) return null;
  const { fetchedAt, page } = value;
  if (typeof fetchedAt !== "number" || !Number.isFinite(fetchedAt) || !isRecord(page)) return null;
  const { data, pagination } = page;
  if (!Array.isArray(data) || !isRecord(pagination)) return null;
  const { page: pageNumber, limit, total, totalPages } = pagination;
  if (
    typeof pageNumber !== "number" || typeof limit !== "number" ||
    typeof total !== "number" || typeof totalPages !== "number" ||
    ![pageNumber, limit, total, totalPages].every(Number.isSafeInteger) ||
    pageNumber < 1 || limit < 1 || total < 0 || totalPages < 0
  ) {
    return null;
  }
  try {
    const records = validate ? data.map(validate) : data as T[];
    return { fetchedAt, page: { data: records, pagination: { page: pageNumber, limit, total, totalPages } } };
  } catch {
    return null;
  }
}

function keyFor(options: ListOptions) {
  const { search, status, page, limit } = options;
  return JSON.stringify([search, status, page, limit]);
}

export function createMasterListCache<T extends MasterRecord>(options: MasterListCacheOptions<T> = {}) {
  const { storage, storageKey, validate } = options;
  const persistent = !!(storage && storageKey);
  const keepForMs = options.keepForMs ?? (persistent ? Number.POSITIVE_INFINITY : defaultKeepForMs);
  const pages = new Map<string, CachedPage<T>>();
  const pending = new Map<string, number>();
  const listeners = new Set<() => void>();
  let revision = 0;
  let requestId = 0;
  let hydrated = !persistent;

  function hydrate() {
    if (hydrated) return;
    hydrated = true;
    if (!storage || !storageKey) return;

    const raw = storage.read(storageKey);
    if (!raw) return;

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed) || parsed.version !== cacheVersion || !Array.isArray(parsed.entries)) {
        storage.remove(storageKey);
        return;
      }
      const now = Date.now();
      const restored: [string, CachedPage<T>][] = [];
      for (const pair of parsed.entries) {
        if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "string") continue;
        const entry = readCachedPage(pair[1], validate);
        if (!entry || (now - entry.fetchedAt >= keepForMs)) continue;
        restored.push([pair[0], entry]);
      }
      for (const [key, entry] of restored.slice(-maximumPages)) {
        pages.delete(key);
        pages.set(key, entry);
      }
    } catch {
      storage.remove(storageKey);
    }
  }

  function persist() {
    if (!storage || !storageKey) return;
    const payload: PersistedCache = {
      version: cacheVersion,
      entries: Array.from(pages.entries()),
    };
    storage.write(storageKey, JSON.stringify(payload));
  }

  function find(listOptions: ListOptions, now: number) {
    hydrate();
    const entry = pages.get(keyFor(listOptions));
    return entry && now - entry.fetchedAt < keepForMs ? entry : undefined;
  }

  function get(listOptions: ListOptions) {
    const now = Date.now();
    let entry = find(listOptions, now);

    // A complete unfiltered page also contains the exact active/inactive subset.
    if (listOptions.status !== "all" && listOptions.page === 1) {
      const all = find({ ...listOptions, status: "all" }, now);
      if (all && all.page.data.length === all.page.pagination.total &&
        (!entry || all.fetchedAt > entry.fetchedAt)) {
        const data = all.page.data.filter(record => record.active === (listOptions.status === "active"));
        entry = {
          fetchedAt: all.fetchedAt,
          page: {
            data,
            pagination: { page: 1, limit: listOptions.limit, total: data.length, totalPages: Math.ceil(data.length / listOptions.limit) },
          },
        };
      }
    }

    return entry && { page: entry.page, fresh: now >= entry.fetchedAt && now - entry.fetchedAt < freshForMs };
  }

  async function load(listOptions: ListOptions, fetchPage: () => Promise<Page<T>>, signal?: AbortSignal): Promise<Page<T>> {
    hydrate();
    const key = keyFor(listOptions);
    const startedAtRevision = revision;
    const id = ++requestId;
    pending.set(key, id);

    try {
      const page = await fetchPage();
      if (signal?.aborted) return page;

      // A save may have completed while the request was in flight.
      if (startedAtRevision !== revision) return load(listOptions, fetchPage, signal);

      if (pending.get(key) === id) {
        pages.delete(key);
        pages.set(key, { page, fetchedAt: Date.now() });
        if (pages.size > maximumPages) {
          const oldest = pages.keys().next().value;
          if (oldest !== undefined) pages.delete(oldest);
        }
        persist();
      }
      return page;
    } finally {
      if (pending.get(key) === id) pending.delete(key);
    }
  }

  return {
    get,
    load,
    invalidate() {
      hydrated = true;
      revision++;
      pages.clear();
      pending.clear();
      if (storage && storageKey) storage.remove(storageKey);
      listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getRevision: () => revision,
  };
}
