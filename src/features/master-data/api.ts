import { apiRequest, ApiError, readObject } from "@/services/api";

export type MasterRecord = {
  id: string;
  name: string;
  active: boolean;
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
  const { id, name, active, createdAt, updatedAt } = row;
  if (
    typeof id !== "string" || typeof name !== "string" || typeof active !== "boolean" ||
    typeof createdAt !== "string" || typeof updatedAt !== "string"
  ) {
    throw new ApiError("The backend returned an invalid record.", "INVALID_RESPONSE");
  }
  return { id, name, active, createdAt, updatedAt };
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

export function createMasterDataApi<RecordType extends MasterRecord, Input>(
  resource: "products" | "suppliers" | "drivers" | "supplier-products",
  decode: (value: unknown) => RecordType,
  scope: Record<string, string> = {},
) {
  const path = `/${resource}`;
  const decodeRecord = (payload: unknown) => decode(readObject(payload).data);

  return {
    list(options: ListOptions, signal?: AbortSignal) {
      const query = new URLSearchParams({
        ...scope,
        search: options.search,
        status: options.status,
        page: String(options.page),
        limit: String(options.limit),
      });
      return apiRequest(`${path}?${query}`, (payload) => readPage(payload, decode), { signal });
    },
    get(id: string, signal?: AbortSignal) {
      return apiRequest(`${path}/${encodeURIComponent(id)}`, decodeRecord, { signal });
    },
    create(input: Input) {
      return apiRequest(path, decodeRecord, { method: "POST", body: input });
    },
    update(id: string, input: Partial<Input>) {
      return apiRequest(`${path}/${encodeURIComponent(id)}`, decodeRecord, {
        method: "PATCH",
        body: input,
      });
    },
  };
}

export type MasterDataApi<RecordType extends MasterRecord, Input> = ReturnType<
  typeof createMasterDataApi<RecordType, Input>
>;
