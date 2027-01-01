import { apiRequest, apiSave, apiScreenRead, ApiError, readObject } from "@/services/api";
import { confirmVersionedRecord, hasMatchingAudit, matchesSavedFields } from "@/services/save-confirmation";

export type DamageHandoverStatus = "recorded" | "cancelled";

export type PendingDamageLine = {
  driverSaleId: string;
  dispatchNumber: string;
  dispatchBusinessDate: string;
  driverId: string;
  driverName: string;
  productId: string;
  productName: string;
  unit: string | null;
  piecesPerCrate: number | null;
  saleUnitPriceMinor: number;
  damagedQuantity: string;
  handedOverQuantity: string;
  remainingQuantity: string;
  damageReturnAmountMinor: number;
};

export type DamageHandoverSummary = {
  id: string;
  handoverNumber: string;
  businessDate: string;
  supplierId: string;
  supplierName: string;
  currency: string;
  itemCount: number;
  totalCreditMinor: number;
  creditBalanceAfterMinor: number;
  reference: string | null;
  notes: string | null;
  status: DamageHandoverStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type DamageHandoverLineDetail = {
  driverSaleId: string;
  dispatchNumber: string;
  dispatchBusinessDate: string;
  driverId: string;
  driverName: string;
  productId: string;
  productName: string;
  unit: string | null;
  piecesPerCrate: number | null;
  quantity: string;
  creditMinor: number;
};

export type DamageHandoverAuditEntry = {
  id: string;
  action: "corrected" | "cancelled";
  reason: string;
  previousVersion: number;
  createdAt: string;
};

export type DamageHandoverDetail = DamageHandoverSummary & {
  items: DamageHandoverLineDetail[];
  auditLogs: DamageHandoverAuditEntry[];
};

function readMinor(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ApiError("Invalid amount returned for damage handover.", "INVALID_RESPONSE");
  }
  return value;
}

function readOptionalPositiveInt(value: unknown) {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1) return value;
  throw new ApiError("Invalid pieces per crate returned.", "INVALID_RESPONSE");
}

function readStatus(value: unknown): DamageHandoverStatus {
  if (value === "recorded" || value === "cancelled") return value;
  throw new ApiError("Invalid handover status returned.", "INVALID_RESPONSE");
}

function readPendingLine(value: unknown): PendingDamageLine {
  const row = readObject(value);
  if (
    typeof row.driverSaleId !== "string" ||
    typeof row.dispatchNumber !== "string" ||
    typeof row.dispatchBusinessDate !== "string" ||
    typeof row.driverId !== "string" ||
    typeof row.driverName !== "string" ||
    typeof row.productId !== "string" ||
    typeof row.productName !== "string" ||
    typeof row.damagedQuantity !== "string" ||
    typeof row.handedOverQuantity !== "string" ||
    typeof row.remainingQuantity !== "string"
  ) {
    throw new ApiError("Invalid pending damaged return line.", "INVALID_RESPONSE");
  }
  return {
    driverSaleId: row.driverSaleId,
    dispatchNumber: row.dispatchNumber,
    dispatchBusinessDate: row.dispatchBusinessDate,
    driverId: row.driverId,
    driverName: row.driverName,
    productId: row.productId,
    productName: row.productName,
    unit: typeof row.unit === "string" && row.unit.trim() ? row.unit.trim() : null,
    piecesPerCrate: readOptionalPositiveInt(row.piecesPerCrate),
    saleUnitPriceMinor: readMinor(row.saleUnitPriceMinor),
    damagedQuantity: row.damagedQuantity,
    handedOverQuantity: row.handedOverQuantity,
    remainingQuantity: row.remainingQuantity,
    damageReturnAmountMinor: readMinor(row.damageReturnAmountMinor),
  };
}

