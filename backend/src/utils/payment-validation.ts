import { invalidInput } from "./api-error.ts";

export type PaymentAllocationInput = {
  purchaseId: string;
  amountMinor: number;
};

export type PaymentInput = {
  businessDate: string;
  supplierId: string;
  idempotencyKey: string;
  amountMinor: number;
  allocations: PaymentAllocationInput[];
  reference: string;
  notes: string;
};

export type PaymentListOptions = {
  page: number;
  limit: number;
  supplierId?: string;
  purchaseId?: string;
  status: "all" | "recorded" | "cancelled";
  businessDate?: string;
};

function readObject(value: unknown, label = "Expected an object."): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalidInput(label);
  return value as Record<string, unknown>;
}

function allowFields(input: Record<string, unknown>, allowed: string[], label: string) {
  if (Object.keys(input).some(key => !allowed.includes(key))) {
    throw invalidInput(`Unknown ${label} field.`);
  }
}

export function isValidObjectId(value: unknown): value is string {
  return typeof value === "string" && /^[a-fA-F0-9]{24}$/.test(value);
}

function readObjectId(value: unknown, field: string) {
  if (!isValidObjectId(value)) throw invalidInput(`${field} must be a valid MongoDB ObjectId.`);
  return value.toLowerCase();
}

export function isValidBusinessDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function positiveMoney(value: unknown, field: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw invalidInput(`${field} must be a positive integer in minor units.`);
  }
  return value;
}

function optionalText(value: unknown, field: string, maxLength: number) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw invalidInput(`${field} must be a string.`);
  const trimmed = value.trim();
  if (trimmed.length > maxLength) throw invalidInput(`${field} must be at most ${maxLength} characters.`);
  return trimmed;
}

