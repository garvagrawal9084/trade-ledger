import { apiRequest, ApiError, readObject } from "@/services/api";
import type { PurchaseDraft, purchaseTotals } from "./draft";

function readMinor(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new ApiError("Invalid invoice amount returned.", "INVALID_RESPONSE");
  return value;
}

export function getCreditBalance(supplierId: string, signal?: AbortSignal) {
  return apiRequest(`/purchases/credit-balance/${encodeURIComponent(supplierId)}`, payload => readMinor(readObject(readObject(payload).data).balanceMinor), { signal });
}

export function createPurchase(draft: PurchaseDraft, totals: ReturnType<typeof purchaseTotals>, idempotencyKey: string) {
  return apiRequest("/purchases", payload => {
    const data = readObject(readObject(payload).data);
    if (typeof data.invoiceNumber !== "string" || typeof data.id !== "string") throw new ApiError("Invalid invoice response.", "INVALID_RESPONSE");
    return { invoiceNumber: data.invoiceNumber, id: data.id, payable: readMinor(data.payableMinor), creditBalance: readMinor(data.creditBalanceMinor) };
  }, { method: "POST", body: {
    businessDate: draft.businessDate, supplierId: draft.supplier?.id, supplierInvoiceNumber: draft.supplierInvoiceNumber,
    idempotencyKey, creditAppliedMinor: totals.applied,
    items: totals.items.map(({ productId, quantity, damagedQuantity, unitPriceMinor, less, damageCreditMinor }) => ({ productId, quantity, damagedQuantity, unitPriceMinor, less, damageCreditMinor })),
  } });
}

export type PurchaseSummary = { id: string; invoiceNumber: string; businessDate: string; supplierName: string; status: string; netTotalMinor: number | null; payableMinor: number | null };
function readSummary(value: unknown): PurchaseSummary {
  const row = readObject(value);
  const { id, invoiceNumber, businessDate, supplierName, status } = row;
  if (typeof id !== "string" || typeof invoiceNumber !== "string" || typeof businessDate !== "string" || typeof supplierName !== "string" || typeof status !== "string") throw new ApiError("Invalid purchase record.", "INVALID_RESPONSE");
  return { id, invoiceNumber, businessDate, supplierName, status, netTotalMinor: row.netTotalMinor === null ? null : readMinor(row.netTotalMinor), payableMinor: row.payableMinor === null ? null : readMinor(row.payableMinor) };
}

export function listPurchases(page: number, signal?: AbortSignal) {
  return apiRequest(`/purchases?page=${page}&limit=20`, payload => {
    const result = readObject(payload);
    const pagination = readObject(result.pagination);
    if (!Array.isArray(result.data) || typeof pagination.totalPages !== "number") throw new ApiError("Invalid purchase list.", "INVALID_RESPONSE");
    return { data: result.data.map(readSummary), totalPages: pagination.totalPages };
  }, { signal });
}

export function getPurchase(id: string, signal?: AbortSignal) {
  return apiRequest(`/purchases/${encodeURIComponent(id)}`, payload => {
    const row = readObject(readObject(payload).data);
    if (!Array.isArray(row.items)) throw new ApiError("Invalid purchase items.", "INVALID_RESPONSE");
    return { ...readSummary(row), creditEarnedMinor: readMinor(row.creditEarnedMinor), creditAppliedMinor: readMinor(row.creditAppliedMinor), items: row.items.map(value => {
      const line = readObject(value);
      if (typeof line.productId !== "string" || typeof line.productName !== "string" || typeof line.quantity !== "string" || typeof line.damagedQuantity !== "string") throw new ApiError("Invalid purchase line.", "INVALID_RESPONSE");
      return { productId: line.productId, productName: line.productName, quantity: line.quantity, damagedQuantity: line.damagedQuantity, unitPriceMinor: readMinor(line.unitPriceMinor), totalAmountMinor: line.totalAmountMinor === null ? null : readMinor(line.totalAmountMinor), damageCreditMinor: readMinor(line.damageCreditMinor) };
    }) };
  }, { signal });
}
