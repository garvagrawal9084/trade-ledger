import { apiRequest, apiSave, apiScreenRead, ApiError, readObject } from "@/services/api";
import { confirmVersionedRecord, hasMatchingAudit, matchesSavedFields } from "@/services/save-confirmation";
import type { Discount } from "@/features/products/api";
import { moneyInput, signedMoneyInput } from "@/utils/money";
import type { PurchaseDraft, purchaseTotals } from "./draft";

function readMinor(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new ApiError("Invalid invoice amount returned.", "INVALID_RESPONSE");
  return value;
}

function readOptionalZeroMinor(value: unknown) {
  return value === undefined || value === null ? 0 : readMinor(value);
}

function readSignedMinor(value: unknown) {
  if (value === undefined || value === null) return 0;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new ApiError("Invalid adjustment amount returned.", "INVALID_RESPONSE");
  return value;
}

function readSupplier(value: unknown) {
  const supplier = readObject(value);
  if ((supplier.supplierId !== null && typeof supplier.supplierId !== "string") || typeof supplier.supplierName !== "string" ||
    (supplier.supplierInvoiceNumber !== null && typeof supplier.supplierInvoiceNumber !== "string")) throw new ApiError("Invalid purchase supplier.", "INVALID_RESPONSE");
  return { supplierId: supplier.supplierId, supplierName: supplier.supplierName, supplierInvoiceNumber: supplier.supplierInvoiceNumber };
}

export function getCreditBalance(supplierId: string, signal?: AbortSignal) {
  return apiRequest(`/purchases/credit-balance/${encodeURIComponent(supplierId)}`, payload => readMinor(readObject(readObject(payload).data).balanceMinor), { signal });
}

function serializeSuppliersBody(draft: PurchaseDraft, totals: ReturnType<typeof purchaseTotals>) {
  return draft.suppliers.map((group, index) => {
    const supplierTotals = totals.suppliers[index];
    return {
      supplierId: group.supplier.id,
      creditAppliedMinor: supplierTotals.applied,
      ...(supplierTotals.tradeDiscount1 > 0 ? { tradeDiscount1Minor: supplierTotals.tradeDiscount1 } : {}),
      ...(supplierTotals.tradeDiscount2 > 0 ? { tradeDiscount2Minor: supplierTotals.tradeDiscount2 } : {}),
      ...(supplierTotals.roundOff !== 0 ? { roundOffMinor: supplierTotals.roundOff } : {}),
      items: supplierTotals.items.map(({ productId, quantity, crateCount, loosePieces, damagedQuantity, unitPriceMinor, less, damageCreditMinor }) => ({
        productId,
        quantity,
        ...(crateCount !== null ? { crateCount, loosePieces: loosePieces ?? 0 } : {}),
        damagedQuantity,
        unitPriceMinor,
        less,
        damageCreditMinor,
      })),
    };
  });
}

function readCreatedPurchase(payload: unknown) {
  const data = readObject(readObject(payload).data);
  if (typeof data.invoiceNumber !== "string" || typeof data.id !== "string" || !Array.isArray(data.suppliers)) throw new ApiError("Invalid invoice response.", "INVALID_RESPONSE");
  const supplierInvoiceNumber = typeof data.supplierInvoiceNumber === "string" && data.supplierInvoiceNumber.trim() ? data.supplierInvoiceNumber.trim() : null;
  return { invoiceNumber: data.invoiceNumber, supplierInvoiceNumber, id: data.id, payable: readMinor(data.payableMinor), suppliers: data.suppliers.map(value => {
    const row = readObject(value);
    return { ...readSupplier(row), payableMinor: readMinor(row.payableMinor), creditBalanceMinor: readMinor(row.creditBalanceMinor) };
  }) };
}

function purchaseConfirmationFields(draft: PurchaseDraft, suppliers: ReturnType<typeof serializeSuppliersBody>) {
  return {
    status: "finalized",
    businessDate: draft.businessDate,
    supplierInvoiceNumber: draft.invoiceNumber.trim() || null,
    suppliers: suppliers.map(supplier => ({
      tradeDiscount1Minor: 0,
      tradeDiscount2Minor: 0,
      roundOffMinor: 0,
      ...supplier,
      items: supplier.items.map(item => ({ crateCount: null, loosePieces: null, ...item })),
    })),
  };
}

