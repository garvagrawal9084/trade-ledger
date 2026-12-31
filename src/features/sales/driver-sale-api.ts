import { apiRequest, ApiError, readObject } from "@/services/api";
import { moneyInput } from "@/utils/money";
import type {
  computeDispatchTotals,
  computeSettledTotals,
  DriverDispatchDraft,
  DriverSaleStatus,
} from "./draft";

export type { DriverSaleStatus } from "./draft";

export type DriverSaleSummary = {
  id: string;
  dispatchNumber: string;
  businessDate: string;
  driverId: string;
  driverName: string;
  areaId: string | null;
  areaName: string | null;
  currency: string;
  status: DriverSaleStatus;
  itemCount: number;
  grossTotalMinor: number | null;
  returnTotalMinor: number | null;
  netSalesTotalMinor: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type DriverSaleLineDetail = {
  productId: string;
  productName: string;
  unit: string | null;
  saleUnitPriceMinor: number;
  dispatchedQuantity: string;
  returnedQuantity: string | null;
  soldQuantity: string | null;
  grossAmountMinor: number | null;
  returnAmountMinor: number | null;
  netSalesAmountMinor: number | null;
};

export type DriverSaleAuditEntry = {
  id: string;
  action: "corrected" | "cancelled";
  reason: string;
  previousVersion: number;
  createdAt: string;
};

export type DriverSaleDetail = DriverSaleSummary & {
  items: DriverSaleLineDetail[];
  auditLogs: DriverSaleAuditEntry[];
};

function readMinor(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ApiError("Invalid amount returned for dispatch invoice.", "INVALID_RESPONSE");
  }
  return value;
}

function readOptionalMinor(value: unknown) {
  return value === null || value === undefined ? null : readMinor(value);
}

function readStatus(value: unknown): DriverSaleStatus {
  if (value === "dispatched" || value === "finalized" || value === "cancelled") return value;
  throw new ApiError("Invalid dispatch status returned.", "INVALID_RESPONSE");
}

function readSummary(value: unknown): DriverSaleSummary {
  const row = readObject(value);
  const { id, dispatchNumber, businessDate, driverId, driverName, currency, version, itemCount, createdAt, updatedAt } = row;
  if (
    typeof id !== "string" ||
    typeof dispatchNumber !== "string" ||
    typeof businessDate !== "string" ||
    typeof driverId !== "string" ||
    typeof driverName !== "string" ||
    typeof currency !== "string" ||
    typeof version !== "number" ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    typeof itemCount !== "number" ||
    !Number.isSafeInteger(itemCount) ||
    itemCount < 0 ||
    typeof createdAt !== "string" ||
    typeof updatedAt !== "string"
  ) {
    throw new ApiError("Invalid dispatch record returned.", "INVALID_RESPONSE");
  }
  const areaId = row.areaId === null || row.areaId === undefined ? null : row.areaId;
  const areaName = row.areaName === null || row.areaName === undefined ? null : row.areaName;
  if (
    (areaId !== null && typeof areaId !== "string") ||
    (areaName !== null && typeof areaName !== "string")
  ) {
    throw new ApiError("Invalid dispatch area returned.", "INVALID_RESPONSE");
  }
  return {
    id,
    dispatchNumber,
    businessDate,
    driverId,
    driverName,
    areaId,
    areaName,
    currency,
    status: readStatus(row.status),
    itemCount,
    grossTotalMinor: readOptionalMinor(row.grossTotalMinor),
    returnTotalMinor: readOptionalMinor(row.returnTotalMinor),
    netSalesTotalMinor: readOptionalMinor(row.netSalesTotalMinor),
    version,
    createdAt,
    updatedAt,
  };
}

function readLine(value: unknown): DriverSaleLineDetail {
  const line = readObject(value);
  if (
    typeof line.productId !== "string" ||
    typeof line.productName !== "string" ||
    typeof line.dispatchedQuantity !== "string"
  ) {
    throw new ApiError("Invalid dispatch product line returned.", "INVALID_RESPONSE");
  }
  return {
    productId: line.productId,
    productName: line.productName,
    unit: typeof line.unit === "string" && line.unit.trim() ? line.unit.trim() : null,
    saleUnitPriceMinor: readMinor(line.saleUnitPriceMinor),
    dispatchedQuantity: line.dispatchedQuantity,
    returnedQuantity: typeof line.returnedQuantity === "string" ? line.returnedQuantity : null,
    soldQuantity: typeof line.soldQuantity === "string" ? line.soldQuantity : null,
    grossAmountMinor: readOptionalMinor(line.grossAmountMinor),
    returnAmountMinor: readOptionalMinor(line.returnAmountMinor),
    netSalesAmountMinor: readOptionalMinor(line.netSalesAmountMinor),
  };
}

function readAuditEntry(value: unknown): DriverSaleAuditEntry {
  const entry = readObject(value);
  if (
    typeof entry.id !== "string" ||
    (entry.action !== "corrected" && entry.action !== "cancelled") ||
    typeof entry.reason !== "string" ||
    typeof entry.previousVersion !== "number" ||
    !Number.isSafeInteger(entry.previousVersion) ||
    typeof entry.createdAt !== "string"
  ) {
    throw new ApiError("Invalid invoice history entry returned.", "INVALID_RESPONSE");
  }
  return {
    id: entry.id,
    action: entry.action,
    reason: entry.reason,
    previousVersion: entry.previousVersion,
    createdAt: entry.createdAt,
  };
}

