import { apiRequest, apiSave, apiScreenRead, ApiError, readObject } from "@/services/api";
import { matchesSavedFields, saveConflict } from "@/services/save-confirmation";

function readMinor(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ApiError("Invalid payment amount returned.", "INVALID_RESPONSE");
  }
  return value;
}

function readOptionalString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export type PaymentStatus = "recorded" | "cancelled";

export type OutstandingInvoice = {
  purchaseId: string;
  invoiceNumber: string;
  supplierInvoiceNumber: string | null;
  businessDate: string;
  supplierCount: number;
  payableMinor: number;
  paidMinor: number;
  outstandingMinor: number;
};

export type OutstandingResponse = {
  supplierId: string;
  supplierName: string;
  active: boolean;
  totalOutstandingMinor: number;
  invoices: OutstandingInvoice[];
};

export type PaymentSummary = {
  id: string;
  receiptNumber: string;
  businessDate: string;
  supplierId: string | null;
  supplierName: string | null;
  currency: string;
  amountMinor: number;
  allocationCount: number;
  reference: string | null;
  notes: string | null;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
};

export type PaymentAllocationDetail = {
  purchaseId: string;
  amountMinor: number;
  invoiceNumber: string | null;
  supplierInvoiceNumber: string | null;
  businessDate: string | null;
  payableMinor: number | null;
};

export type PaymentDetail = PaymentSummary & {
  allocations: PaymentAllocationDetail[];
  cancellation: { reason: string; cancelledAt: string } | null;
};

function readStatus(value: unknown): PaymentStatus {
  if (value === "recorded" || value === "cancelled") return value;
  throw new ApiError("Invalid payment status.", "INVALID_RESPONSE");
}

