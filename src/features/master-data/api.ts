import { apiRequest, apiSave, ApiError, getApiUrl, invalidateScreenReads, readObject } from "@/services/api";
import { cacheStorage } from "@/services/cache-storage";
import { confirmCreatedRecord, confirmMasterUpdate, newRecordId, recordSaveTimeoutMs, saveConfirmationTimeoutMs, saveWithConfirmation } from "@/services/save-confirmation";
import { createCatalogCache } from "./catalog-cache";
import { createCacheBucket } from "@/services/cache-bucket";
import type { CacheStorage } from "./list-cache";

export type MasterRecord = {
  id: string;
  name: string;
  active: boolean;
  version?: number;
  createdAt: string;
  updatedAt: string;
};

export type StatusFilter = "all" | "active" | "inactive";

export type ListOptions = {
  search: string;
  status: StatusFilter;
  page: number;
  limit: number;
};

export type Page<T> = {
  data: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

export type DirectoryInput = { name: string; active: boolean };

export function readMasterRecord(value: unknown): MasterRecord {
  const row = readObject(value);
  const { id, name, active, createdAt, updatedAt, version } = row;
  if (
    typeof id !== "string" || typeof name !== "string" || typeof active !== "boolean" ||
    typeof createdAt !== "string" || typeof updatedAt !== "string" ||
    (version !== undefined && (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0))
  ) {
    throw new ApiError("The backend returned an invalid record.", "INVALID_RESPONSE");
  }
  return { id, name, active, createdAt, updatedAt, ...(version === undefined ? {} : { version }) };
}

function readPage<T>(payload: unknown, decode: (value: unknown) => T): Page<T> {
  const response = readObject(payload);
  const pagination = readObject(response.pagination);
  const { page, limit, total, totalPages } = pagination;
  if (!Array.isArray(response.data) || typeof page !== "number" || typeof limit !== "number" ||
    typeof total !== "number" || typeof totalPages !== "number" ||
    ![page, limit, total, totalPages].every(Number.isSafeInteger) ||
    page < 1 || limit < 1 || total < 0 || totalPages < 0) {
    throw new ApiError("The backend returned invalid list details.", "INVALID_RESPONSE");
  }
  return { data: response.data.map(decode), pagination: { page, limit, total, totalPages } };
}

type MasterResource = "products" | "suppliers" | "drivers" | "areas" | "supplier-products" | "area-products";
type CatalogCache = ReturnType<typeof createCatalogCache<MasterRecord>>;
const catalogs = new Map<MasterResource, Map<string, CatalogCache>>();
const buckets = new Map<MasterResource, ReturnType<typeof createCacheBucket>>();

function getBucket(resource: MasterResource) {
  let bucket = buckets.get(resource);
  if (!bucket) {
    bucket = createCacheBucket(cacheStorage, `catalog-v2-${resource}`);
    buckets.set(resource, bucket);
  }
  return bucket;
}

function backendStorage(resource: MasterResource): CacheStorage {
  const bucket = getBucket(resource);
  // The backend address is part of the persisted key, preventing development
  // and production catalogs from being mixed on the same device.
  function backendKey(key: string) {
    try { return JSON.stringify([getApiUrl(), key]); } catch { return null; }
  }
  return {
    read(key) { const scoped = backendKey(key); return scoped ? bucket.read(scoped) : null; },
    write(key, value) { const scoped = backendKey(key); if (scoped) bucket.write(scoped, value); },
    remove(key) { const scoped = backendKey(key); if (scoped) bucket.remove(scoped); },
  };
}

function getCatalog<RecordType extends MasterRecord>(
  resource: MasterResource,
  scope: Record<string, string>,
  decode: (value: unknown) => RecordType,
) {
  const scopeKey = JSON.stringify(Object.entries(scope).sort(([a], [b]) => a.localeCompare(b)));
  let resourceCatalogs = catalogs.get(resource);
  if (!resourceCatalogs) {
    resourceCatalogs = new Map();
    catalogs.set(resource, resourceCatalogs);
  }
  let cache = resourceCatalogs.get(scopeKey);
  if (!cache) {
    const scopedPricing = resource === "supplier-products" || resource === "area-products";
    cache = createCatalogCache<RecordType>({
      storage: backendStorage(resource),
      storageKey: scopeKey,
      validate: decode,
      fetchPage(options, signal) {
        const query = new URLSearchParams({
          ...scope, search: options.search, status: options.status,
          page: String(options.page), limit: String(options.limit),
        });
        return apiRequest(`/${resource}?${query}`, payload => readPage(payload, decode), { signal });
      },
      isActive: record => {
        if (!scopedPricing) return record.active;
        const pricing = record as MasterRecord & { productActive?: boolean; supplierActive?: boolean; areaActive?: boolean };
        return record.active && pricing.productActive === true &&
          (resource === "supplier-products" ? pricing.supplierActive === true : pricing.areaActive === true);
      },
      searchName: record => {
        if (!scopedPricing || !scope.productId) return record.name;
        const pricing = record as MasterRecord & { supplierName?: string; areaName?: string };
        return (resource === "supplier-products" ? pricing.supplierName : pricing.areaName) ?? record.name;
      },
    }) as unknown as CatalogCache;
    resourceCatalogs.set(scopeKey, cache);
  }
  return cache as unknown as ReturnType<typeof createCatalogCache<RecordType>>;
}

function invalidateCatalog(resource: MasterResource) {
  // Clear every persisted scope, including those not yet hydrated this session.
  getBucket(resource).clear();
  catalogs.get(resource)?.forEach(cache => cache.invalidate());
}

export function createMasterDataApi<RecordType extends MasterRecord, Input>(
  resource: MasterResource,
  decode: (value: unknown) => RecordType,
  scope: Record<string, string> = {},
) {
  const path = `/${resource}`;
  const decodeRecord = (payload: unknown) => decode(readObject(payload).data);
  const listCache = getCatalog(resource, scope, decode);

  const invalidate = () => {
    invalidateCatalog(resource);
    if (resource === "products" || resource === "suppliers") invalidateCatalog("supplier-products");
    if (resource === "products" || resource === "areas") invalidateCatalog("area-products");
  };

  return {
    listCache,
    list(options: ListOptions, signal?: AbortSignal, force = false) {
      return listCache.load(options, signal, force);
    },
    get(id: string, signal?: AbortSignal) {
      return apiRequest(`${path}/${encodeURIComponent(id)}`, decodeRecord, { signal });
    },
    async create(input: Input, clientId = newRecordId()) {
      const recordPath = `${path}/${encodeURIComponent(clientId)}`;
      const confirmCreated = (record: RecordType) => confirmCreatedRecord(record, clientId, input);
      try {
        return await saveWithConfirmation({
          submit: async () => confirmCreated(await apiRequest(path, decodeRecord, {
            method: "POST", body: { ...input, clientId }, timeoutMs: recordSaveTimeoutMs,
          })),
          confirm: async () => confirmCreated(await apiRequest(recordPath, decodeRecord, { timeoutMs: saveConfirmationTimeoutMs })),
          retrySafe: true,
        });
      } finally {
        invalidateScreenReads();
        invalidate();
      }
    },
    async update(id: string, input: Partial<Input>, expectedVersion?: number) {
      const recordPath = `${path}/${encodeURIComponent(id)}`;
      try {
        return await apiSave(recordPath, decodeRecord, {
          method: "PATCH",
          body: { ...input, ...(expectedVersion === undefined ? {} : { expectedVersion }) },
          timeoutMs: recordSaveTimeoutMs,
          retrySafe: expectedVersion !== undefined,
          confirmation: {
            path: recordPath,
            check: record => confirmMasterUpdate(record, id, input, expectedVersion),
          },
        });
      } finally {
        invalidate();
      }
    },
  };
}

export type MasterDataApi<RecordType extends MasterRecord, Input> = ReturnType<
  typeof createMasterDataApi<RecordType, Input>
>;

export type MasterListApi<T extends MasterRecord> = Pick<MasterDataApi<T, never>, "list"> &
  Partial<Pick<MasterDataApi<T, never>, "listCache">>;