export function createPurchase(draft: PurchaseDraft, totals: ReturnType<typeof purchaseTotals>, idempotencyKey: string) {
  const suppliers = serializeSuppliersBody(draft, totals);
  const expected = { ...purchaseConfirmationFields(draft, suppliers), version: 0 };
  return apiSave("/purchases", readCreatedPurchase, {
    method: "POST", retrySafe: true, confirmOnConflict: false,
    body: {
      businessDate: draft.businessDate, idempotencyKey,
      ...(draft.invoiceNumber.trim() ? { supplierInvoiceNumber: draft.invoiceNumber.trim() } : {}),
      suppliers,
    },
    confirmation: {
      path: `/purchases/by-request/${encodeURIComponent(idempotencyKey)}`,
      decode: payload => matchesSavedFields(readPurchaseDetail(readObject(payload).data), expected) ? readCreatedPurchase(payload) : null,
    },
  });
}

export function editPurchase(
  id: string,
  version: number,
  draft: PurchaseDraft,
  totals: ReturnType<typeof purchaseTotals>,
  reason: string,
): Promise<PurchaseDetail> {
  const path = `/purchases/${encodeURIComponent(id)}`;
  const supplierInvoiceNumber = draft.invoiceNumber.trim();
  const suppliers = serializeSuppliersBody(draft, totals);
  const expected = purchaseConfirmationFields(draft, suppliers);
  return apiSave(path, payload => readPurchaseDetail(readObject(payload).data), {
    method: "PATCH",
    retrySafe: true,
    body: {
      version,
      businessDate: draft.businessDate,
      ...(supplierInvoiceNumber ? { supplierInvoiceNumber } : {}),
      reason: reason.trim(),
      suppliers,
    },
    confirmation: {
      path,
      check: record => confirmVersionedRecord(record, id, version,
        matchesSavedFields(record, expected) && hasMatchingAudit(record, "corrected", reason.trim(), version)),
    },
  });
}