function readPaymentSummary(value: unknown): PaymentSummary {
  const row = readObject(value);
  if (
    typeof row.id !== "string" ||
    typeof row.receiptNumber !== "string" ||
    typeof row.businessDate !== "string" ||
    typeof row.currency !== "string" ||
    typeof row.createdAt !== "string" ||
    typeof row.updatedAt !== "string" ||
    typeof row.allocationCount !== "number" ||
    !Number.isSafeInteger(row.allocationCount) ||
    row.allocationCount < 0
  ) {
    throw new ApiError("Invalid payment record.", "INVALID_RESPONSE");
  }
  return {
    id: row.id,
    receiptNumber: row.receiptNumber,
    businessDate: row.businessDate,
    supplierId: readOptionalString(row.supplierId),
    supplierName: readOptionalString(row.supplierName),
    currency: row.currency,
    amountMinor: readMinor(row.amountMinor),
    allocationCount: row.allocationCount,
    reference: readOptionalString(row.reference),
    notes: readOptionalString(row.notes),
    status: readStatus(row.status),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function readAllocationDetail(value: unknown): PaymentAllocationDetail {
  const row = readObject(value);
  if (typeof row.purchaseId !== "string") {
    throw new ApiError("Invalid payment allocation.", "INVALID_RESPONSE");
  }
  return {
    purchaseId: row.purchaseId,
    amountMinor: readMinor(row.amountMinor),
    invoiceNumber: readOptionalString(row.invoiceNumber),
    supplierInvoiceNumber: readOptionalString(row.supplierInvoiceNumber),
    businessDate: readOptionalString(row.businessDate),
    payableMinor: row.payableMinor === null || row.payableMinor === undefined ? null : readMinor(row.payableMinor),
  };
}

function readPaymentDetail(value: unknown): PaymentDetail {
  const row = readObject(value);
  if (!Array.isArray(row.allocations)) {
    throw new ApiError("Invalid payment allocations.", "INVALID_RESPONSE");
  }
  let cancellation: PaymentDetail["cancellation"] = null;
  if (row.cancellation !== null && row.cancellation !== undefined) {
    const cancel = readObject(row.cancellation);
    if (typeof cancel.reason !== "string" || typeof cancel.cancelledAt !== "string") {
      throw new ApiError("Invalid cancellation metadata.", "INVALID_RESPONSE");
    }
    cancellation = { reason: cancel.reason, cancelledAt: cancel.cancelledAt };
  }
  return {
    ...readPaymentSummary(row),
    allocations: row.allocations.map(readAllocationDetail),
    cancellation,
  };
}

export function getOutstandingInvoices(supplierId: string, signal?: AbortSignal) {
  return apiRequest(
    `/payments/outstanding?supplierId=${encodeURIComponent(supplierId)}`,
    payload => {
      const data = readObject(readObject(payload).data);
      if (
        typeof data.supplierId !== "string" ||
        typeof data.supplierName !== "string" ||
        typeof data.active !== "boolean" ||
        !Array.isArray(data.invoices)
      ) {
        throw new ApiError("Invalid outstanding balance response.", "INVALID_RESPONSE");
      }
      return {
        supplierId: data.supplierId,
        supplierName: data.supplierName,
        active: data.active,
        totalOutstandingMinor: readMinor(data.totalOutstandingMinor),
        invoices: data.invoices.map(entry => {
          const row = readObject(entry);
          if (
            typeof row.purchaseId !== "string" ||
            typeof row.invoiceNumber !== "string" ||
            typeof row.businessDate !== "string" ||
            typeof row.supplierCount !== "number" ||
            !Number.isSafeInteger(row.supplierCount) ||
            row.supplierCount < 1
          ) {
            throw new ApiError("Invalid outstanding invoice.", "INVALID_RESPONSE");
          }
          return {
            purchaseId: row.purchaseId,
            invoiceNumber: row.invoiceNumber,
            supplierInvoiceNumber: readOptionalString(row.supplierInvoiceNumber),
            businessDate: row.businessDate,
            supplierCount: row.supplierCount,
            payableMinor: readMinor(row.payableMinor),
            paidMinor: readMinor(row.paidMinor),
            outstandingMinor: readMinor(row.outstandingMinor),
          };
        }),
      } satisfies OutstandingResponse;
    },
    { signal },
  );
}

export function listPayments(
  page: number,
  options: { status?: "all" | PaymentStatus; supplierId?: string } = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (options.status && options.status !== "all") params.set("status", options.status);
  if (options.supplierId) params.set("supplierId", options.supplierId);
  return apiScreenRead(
    `/payments?${params.toString()}`,
    payload => {
      const result = readObject(payload);
      const pagination = readObject(result.pagination);
      if (!Array.isArray(result.data) || typeof pagination.totalPages !== "number") {
        throw new ApiError("Invalid payment list.", "INVALID_RESPONSE");
      }
      return {
        data: result.data.map(readPaymentSummary),
        totalPages: pagination.totalPages,
      };
    },
    signal,
  );
}

export function getPayment(id: string, signal?: AbortSignal) {
  return apiScreenRead(
    `/payments/${encodeURIComponent(id)}`,
    payload => readPaymentDetail(readObject(payload).data),
    signal,
  );
}

export function createPayment(body: {
  businessDate: string;
  supplierId: string;
  idempotencyKey: string;
  amountMinor: number;
  allocations: { purchaseId: string; amountMinor: number }[];
  reference?: string;
  notes?: string;
}) {
  const expected = {
    status: "recorded", businessDate: body.businessDate, supplierId: body.supplierId,
    amountMinor: body.amountMinor, allocations: body.allocations,
    reference: body.reference?.trim() || null, notes: body.notes?.trim() || null,
  };
  return apiSave(
    "/payments",
    payload => readPaymentDetail(readObject(payload).data),
    {
      method: "POST", body, retrySafe: true, confirmOnConflict: false,
      confirmation: {
        path: `/payments/by-request/${encodeURIComponent(body.idempotencyKey)}`,
        check: record => matchesSavedFields(record, expected) ? record : null,
      },
    },
  );
}

export function cancelPayment(id: string, reason: string) {
  const path = `/payments/${encodeURIComponent(id)}`;
  return apiSave(
    `${path}/cancel`,
    payload => readPaymentDetail(readObject(payload).data),
    {
      method: "POST", body: { reason }, retrySafe: true,
      confirmation: {
        path,
        check: record => {
          if (record.id !== id) throw new ApiError("The backend returned a different payment.", "INVALID_RESPONSE");
          if (record.status !== "cancelled") return null;
          if (record.cancellation?.reason !== reason.trim()) throw saveConflict();
          return record;
        },
      },
    },
  );
}
