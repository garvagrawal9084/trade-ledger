import { apiSave, apiScreenRead, ApiError, readObject } from "@/services/api";
import { confirmVersionedRecord, hasMatchingAudit, matchesSavedFields } from "@/services/save-confirmation";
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
  damageReturnTotalMinor: number | null;
  netSalesTotalMinor: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type DriverSaleLineDetail = {
  productId: string;
  productName: string;
  unit: string | null;
  piecesPerCrate: number | null;
  crateCount: number | null;
  loosePieces: number | null;
  saleUnitPriceMinor: number;
  dispatchedQuantity: string;
  returnedQuantity: string | null;
  damagedQuantity: string | null;
  soldQuantity: string | null;
  grossAmountMinor: number | null;
  returnAmountMinor: number | null;
  damageReturnAmountMinor: number | null;
  netSalesAmountMinor: number | null;
  handedOverQuantity: string;
  remainingDamageQuantity: string | null;
};

export type DriverSaleHandoverRef = {
  id: string;
  handoverNumber: string;
  businessDate: string;
  supplierId: string;
  supplierName: string;
  status: "recorded" | "cancelled";
  creditMinor: number;
  items: { productId: string; productName: string; quantity: string; creditMinor: number }[];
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
  handovers: DriverSaleHandoverRef[];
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

function readOptionalPositiveInt(value: unknown) {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1) return value;
  throw new ApiError("Invalid pieces per crate returned.", "INVALID_RESPONSE");
}

function readOptionalNonnegativeInt(value: unknown) {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value;
  throw new ApiError("Invalid crate count returned.", "INVALID_RESPONSE");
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
    damageReturnTotalMinor: readOptionalMinor(row.damageReturnTotalMinor),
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
    piecesPerCrate: readOptionalPositiveInt(line.piecesPerCrate),
    crateCount: readOptionalNonnegativeInt(line.crateCount),
    loosePieces: readOptionalNonnegativeInt(line.loosePieces),
    saleUnitPriceMinor: readMinor(line.saleUnitPriceMinor),
    dispatchedQuantity: line.dispatchedQuantity,
    returnedQuantity: typeof line.returnedQuantity === "string" ? line.returnedQuantity : null,
    damagedQuantity: typeof line.damagedQuantity === "string" ? line.damagedQuantity : null,
    soldQuantity: typeof line.soldQuantity === "string" ? line.soldQuantity : null,
    grossAmountMinor: readOptionalMinor(line.grossAmountMinor),
    returnAmountMinor: readOptionalMinor(line.returnAmountMinor),
    damageReturnAmountMinor: readOptionalMinor(line.damageReturnAmountMinor),
    netSalesAmountMinor: readOptionalMinor(line.netSalesAmountMinor),
    handedOverQuantity: typeof line.handedOverQuantity === "string" ? line.handedOverQuantity : "0",
    remainingDamageQuantity: typeof line.remainingDamageQuantity === "string" ? line.remainingDamageQuantity : null,
  };
}