function readDetail(value: unknown): DriverSaleDetail {
  const row = readObject(value);
  if (!Array.isArray(row.items)) throw new ApiError("Invalid dispatch items returned.", "INVALID_RESPONSE");
  return {
    ...readSummary(row),
    items: row.items.map(readLine),
    auditLogs: Array.isArray(row.auditLogs) ? row.auditLogs.map(readAuditEntry) : [],
  };
}

export function createEditDraftFromDetail(detail: DriverSaleDetail): DriverDispatchDraft {
  return {
    businessDate: detail.businessDate,
    driver: { id: detail.driverId, name: detail.driverName },
    area: detail.areaId && detail.areaName ? { id: detail.areaId, name: detail.areaName } : null,
    reason: "",
    lines: detail.items.map(item => ({
      productId: item.productId,
      productName: item.productName,
      unit: item.unit,
      dispatchedQuantity: item.dispatchedQuantity,
      returnedQuantity: item.returnedQuantity ?? "",
      saleUnitPrice: moneyInput(item.saleUnitPriceMinor),
      priceSource: "saved",
      existing: true,
    })),
  };
}

export function listDriverSales(
  page: number,
  options: { status?: "all" | DriverSaleStatus; driverId?: string; areaId?: string; businessDate?: string } = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (options.status && options.status !== "all") params.set("status", options.status);
  if (options.driverId) params.set("driverId", options.driverId);
  if (options.areaId) params.set("areaId", options.areaId);
  if (options.businessDate) params.set("businessDate", options.businessDate);

  return apiRequest(`/driver-sales?${params.toString()}`, payload => {
    const result = readObject(payload);
    const pagination = readObject(result.pagination);
    if (!Array.isArray(result.data) || typeof pagination.totalPages !== "number") {
      throw new ApiError("Invalid dispatch list returned.", "INVALID_RESPONSE");
    }
    return {
      data: result.data.map(readSummary),
      totalPages: pagination.totalPages,
    };
  }, { signal });
}

export function getDriverSale(id: string, signal?: AbortSignal): Promise<DriverSaleDetail> {
  return apiRequest(`/driver-sales/${encodeURIComponent(id)}`, payload => {
    return readDetail(readObject(payload).data);
  }, { signal });
}

export function createDriverSale(
  draft: DriverDispatchDraft,
  totals: ReturnType<typeof computeDispatchTotals>,
  idempotencyKey: string,
): Promise<DriverSaleDetail> {
  return apiRequest("/driver-sales", payload => readDetail(readObject(payload).data), {
    method: "POST",
    body: {
      businessDate: draft.businessDate,
      driverId: draft.driver!.id,
      areaId: draft.area!.id,
      idempotencyKey,
      items: totals.items.map(({ productId, dispatchedQuantity, saleUnitPriceMinor }) => ({
        productId,
        dispatchedQuantity,
        saleUnitPriceMinor,
      })),
    },
  });
}

export function settleDriverSale(
  id: string,
  version: number,
  items: { productId: string; returnedQuantity: string }[],
): Promise<DriverSaleDetail> {
  return apiRequest(`/driver-sales/${encodeURIComponent(id)}/settle`, payload => readDetail(readObject(payload).data), {
    method: "POST",
    body: { version, items },
  });
}

export function editDriverSale(
  id: string,
  version: number,
  draft: DriverDispatchDraft,
  status: "dispatched" | "finalized",
  totals: ReturnType<typeof computeDispatchTotals> | ReturnType<typeof computeSettledTotals>,
): Promise<DriverSaleDetail> {
  const body = {
    version,
    businessDate: draft.businessDate,
    ...(draft.driver ? { driverId: draft.driver.id } : {}),
    ...(draft.area ? { areaId: draft.area.id } : {}),
    ...(draft.reason.trim() ? { reason: draft.reason.trim() } : {}),
    items:
      status === "finalized"
        ? (totals as ReturnType<typeof computeSettledTotals>).items.map(item => ({
          productId: item.productId,
          dispatchedQuantity: item.dispatchedQuantity,
          returnedQuantity: item.returnedQuantity,
          saleUnitPriceMinor: item.saleUnitPriceMinor,
        }))
        : totals.items.map(item => ({
          productId: item.productId,
          dispatchedQuantity: item.dispatchedQuantity,
          saleUnitPriceMinor: item.saleUnitPriceMinor,
        })),
  };

  return apiRequest(`/driver-sales/${encodeURIComponent(id)}`, payload => readDetail(readObject(payload).data), {
    method: "PATCH",
    body,
  });
}

export function cancelDriverSale(id: string, reason: string, version?: number): Promise<DriverSaleDetail> {
  return apiRequest(`/driver-sales/${encodeURIComponent(id)}/cancel`, payload => readDetail(readObject(payload).data), {
    method: "POST",
    body: { reason, ...(version === undefined ? {} : { version }) },
  });
}
