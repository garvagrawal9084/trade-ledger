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
  isActive?: (record: T) => boolean;
  searchName?: (record: T) => string;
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
  const { storage, storageKey, validate, isActive = (record: T) => record.active, searchName = (record: T) => record.name } = options;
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

    // A complete, unsearched catalog page can answer searches and narrower filters locally.
    for (const [key, source] of pages) {
      if (source.page.data.length !== source.page.pagination.total ||
        now - source.fetchedAt >= keepForMs || (entry && entry.fetchedAt >= source.fetchedAt)) continue;
      let sourceOptions: unknown;
      try { sourceOptions = JSON.parse(key); } catch { continue; }
      if (!Array.isArray(sourceOptions)) continue;
      const [search, status, page] = sourceOptions;
      if (search !== "" || page !== 1 || (status !== "all" && status !== listOptions.status)) continue;
      const searchText = listOptions.search.trim();
      const pattern = searchText ? new RegExp(searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
      const records = source.page.data.filter(record => {
        const matchesStatus = listOptions.status === "all" ||
          (listOptions.status === "active" ? isActive(record) : !record.active);
        return matchesStatus && (!pattern || pattern.test(searchName(record)));
      });
      const totalPages = Math.ceil(records.length / listOptions.limit);
      if (listOptions.page > Math.max(1, totalPages)) continue;
      const start = (listOptions.page - 1) * listOptions.limit;
      entry = {
        fetchedAt: source.fetchedAt,
        page: {
          data: records.slice(start, start + listOptions.limit),
          pagination: { page: listOptions.page, limit: listOptions.limit, total: records.length, totalPages },
        },
      };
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