function readHandoverRef(value: unknown): DriverSaleHandoverRef {
  const entry = readObject(value);
  if (
    typeof entry.id !== "string" ||
    typeof entry.handoverNumber !== "string" ||
    typeof entry.businessDate !== "string" ||
    typeof entry.supplierId !== "string" ||
    typeof entry.supplierName !== "string" ||
    (entry.status !== "recorded" && entry.status !== "cancelled") ||
    !Array.isArray(entry.items)
  ) {
    throw new ApiError("Invalid damage handover reference returned.", "INVALID_RESPONSE");
  }
  return {
    id: entry.id,
    handoverNumber: entry.handoverNumber,
    businessDate: entry.businessDate,
    supplierId: entry.supplierId,
    supplierName: entry.supplierName,
    status: entry.status,
    creditMinor: readMinor(entry.creditMinor),
    items: entry.items.map(raw => {
      const row = readObject(raw);
      if (typeof row.productId !== "string" || typeof row.productName !== "string" || typeof row.quantity !== "string") {
        throw new ApiError("Invalid damage handover item reference.", "INVALID_RESPONSE");
      }
      return {
        productId: row.productId,
        productName: row.productName,
        quantity: row.quantity,
        creditMinor: readMinor(row.creditMinor),
      };
    }),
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

export function readDriverSaleDetail(value: unknown): DriverSaleDetail {
  const row = readObject(value);
  if (!Array.isArray(row.items)) throw new ApiError("Invalid dispatch items returned.", "INVALID_RESPONSE");
  return {
    ...readSummary(row),
    items: row.items.map(readLine),
    handovers: Array.isArray(row.handovers) ? row.handovers.map(readHandoverRef) : [],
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
      piecesPerCrate: item.piecesPerCrate,
      crateCount: item.crateCount !== null ? String(item.crateCount) : "",
      loosePieces: item.loosePieces !== null ? String(item.loosePieces) : "0",
      dispatchedQuantity: item.dispatchedQuantity,
      returnedQuantity: item.returnedQuantity ?? "",
      damagedQuantity: item.damagedQuantity ?? "0",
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

  return apiScreenRead(`/driver-sales?${params.toString()}`, payload => {
    const result = readObject(payload);
    const pagination = readObject(result.pagination);
    if (!Array.isArray(result.data) || typeof pagination.totalPages !== "number") {
      throw new ApiError("Invalid dispatch list returned.", "INVALID_RESPONSE");
    }
    return {
      data: result.data.map(readSummary),
      totalPages: pagination.totalPages,
    };
  }, signal);
}

export function getDriverSale(id: string, signal?: AbortSignal): Promise<DriverSaleDetail> {
  return apiScreenRead(`/driver-sales/${encodeURIComponent(id)}`, payload => {
    return readDriverSaleDetail(readObject(payload).data);
  }, signal);
}

export function createDriverSale(
  draft: DriverDispatchDraft,
  totals: ReturnType<typeof computeDispatchTotals>,
  idempotencyKey: string,
): Promise<DriverSaleDetail> {
  const body = {
    businessDate: draft.businessDate,
    driverId: draft.driver!.id,
    areaId: draft.area!.id,
    idempotencyKey,
    items: totals.items.map(({ productId, dispatchedQuantity, crateCount, loosePieces, saleUnitPriceMinor }) => ({
      productId,
      dispatchedQuantity,
      ...(crateCount !== null ? { crateCount, loosePieces: loosePieces ?? 0 } : {}),
      saleUnitPriceMinor,
    })),
  };
  const expected = {
    businessDate: body.businessDate, driverId: body.driverId, areaId: body.areaId, status: "dispatched", version: 0,
    items: body.items.map(item => ({ crateCount: null, loosePieces: null, ...item })),
  };
  return apiSave("/driver-sales", payload => readDriverSaleDetail(readObject(payload).data), {
    method: "POST",
    retrySafe: true,
    confirmOnConflict: false,
    body,
    confirmation: {
      path: `/driver-sales/by-request/${encodeURIComponent(idempotencyKey)}`,
      check: record => matchesSavedFields(record, expected) ? record : null,
    },
  });
}

export function settleDriverSale(
  id: string,
  version: number,
  items: { productId: string; returnedQuantity: string; damagedQuantity: string }[],
): Promise<DriverSaleDetail> {
  const path = `/driver-sales/${encodeURIComponent(id)}`;
  return apiSave(`${path}/settle`, payload => readDriverSaleDetail(readObject(payload).data), {
    method: "POST",
    retrySafe: true,
    body: { version, items },
    confirmation: {
      path,
      check: record => confirmVersionedRecord(record, id, version,
        record.status === "finalized" && matchesSavedFields(record.items, items)),
    },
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
          ...(item.crateCount !== null ? { crateCount: item.crateCount, loosePieces: item.loosePieces ?? 0 } : {}),
          returnedQuantity: item.returnedQuantity,
          damagedQuantity: item.damagedQuantity,
          saleUnitPriceMinor: item.saleUnitPriceMinor,
        }))
        : totals.items.map(item => ({
          productId: item.productId,
          dispatchedQuantity: item.dispatchedQuantity,
          ...(item.crateCount !== null ? { crateCount: item.crateCount, loosePieces: item.loosePieces ?? 0 } : {}),
          saleUnitPriceMinor: item.saleUnitPriceMinor,
        })),
  };

  const path = `/driver-sales/${encodeURIComponent(id)}`;
  const expected = {
    businessDate: body.businessDate,
    ...(body.driverId ? { driverId: body.driverId } : {}),
    ...(body.areaId ? { areaId: body.areaId } : {}),
    status,
    items: body.items.map(item => ({ crateCount: null, loosePieces: null, ...item })),
  };
  return apiSave(path, payload => readDriverSaleDetail(readObject(payload).data), {
    method: "PATCH",
    retrySafe: true,
    body,
    confirmation: {
      path,
      check: record => confirmVersionedRecord(record, id, version,
        matchesSavedFields(record, expected) &&
        hasMatchingAudit(record, "corrected", body.reason || "Updated dispatch before finalization", version)),
    },
  });
}

export function cancelDriverSale(id: string, reason: string, version?: number): Promise<DriverSaleDetail> {
  const path = `/driver-sales/${encodeURIComponent(id)}`;
  return apiSave(`${path}/cancel`, payload => readDriverSaleDetail(readObject(payload).data), {
    method: "POST",
    retrySafe: true,
    body: { reason, ...(version === undefined ? {} : { version }) },
    confirmation: {
      path,
      check: record => confirmVersionedRecord(record, id, version,
        record.status === "cancelled" && hasMatchingAudit(record, "cancelled", reason.trim(), version)),
    },
  });
}
