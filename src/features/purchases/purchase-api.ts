import { apiRequest, ApiError, readObject } from "@/services/api";
import type { Discount } from "@/features/products/api";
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
      items: totals.suppliers[index].items.map(({ productId, quantity, crateCount, loosePieces, damagedQuantity, unitPriceMinor, less, damageCreditMinor }) => ({
        productId,
        quantity,
        ...(crateCount !== null ? { crateCount, loosePieces: loosePieces ?? 0 } : {}),
        damagedQuantity,
        unitPriceMinor,
        less,
        damageCreditMinor,
      })),
    })),
  } });
}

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
  return { ...readSupplier(row), items: readItems(row.items),
    netTotalMinor: row.netTotalMinor === null ? null : readMinor(row.netTotalMinor), payableMinor, paidMinor, outstandingMinor,
    creditEarnedMinor: readMinor(row.creditEarnedMinor), creditAppliedMinor: readMinor(row.creditAppliedMinor),
    creditBalanceMinor: row.creditBalanceMinor === null ? null : readMinor(row.creditBalanceMinor) };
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

export type PurchaseDetail = PurchaseSummary & {
  currency: string;
  grossTotalMinor: number | null;
  damageTotalMinor: number | null;
  discountTotalMinor: number | null;
  creditEarnedMinor: number;
  creditAppliedMinor: number;
  suppliers: PurchaseSupplierDetail[];
  payments: PurchasePaymentRef[];
};

export function readPurchaseDetail(value: unknown): PurchaseDetail {
  const row = readObject(value);
  const summary = readSummary(row);
  const currency = typeof row.currency === "string" && /^[A-Z]{3}$/.test(row.currency) ? row.currency : "INR";
  const creditEarnedMinor = readMinor(row.creditEarnedMinor);
  const creditAppliedMinor = readMinor(row.creditAppliedMinor);
  const suppliers = Array.isArray(row.suppliers) ? row.suppliers.map(readSupplierGroup) : [{
    supplierId: null, supplierName: summary.supplierName,
    supplierInvoiceNumber: typeof row.supplierInvoiceNumber === "string" ? row.supplierInvoiceNumber : null,
    items: readItems(row.items), netTotalMinor: summary.netTotalMinor, payableMinor: summary.payableMinor,
    paidMinor: summary.paidMinor, outstandingMinor: summary.outstandingMinor,
    creditEarnedMinor, creditAppliedMinor, creditBalanceMinor: null,
  }];
  return {
    ...summary,
    currency,
    grossTotalMinor: readOptionalMinor(row.grossTotalMinor),
    damageTotalMinor: readOptionalMinor(row.damageTotalMinor),
    discountTotalMinor: readOptionalMinor(row.discountTotalMinor),
    creditEarnedMinor,
    creditAppliedMinor,
    suppliers,
    payments: readPurchasePayments(row.payments),
  };
}

export function getPurchase(id: string, signal?: AbortSignal): Promise<PurchaseDetail> {
  return apiRequest(`/purchases/${encodeURIComponent(id)}`, payload => readPurchaseDetail(readObject(payload).data), { signal });
}
