import { apiRequest, apiSave, ApiError, invalidateScreenReads, readObject } from "@/services/api";
import { cacheStorage } from "@/services/cache-storage";
import { confirmCreatedRecord, confirmMasterUpdate, newRecordId, recordSaveTimeoutMs, saveConfirmationTimeoutMs, saveWithConfirmation } from "@/services/save-confirmation";
import { createMasterListCache } from "./list-cache";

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

const supplierProductCaches = new Map<string, ReturnType<typeof createMasterListCache<MasterRecord>>>();
const areaProductCaches = new Map<string, ReturnType<typeof createMasterListCache<MasterRecord>>>();

function getScopedCache<RecordType extends MasterRecord>(
  store: Map<string, ReturnType<typeof createMasterListCache<MasterRecord>>>,
  scope: Record<string, string>,
  decode: (value: unknown) => RecordType,
  resource: "supplier-products" | "area-products",
) {
  const scopeKey = JSON.stringify(Object.entries(scope).sort(([a], [b]) => a.localeCompare(b)));
  let cache = store.get(scopeKey);
  if (!cache) {
    cache = createMasterListCache<RecordType>({
      validate: decode,
      isActive: record => {
        const pricing = record as MasterRecord & { productActive?: boolean; supplierActive?: boolean; areaActive?: boolean };
        return record.active && pricing.productActive === true &&
          (resource === "supplier-products" ? pricing.supplierActive === true : pricing.areaActive === true);
      },
      searchName: record => {
        if (!scope.productId) return record.name;
        const pricing = record as MasterRecord & { supplierName?: string; areaName?: string };
        return (resource === "supplier-products" ? pricing.supplierName : pricing.areaName) ?? record.name;
      },
    }) as unknown as ReturnType<typeof createMasterListCache<MasterRecord>>;
    store.set(scopeKey, cache);
  }
  return cache as unknown as ReturnType<typeof createMasterListCache<RecordType>>;
}

function invalidateSupplierProductCaches() {
  supplierProductCaches.forEach(cache => cache.invalidate());
}

function invalidateAreaProductCaches() {
  areaProductCaches.forEach(cache => cache.invalidate());
}

export function createMasterDataApi<RecordType extends MasterRecord, Input>(
  resource: "products" | "suppliers" | "drivers" | "areas" | "supplier-products" | "area-products",
  decode: (value: unknown) => RecordType,
  scope: Record<string, string> = {},
) {
  const path = `/${resource}`;
  const decodeRecord = (payload: unknown) => decode(readObject(payload).data);
  const listCache =
    resource === "products" || resource === "suppliers" || resource === "drivers" || resource === "areas"
      ? createMasterListCache<RecordType>({
        storage: cacheStorage,
        storageKey: `master-list-v1-${resource}`,
        validate: decode,
      })
      : resource === "supplier-products"
        ? getScopedCache(supplierProductCaches, scope, decode, resource)
        : getScopedCache(areaProductCaches, scope, decode, resource);

  const invalidate = () => {
    if (resource === "supplier-products") {
      invalidateSupplierProductCaches();
      return;
    }
    if (resource === "area-products") {
      invalidateAreaProductCaches();
      return;
    }
    listCache.invalidate();
    if (resource === "products" || resource === "suppliers") {
      invalidateSupplierProductCaches();
    }
    if (resource === "products" || resource === "areas") {
      invalidateAreaProductCaches();
    }
  };

  return {
    listCache,
    list(options: ListOptions, signal?: AbortSignal) {
      const query = new URLSearchParams({
        ...scope,
        search: options.search,
        status: options.status,
        page: String(options.page),
        limit: String(options.limit),
      });
      const fetchPage = () => apiRequest(`${path}?${query}`, (payload) => readPage(payload, decode), { signal });
      return listCache.load(options, fetchPage, signal);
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
