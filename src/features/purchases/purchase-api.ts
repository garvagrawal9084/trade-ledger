import { apiRequest, ApiError, readObject } from "@/services/api";
import type { PurchaseDraft, purchaseTotals } from "./draft";

function readMinor(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new ApiError("Invalid invoice amount returned.", "INVALID_RESPONSE");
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

export function createPurchase(draft: PurchaseDraft, totals: ReturnType<typeof purchaseTotals>, idempotencyKey: string) {
  return apiRequest("/purchases", payload => {
    const data = readObject(readObject(payload).data);
    if (typeof data.invoiceNumber !== "string" || typeof data.id !== "string" || !Array.isArray(data.suppliers)) throw new ApiError("Invalid invoice response.", "INVALID_RESPONSE");
    const supplierInvoiceNumber = typeof data.supplierInvoiceNumber === "string" && data.supplierInvoiceNumber.trim() ? data.supplierInvoiceNumber.trim() : null;
    return { invoiceNumber: data.invoiceNumber, supplierInvoiceNumber, id: data.id, payable: readMinor(data.payableMinor), suppliers: data.suppliers.map(value => {
      const row = readObject(value);
      return { ...readSupplier(row), payableMinor: readMinor(row.payableMinor), creditBalanceMinor: readMinor(row.creditBalanceMinor) };
    }) };
  }, { method: "POST", body: {
    businessDate: draft.businessDate, idempotencyKey,
    ...(draft.invoiceNumber.trim() ? { supplierInvoiceNumber: draft.invoiceNumber.trim() } : {}),
    suppliers: draft.suppliers.map((group, index) => ({ supplierId: group.supplier.id,
      creditAppliedMinor: totals.suppliers[index].applied,
      items: totals.suppliers[index].items.map(({ productId, quantity, damagedQuantity, unitPriceMinor, less, damageCreditMinor }) => ({ productId, quantity, damagedQuantity, unitPriceMinor, less, damageCreditMinor })),
    })),
  } });
}

export type PurchaseSummary = { id: string; invoiceNumber: string; supplierInvoiceNumber: string | null; businessDate: string; supplierName: string; supplierCount: number; status: string; netTotalMinor: number | null; payableMinor: number | null };
function readSummary(value: unknown): PurchaseSummary {
  const row = readObject(value);
  const { id, invoiceNumber, businessDate, supplierName, status } = row;
  const supplierInvoiceNumber = typeof row.supplierInvoiceNumber === "string" && row.supplierInvoiceNumber.trim() ? row.supplierInvoiceNumber.trim() : null;
  const supplierCount = row.supplierCount === undefined ? 1 : row.supplierCount;
  if (typeof id !== "string" || typeof invoiceNumber !== "string" || typeof businessDate !== "string" || typeof supplierName !== "string" || typeof status !== "string" ||
    typeof supplierCount !== "number" || !Number.isSafeInteger(supplierCount) || supplierCount < 1) throw new ApiError("Invalid purchase record.", "INVALID_RESPONSE");
  return { id, invoiceNumber, supplierInvoiceNumber, businessDate, supplierName, supplierCount, status, netTotalMinor: row.netTotalMinor === null ? null : readMinor(row.netTotalMinor), payableMinor: row.payableMinor === null ? null : readMinor(row.payableMinor) };
}

export function listPurchases(page: number, signal?: AbortSignal) {
  return apiRequest(`/purchases?page=${page}&limit=20`, payload => {
    const result = readObject(payload);
    const pagination = readObject(result.pagination);
    if (!Array.isArray(result.data) || typeof pagination.totalPages !== "number") throw new ApiError("Invalid purchase list.", "INVALID_RESPONSE");
    return { data: result.data.map(readSummary), totalPages: pagination.totalPages };
  }, { signal });
}

function readOptionalMinor(value: unknown) {
  return value === null || value === undefined ? null : readMinor(value);
}

function readItems(value: unknown) {
  if (!Array.isArray(value)) throw new ApiError("Invalid purchase items.", "INVALID_RESPONSE");
  return value.map(value => {
    const line = readObject(value);
    if (typeof line.productId !== "string" || typeof line.productName !== "string" || typeof line.quantity !== "string" || typeof line.damagedQuantity !== "string") throw new ApiError("Invalid purchase line.", "INVALID_RESPONSE");
    return {
      productId: line.productId,
      productName: line.productName,
      unit: typeof line.unit === "string" && line.unit.trim() ? line.unit.trim() : null,
      quantity: line.quantity,
      damagedQuantity: line.damagedQuantity,
      unitPriceMinor: readMinor(line.unitPriceMinor),
      discountAmountMinor: readOptionalMinor(line.discountAmountMinor),
      totalAmountMinor: readOptionalMinor(line.totalAmountMinor),
      damageCreditMinor: readMinor(line.damageCreditMinor),
    };
  });
}

function readSupplierGroup(value: unknown) {
  const row = readObject(value);
  return { ...readSupplier(row), items: readItems(row.items),
    netTotalMinor: row.netTotalMinor === null ? null : readMinor(row.netTotalMinor), payableMinor: row.payableMinor === null ? null : readMinor(row.payableMinor),
    creditEarnedMinor: readMinor(row.creditEarnedMinor), creditAppliedMinor: readMinor(row.creditAppliedMinor),
    creditBalanceMinor: row.creditBalanceMinor === null ? null : readMinor(row.creditBalanceMinor) };
}

export function getPurchase(id: string, signal?: AbortSignal) {
  return apiRequest(`/purchases/${encodeURIComponent(id)}`, payload => {
    const row = readObject(readObject(payload).data);
    const summary = readSummary(row);
    const creditEarnedMinor = readMinor(row.creditEarnedMinor);
    const creditAppliedMinor = readMinor(row.creditAppliedMinor);
    const suppliers = Array.isArray(row.suppliers) ? row.suppliers.map(readSupplierGroup) : [{
      supplierId: null, supplierName: summary.supplierName,
      supplierInvoiceNumber: typeof row.supplierInvoiceNumber === "string" ? row.supplierInvoiceNumber : null,
      items: readItems(row.items), netTotalMinor: summary.netTotalMinor, payableMinor: summary.payableMinor,
      creditEarnedMinor, creditAppliedMinor, creditBalanceMinor: null,
    }];
    return {
      ...summary,
      grossTotalMinor: readOptionalMinor(row.grossTotalMinor),
      discountTotalMinor: readOptionalMinor(row.discountTotalMinor),
      creditEarnedMinor,
      creditAppliedMinor,
      suppliers,
    };
  }, { signal });
}