function readSummary(value: unknown): DamageHandoverSummary {
  const row = readObject(value);
  if (
    typeof row.id !== "string" ||
    typeof row.handoverNumber !== "string" ||
    typeof row.businessDate !== "string" ||
    typeof row.supplierId !== "string" ||
    typeof row.supplierName !== "string" ||
    typeof row.currency !== "string" ||
    typeof row.itemCount !== "number" ||
    typeof row.version !== "number" ||
    typeof row.createdAt !== "string" ||
    typeof row.updatedAt !== "string"
  ) {
    throw new ApiError("Invalid damage handover record returned.", "INVALID_RESPONSE");
  }
  return {
    id: row.id,
    handoverNumber: row.handoverNumber,
    businessDate: row.businessDate,
    supplierId: row.supplierId,
    supplierName: row.supplierName,
    currency: row.currency,
    itemCount: row.itemCount,
    totalCreditMinor: readMinor(row.totalCreditMinor),
    creditBalanceAfterMinor: readMinor(row.creditBalanceAfterMinor),
    reference: typeof row.reference === "string" ? row.reference : null,
    notes: typeof row.notes === "string" ? row.notes : null,
    status: readStatus(row.status),
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function readLine(value: unknown): DamageHandoverLineDetail {
  const row = readObject(value);
  if (
    typeof row.driverSaleId !== "string" ||
    typeof row.dispatchNumber !== "string" ||
    typeof row.dispatchBusinessDate !== "string" ||
    typeof row.driverId !== "string" ||
    typeof row.driverName !== "string" ||
    typeof row.productId !== "string" ||
    typeof row.productName !== "string" ||
    typeof row.quantity !== "string"
  ) {
    throw new ApiError("Invalid handover line item returned.", "INVALID_RESPONSE");
  }
  return {
    driverSaleId: row.driverSaleId,
    dispatchNumber: row.dispatchNumber,
    dispatchBusinessDate: row.dispatchBusinessDate,
    driverId: row.driverId,
    driverName: row.driverName,
    productId: row.productId,
    productName: row.productName,
    unit: typeof row.unit === "string" && row.unit.trim() ? row.unit.trim() : null,
    piecesPerCrate: readOptionalPositiveInt(row.piecesPerCrate),
    quantity: row.quantity,
    creditMinor: readMinor(row.creditMinor),
  };
}

function readAuditEntry(value: unknown): DamageHandoverAuditEntry {
  const entry = readObject(value);
  if (
    typeof entry.id !== "string" ||
    (entry.action !== "corrected" && entry.action !== "cancelled") ||
    typeof entry.reason !== "string" ||
    typeof entry.previousVersion !== "number" ||
    typeof entry.createdAt !== "string"
  ) {
    throw new ApiError("Invalid handover audit entry returned.", "INVALID_RESPONSE");
  }
  return {
    id: entry.id,
    action: entry.action,
    reason: entry.reason,
    previousVersion: entry.previousVersion,
    createdAt: entry.createdAt,
  };
}

function readDetail(value: unknown): DamageHandoverDetail {
  const row = readObject(value);
  if (!Array.isArray(row.items)) throw new ApiError("Invalid handover items returned.", "INVALID_RESPONSE");
  return {
    ...readSummary(row),
    items: row.items.map(readLine),
    auditLogs: Array.isArray(row.auditLogs) ? row.auditLogs.map(readAuditEntry) : [],
  };
}

export function listPendingDamage(
  page = 1,
  options: { limit?: number; driverId?: string; productId?: string; startDate?: string; endDate?: string } = {},
  signal?: AbortSignal,
  screenCache = false,
) {
  const params = new URLSearchParams({ page: String(page), limit: String(options.limit ?? 50) });
  if (options.driverId) params.set("driverId", options.driverId);
  if (options.productId) params.set("productId", options.productId);
  if (options.startDate) params.set("startDate", options.startDate);
  if (options.endDate) params.set("endDate", options.endDate);

  return apiRequest(`/damage-handovers/pending?${params.toString()}`, payload => {
    const result = readObject(payload);
    const pagination = readObject(result.pagination);
    if (!Array.isArray(result.data) || typeof pagination.totalPages !== "number" || typeof pagination.total !== "number") {
      throw new ApiError("Invalid pending damaged stock list.", "INVALID_RESPONSE");
    }
    return {
      data: result.data.map(readPendingLine),
      total: pagination.total,
      totalPages: pagination.totalPages,
    };
  }, { signal, screenCache });
}

export function listDamageHandovers(
  page: number,
  options: { status?: "all" | DamageHandoverStatus; supplierId?: string; startDate?: string; endDate?: string } = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (options.status && options.status !== "all") params.set("status", options.status);
  if (options.supplierId) params.set("supplierId", options.supplierId);
  if (options.startDate) params.set("startDate", options.startDate);
  if (options.endDate) params.set("endDate", options.endDate);

  return apiScreenRead(`/damage-handovers?${params.toString()}`, payload => {
    const result = readObject(payload);
    const pagination = readObject(result.pagination);
    if (!Array.isArray(result.data) || typeof pagination.totalPages !== "number") {
      throw new ApiError("Invalid damage handover list.", "INVALID_RESPONSE");
    }
    return {
      data: result.data.map(readSummary),
      totalPages: pagination.totalPages,
    };
  }, signal);
}

export function getDamageHandover(id: string, signal?: AbortSignal): Promise<DamageHandoverDetail> {
  return apiScreenRead(`/damage-handovers/${encodeURIComponent(id)}`, payload => {
    return readDetail(readObject(payload).data);
  }, signal);
}

export function createDamageHandover(input: {
  businessDate: string;
  supplierId: string;
  idempotencyKey: string;
  reference: string;
  notes: string;
  items: { driverSaleId: string; productId: string; quantity: string; creditMinor: number }[];
}): Promise<DamageHandoverDetail> {
  const expected = {
    status: "recorded", version: 0, businessDate: input.businessDate, supplierId: input.supplierId,
    reference: input.reference.trim() || null, notes: input.notes.trim() || null, items: input.items,
  };
  return apiSave("/damage-handovers", payload => readDetail(readObject(payload).data), {
    method: "POST",
    retrySafe: true,
    confirmOnConflict: false,
    body: {
      businessDate: input.businessDate,
      supplierId: input.supplierId,
      idempotencyKey: input.idempotencyKey,
      ...(input.reference.trim() ? { reference: input.reference.trim() } : {}),
      ...(input.notes.trim() ? { notes: input.notes.trim() } : {}),
      items: input.items,
    },
    confirmation: {
      path: `/damage-handovers/by-request/${encodeURIComponent(input.idempotencyKey)}`,
      check: record => matchesSavedFields(record, expected) ? record : null,
    },
  });
}

export function cancelDamageHandover(id: string, reason: string, version?: number): Promise<DamageHandoverDetail> {
  const path = `/damage-handovers/${encodeURIComponent(id)}`;
  return apiSave(`${path}/cancel`, payload => {
    return readDetail(readObject(payload).data);
  }, {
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