function positiveInteger(value: unknown, field: string, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw invalidInput(`${field} must be a positive integer.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw invalidInput(`${field} must be a positive integer.`);
  }
  return parsed;
}

export function parsePaymentInput(body: unknown): PaymentInput {
  const input = readObject(body);
  allowFields(
    input,
    ["businessDate", "supplierId", "idempotencyKey", "amountMinor", "allocations", "reference", "notes"],
    "payment",
  );

  if (!isValidBusinessDate(input.businessDate)) throw invalidInput("Enter a valid payment date.");
  const supplierId = readObjectId(input.supplierId, "supplierId");

  if (typeof input.idempotencyKey !== "string" || !input.idempotencyKey.trim() || input.idempotencyKey.trim().length > 200) {
    throw invalidInput("A payment request ID is required.");
  }
  const idempotencyKey = input.idempotencyKey.trim();
  const amountMinor = positiveMoney(input.amountMinor, "amountMinor");

  if (!Array.isArray(input.allocations) || !input.allocations.length) {
    throw invalidInput("Select at least one purchase invoice to pay.");
  }

  const seenPurchaseIds = new Set<string>();
  let allocatedMinor = 0n;
  const allocations = input.allocations.map(entry => {
    const row = readObject(entry, "Each allocation must be an object.");
    allowFields(row, ["purchaseId", "amountMinor"], "allocation");
    const purchaseId = readObjectId(row.purchaseId, "purchaseId");
    if (seenPurchaseIds.has(purchaseId)) {
      throw invalidInput("An invoice can appear only once per payment.");
    }
    seenPurchaseIds.add(purchaseId);
    const allocationMinor = positiveMoney(row.amountMinor, "allocation amountMinor");
    allocatedMinor += BigInt(allocationMinor);
    return { purchaseId, amountMinor: allocationMinor };
  });

  if (allocatedMinor !== BigInt(amountMinor)) {
    throw invalidInput("Allocated invoice amounts must exactly match the payment amount. Overpayments and unallocated payments are not allowed.");
  }

  return {
    businessDate: input.businessDate,
    supplierId,
    idempotencyKey,
    amountMinor,
    allocations,
    reference: optionalText(input.reference, "reference", 200),
    notes: optionalText(input.notes, "notes", 500),
  };
}

export function parsePaymentListOptions(query: unknown): PaymentListOptions {
  const input = readObject(query, "Query parameters must be an object.");
  allowFields(input, ["page", "limit", "supplierId", "purchaseId", "status", "businessDate"], "query");

  const status = input.status === undefined ? "all" : input.status;
  if (status !== "all" && status !== "recorded" && status !== "cancelled") {
    throw invalidInput("status must be all, recorded or cancelled.");
  }

  const page = positiveInteger(input.page, "page", 1);
  const limit = positiveInteger(input.limit, "limit", 20);
  if (limit > 100) throw invalidInput("limit cannot exceed 100.");
  if (!Number.isSafeInteger((page - 1) * limit)) {
    throw invalidInput("page is outside the supported range.");
  }

  const supplierId = input.supplierId === undefined ? undefined : readObjectId(input.supplierId, "supplierId");
  const purchaseId = input.purchaseId === undefined ? undefined : readObjectId(input.purchaseId, "purchaseId");
  let businessDate: string | undefined;
  if (input.businessDate !== undefined) {
    if (!isValidBusinessDate(input.businessDate)) throw invalidInput("Enter a valid business date filter.");
    businessDate = input.businessDate;
  }

  return { page, limit, supplierId, purchaseId, status, businessDate };
}

export function parseCancelPaymentInput(body: unknown) {
  const input = readObject(body);
  allowFields(input, ["reason"], "cancellation");
  if (typeof input.reason !== "string" || !input.reason.trim()) {
    throw invalidInput("Enter a reason for cancelling this payment.");
  }
  const reason = input.reason.trim();
  if (reason.length > 500) throw invalidInput("Cancellation reason must be at most 500 characters.");
  return { reason };
}

function sortedAllocations(allocations: readonly PaymentAllocationInput[]) {
  return [...allocations].sort((left, right) => left.purchaseId.localeCompare(right.purchaseId));
}

export function paymentMatchesRequest(
  existing: {
    businessDate: string;
    supplierId: string | null;
    amountMinor: number;
    allocations: readonly PaymentAllocationInput[];
    reference: string;
    notes: string;
  },
  input: PaymentInput,
) {
  if (
    existing.businessDate !== input.businessDate ||
    existing.supplierId?.toLowerCase() !== input.supplierId ||
    existing.amountMinor !== input.amountMinor ||
    existing.reference !== input.reference ||
    existing.notes !== input.notes ||
    existing.allocations.length !== input.allocations.length
  ) {
    return false;
  }

  const left = sortedAllocations(existing.allocations.map(entry => ({ purchaseId: entry.purchaseId.toLowerCase(), amountMinor: entry.amountMinor })));
  const right = sortedAllocations(input.allocations);
  return left.every((entry, index) => entry.purchaseId === right[index].purchaseId && entry.amountMinor === right[index].amountMinor);
}

export function sumPaidByPurchase(
  payments: readonly { allocations: readonly { purchaseId: string; amountMinor: number }[] }[],
  purchaseFilter?: ReadonlySet<string>,
) {
  const totals = new Map<string, bigint>();
  for (const payment of payments) {
    for (const allocation of payment.allocations) {
      const key = allocation.purchaseId.toLowerCase();
      if (purchaseFilter && !purchaseFilter.has(key)) continue;
      if (!Number.isSafeInteger(allocation.amountMinor) || allocation.amountMinor < 0) {
        throw new Error("Invalid payment allocation amount.");
      }
      totals.set(key, (totals.get(key) ?? 0n) + BigInt(allocation.amountMinor));
    }
  }

  const result = new Map<string, number>();
  for (const [key, sum] of totals) {
    if (sum > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error("Paid amount exceeds the supported monetary range.");
    }
    result.set(key, Number(sum));
  }
  return result;
}

export function computeOutstandingMinor(payableMinor: number, paidMinor: number) {
  if (!Number.isSafeInteger(payableMinor) || payableMinor < 0 || !Number.isSafeInteger(paidMinor) || paidMinor < 0) {
    throw new Error("Invalid invoice payment totals.");
  }
  const remaining = BigInt(payableMinor) - BigInt(paidMinor);
  if (remaining < 0n) {
    throw new Error("Recorded payments exceed the invoice payable amount.");
  }
  return Number(remaining);
}