export function cancelPurchase(id: string, reason: string, version?: number): Promise<PurchaseDetail> {
  const path = `/purchases/${encodeURIComponent(id)}`;
  return apiSave(`${path}/cancel`, payload => readPurchaseDetail(readObject(payload).data), {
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

export type PurchaseStatus = "draft" | "finalized" | "cancelled";

export type PurchaseListFilters = {
  status?: "all" | PurchaseStatus;
  businessDate?: string;
  startDate?: string;
  endDate?: string;
  supplierId?: string;
  productId?: string;
  invoiceNumber?: string;
};

export type PurchaseSummary = {
  id: string;
  invoiceNumber: string;
  supplierInvoiceNumber: string | null;
  businessDate: string;
  supplierName: string;
  supplierCount: number;
  status: string;
  netTotalMinor: number | null;
  payableMinor: number | null;
  paidMinor: number;
  outstandingMinor: number | null;
};

function readSummary(value: unknown): PurchaseSummary {
  const row = readObject(value);
  const { id, invoiceNumber, businessDate, supplierName, status } = row;
  const supplierInvoiceNumber = typeof row.supplierInvoiceNumber === "string" && row.supplierInvoiceNumber.trim() ? row.supplierInvoiceNumber.trim() : null;
  const supplierCount = row.supplierCount === undefined ? 1 : row.supplierCount;
  if (typeof id !== "string" || typeof invoiceNumber !== "string" || typeof businessDate !== "string" || typeof supplierName !== "string" || typeof status !== "string" ||
    typeof supplierCount !== "number" || !Number.isSafeInteger(supplierCount) || supplierCount < 1) throw new ApiError("Invalid purchase record.", "INVALID_RESPONSE");
  const payableMinor = row.payableMinor === null ? null : readMinor(row.payableMinor);
  const paidMinor = row.paidMinor === undefined ? 0 : readMinor(row.paidMinor);
  const outstandingMinor = row.outstandingMinor === undefined ? payableMinor : (row.outstandingMinor === null ? null : readMinor(row.outstandingMinor));
  return { id, invoiceNumber, supplierInvoiceNumber, businessDate, supplierName, supplierCount, status, netTotalMinor: row.netTotalMinor === null ? null : readMinor(row.netTotalMinor), payableMinor, paidMinor, outstandingMinor };
}

export function listPurchases(
  page: number,
  filtersOrSignal?: PurchaseListFilters | AbortSignal,
  maybeSignal?: AbortSignal,
) {
  const isSignal = filtersOrSignal instanceof AbortSignal;
  const filters: PurchaseListFilters = isSignal || !filtersOrSignal ? {} : filtersOrSignal;
  const signal = isSignal ? filtersOrSignal : maybeSignal;
  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (filters.status && filters.status !== "all") params.set("status", filters.status);
  if (filters.businessDate) params.set("businessDate", filters.businessDate);
  if (filters.startDate) params.set("startDate", filters.startDate);
  if (filters.endDate) params.set("endDate", filters.endDate);
  if (filters.supplierId) params.set("supplierId", filters.supplierId);
  if (filters.productId) params.set("productId", filters.productId);
  if (filters.invoiceNumber?.trim()) params.set("invoiceNumber", filters.invoiceNumber.trim());

  return apiScreenRead(`/purchases?${params.toString()}`, payload => {
    const result = readObject(payload);
    const pagination = readObject(result.pagination);
    if (!Array.isArray(result.data) || typeof pagination.totalPages !== "number") throw new ApiError("Invalid purchase list.", "INVALID_RESPONSE");
    return {
      data: result.data.map(readSummary),
      totalPages: pagination.totalPages,
      total: typeof pagination.total === "number" ? pagination.total : result.data.length,
    };
  }, signal);
}

function readOptionalMinor(value: unknown) {
  return value === null || value === undefined ? null : readMinor(value);
}

function readOptionalDiscount(value: unknown): Discount | null {
  if (value === null || value === undefined) return null;
  const discount = readObject(value);
  if (discount.type === "none") return { type: "none", percentage: null, amountMinor: null };
  if (discount.type === "percentage" && typeof discount.percentage === "string") {
    return { type: "percentage", percentage: discount.percentage, amountMinor: null };
  }
  if ((discount.type === "perUnit" || discount.type === "fixedLine") &&
    typeof discount.amountMinor === "number" && Number.isSafeInteger(discount.amountMinor) && discount.amountMinor >= 0) {
    return { type: discount.type, percentage: null, amountMinor: discount.amountMinor };
  }
  throw new ApiError("Invalid purchase discount returned.", "INVALID_RESPONSE");
}

function readOptionalDamageTreatment(value: unknown): "reportedOnly" | "credited" | null {
  if (value === null || value === undefined) return null;
  if (value === "reportedOnly" || value === "credited") return value;
  throw new ApiError("Invalid damage treatment returned.", "INVALID_RESPONSE");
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

export type PurchaseLineDetail = {
  productId: string;
  productName: string;
  unit: string | null;
  piecesPerCrate?: number | null;
  crateCount?: number | null;
  loosePieces?: number | null;
  quantity: string;
  damagedQuantity: string;
  unitPriceMinor: number;
  less: Discount | null;
  damageTreatment: "reportedOnly" | "credited" | null;
  grossAmountMinor: number | null;
  damageDeductionMinor: number | null;
  discountAmountMinor: number | null;
  totalAmountMinor: number | null;
  damageCreditMinor: number;
};

function readItems(value: unknown): PurchaseLineDetail[] {
  if (!Array.isArray(value)) throw new ApiError("Invalid purchase items.", "INVALID_RESPONSE");
  return value.map(value => {
    const line = readObject(value);
    if (typeof line.productId !== "string" || typeof line.productName !== "string" || typeof line.quantity !== "string" || typeof line.damagedQuantity !== "string") throw new ApiError("Invalid purchase line.", "INVALID_RESPONSE");
    return {
      productId: line.productId,
      productName: line.productName,
      unit: typeof line.unit === "string" && line.unit.trim() ? line.unit.trim() : null,
      piecesPerCrate: readOptionalPositiveInt(line.piecesPerCrate),
      crateCount: readOptionalNonnegativeInt(line.crateCount),
      loosePieces: readOptionalNonnegativeInt(line.loosePieces),
      quantity: line.quantity,
      damagedQuantity: line.damagedQuantity,
      unitPriceMinor: readMinor(line.unitPriceMinor),
      less: readOptionalDiscount(line.less),
      damageTreatment: readOptionalDamageTreatment(line.damageTreatment),
      grossAmountMinor: readOptionalMinor(line.grossAmountMinor),
      damageDeductionMinor: readOptionalMinor(line.damageDeductionMinor),
      discountAmountMinor: readOptionalMinor(line.discountAmountMinor),
      totalAmountMinor: readOptionalMinor(line.totalAmountMinor),
      damageCreditMinor: readMinor(line.damageCreditMinor),
    };
  });
}

export type PurchaseSupplierDetail = {
  supplierId: string | null;
  supplierName: string;
  supplierInvoiceNumber: string | null;
  tradeDiscount1Minor: number;
  tradeDiscount2Minor: number;
  roundOffMinor: number;
  items: PurchaseLineDetail[];
  netTotalMinor: number | null;
  payableMinor: number | null;
  paidMinor: number;
  outstandingMinor: number | null;
  creditEarnedMinor: number;
  creditAppliedMinor: number;
  creditBalanceMinor: number | null;
};

function readSupplierGroup(value: unknown): PurchaseSupplierDetail {
  const row = readObject(value);
  const payableMinor = row.payableMinor === null ? null : readMinor(row.payableMinor);
  const paidMinor = row.paidMinor === undefined ? 0 : readMinor(row.paidMinor);
  const outstandingMinor = row.outstandingMinor === undefined ? payableMinor : (row.outstandingMinor === null ? null : readMinor(row.outstandingMinor));
  return {
    ...readSupplier(row),
    tradeDiscount1Minor: readOptionalZeroMinor(row.tradeDiscount1Minor),
    tradeDiscount2Minor: readOptionalZeroMinor(row.tradeDiscount2Minor),
    roundOffMinor: readSignedMinor(row.roundOffMinor),
    items: readItems(row.items),
    netTotalMinor: row.netTotalMinor === null ? null : readMinor(row.netTotalMinor),
    payableMinor,
    paidMinor,
    outstandingMinor,
    creditEarnedMinor: readMinor(row.creditEarnedMinor),
    creditAppliedMinor: readMinor(row.creditAppliedMinor),
    creditBalanceMinor: row.creditBalanceMinor === null ? null : readMinor(row.creditBalanceMinor),
  };
}

export type PurchasePaymentRef = {
  id: string;
  receiptNumber: string;
  businessDate: string;
  supplierId: string | null;
  supplierName: string | null;
  amountMinor: number;
  allocatedMinor: number;
};

export type PurchaseAuditEntry = {
  id: string;
  action: "corrected" | "cancelled";
  reason: string;
  previousVersion: number;
  createdAt: string;
};

function readPurchasePayments(value: unknown): PurchasePaymentRef[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new ApiError("Invalid purchase payments.", "INVALID_RESPONSE");
  return value.map(entry => {
    const row = readObject(entry);
    if (typeof row.id !== "string" || typeof row.receiptNumber !== "string" || typeof row.businessDate !== "string") {
      throw new ApiError("Invalid purchase payment receipt.", "INVALID_RESPONSE");
    }
    return {
      id: row.id,
      receiptNumber: row.receiptNumber,
      businessDate: row.businessDate,
      supplierId: typeof row.supplierId === "string" ? row.supplierId : null,
      supplierName: typeof row.supplierName === "string" ? row.supplierName : null,
      amountMinor: readMinor(row.amountMinor),
      allocatedMinor: readMinor(row.allocatedMinor),
    };
  });
}

function readAuditEntries(value: unknown): PurchaseAuditEntry[] {
  if (!Array.isArray(value)) return [];
  return value.map(raw => {
    const entry = readObject(raw);
    if (
      typeof entry.id !== "string" ||
      (entry.action !== "corrected" && entry.action !== "cancelled") ||
      typeof entry.reason !== "string" ||
      typeof entry.previousVersion !== "number" ||
      !Number.isSafeInteger(entry.previousVersion) ||
      typeof entry.createdAt !== "string"
    ) {
      throw new ApiError("Invalid purchase history entry returned.", "INVALID_RESPONSE");
    }
    return {
      id: entry.id,
      action: entry.action,
      reason: entry.reason,
      previousVersion: entry.previousVersion,
      createdAt: entry.createdAt,
    };
  });
}

export type PurchaseDetail = PurchaseSummary & {
  currency: string;
  version: number;
  grossTotalMinor: number | null;
  damageTotalMinor: number | null;
  discountTotalMinor: number | null;
  tradeDiscount1TotalMinor: number;
  tradeDiscount2TotalMinor: number;
  roundOffTotalMinor: number;
  creditEarnedMinor: number;
  creditAppliedMinor: number;
  suppliers: PurchaseSupplierDetail[];
  payments: PurchasePaymentRef[];
  auditLogs: PurchaseAuditEntry[];
};

export function readPurchaseDetail(value: unknown): PurchaseDetail {
  const row = readObject(value);
  const summary = readSummary(row);
  const currency = typeof row.currency === "string" && /^[A-Z]{3}$/.test(row.currency) ? row.currency : "INR";
  const version = typeof row.version === "number" && Number.isSafeInteger(row.version) && row.version >= 0 ? row.version : 0;
  const creditEarnedMinor = readMinor(row.creditEarnedMinor);
  const creditAppliedMinor = readMinor(row.creditAppliedMinor);
  const tradeDiscount1TotalMinor = readOptionalZeroMinor(row.tradeDiscount1TotalMinor);
  const tradeDiscount2TotalMinor = readOptionalZeroMinor(row.tradeDiscount2TotalMinor);
  const roundOffTotalMinor = readSignedMinor(row.roundOffTotalMinor);
  const suppliers = Array.isArray(row.suppliers) ? row.suppliers.map(readSupplierGroup) : [{
    supplierId: null, supplierName: summary.supplierName,
    supplierInvoiceNumber: typeof row.supplierInvoiceNumber === "string" ? row.supplierInvoiceNumber : null,
    tradeDiscount1Minor: tradeDiscount1TotalMinor,
    tradeDiscount2Minor: tradeDiscount2TotalMinor,
    roundOffMinor: roundOffTotalMinor,
    items: readItems(row.items), netTotalMinor: summary.netTotalMinor, payableMinor: summary.payableMinor,
    paidMinor: summary.paidMinor, outstandingMinor: summary.outstandingMinor,
    creditEarnedMinor, creditAppliedMinor, creditBalanceMinor: null,
  }];
  return {
    ...summary,
    currency,
    version,
    grossTotalMinor: readOptionalMinor(row.grossTotalMinor),
    damageTotalMinor: readOptionalMinor(row.damageTotalMinor),
    discountTotalMinor: readOptionalMinor(row.discountTotalMinor),
    tradeDiscount1TotalMinor,
    tradeDiscount2TotalMinor,
    roundOffTotalMinor,
    creditEarnedMinor,
    creditAppliedMinor,
    suppliers,
    payments: readPurchasePayments(row.payments),
    auditLogs: readAuditEntries(row.auditLogs),
  };
}

export function createEditDraftFromPurchase(detail: PurchaseDetail): PurchaseDraft {
  return {
    businessDate: detail.businessDate,
    invoiceNumber: detail.supplierInvoiceNumber ?? "",
    suppliers: detail.suppliers
      .filter(supplier => supplier.supplierId !== null)
      .map(supplier => ({
        supplier: { id: supplier.supplierId!, name: supplier.supplierName },
        creditApplied: moneyInput(supplier.creditAppliedMinor),
        tradeDiscount1: moneyInput(supplier.tradeDiscount1Minor),
        tradeDiscount2: moneyInput(supplier.tradeDiscount2Minor),
        roundOff: signedMoneyInput(supplier.roundOffMinor),
        lines: supplier.items.map(item => ({
          supplierPriceId: `${supplier.supplierId}:${item.productId}`,
          productId: item.productId,
          productName: item.productName,
          unit: item.unit,
          piecesPerCrate: item.piecesPerCrate ?? null,
          crateCount: item.crateCount !== null && item.crateCount !== undefined ? String(item.crateCount) : "",
          loosePieces: item.loosePieces !== null && item.loosePieces !== undefined ? String(item.loosePieces) : "0",
          unitPrice: moneyInput(item.unitPriceMinor),
          quantity: item.quantity,
          damagedQuantity: item.damagedQuantity,
          discountMode: item.less?.type ?? "none",
          discountValue:
            item.less?.type === "percentage"
              ? item.less.percentage
              : item.less?.type === "perUnit" || item.less?.type === "fixedLine"
                ? moneyInput(item.less.amountMinor)
                : "",
          damageCredit: moneyInput(item.damageCreditMinor),
        })),
      })),
  };
}

export function getPurchase(id: string, signal?: AbortSignal): Promise<PurchaseDetail> {
  return apiScreenRead(`/purchases/${encodeURIComponent(id)}`, payload => readPurchaseDetail(readObject(payload).data), signal);
}
