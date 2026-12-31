import { invalidInput } from "./api-error.ts";
import { compareDecimals, normalizeDecimalQuantity } from "./driver-sale-calculation.ts";
import { isValidBusinessDate, isValidObjectId } from "./payment-validation.ts";

export type DamageHandoverStatus = "recorded" | "cancelled";

export type DamageHandoverItemInput = {
  driverSaleId: string;
  productId: string;
  quantity: string;
  creditMinor: number;
};

export type DamageHandoverCreateInput = {
  businessDate: string;
  supplierId: string;
  idempotencyKey: string;
  reference: string;
  notes: string;
  items: DamageHandoverItemInput[];
};

export type DamageHandoverCancelInput = {
  reason: string;
  version?: number;
};

export type DamageHandoverListOptions = {
  page: number;
  limit: number;
  status: "all" | DamageHandoverStatus;
  supplierId?: string;
  startDate?: string;
  endDate?: string;
};

export type PendingDamageListOptions = {
  page: number;
  limit: number;
  driverId?: string;
  productId?: string;
  startDate?: string;
  endDate?: string;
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

function readObjectId(value: unknown, field: string) {
  if (!isValidObjectId(value)) throw invalidInput(`${field} must be a valid MongoDB ObjectId.`);
  return value.toLowerCase();
}

function readMoney(value: unknown, field: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw invalidInput(`${field} must be a nonnegative integer in minor units.`);
  }
  return value;
}

function readOptionalText(value: unknown, field: string, maxLength: number) {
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

function readDateRange(input: Record<string, unknown>) {
  let startDate: string | undefined;
  let endDate: string | undefined;
  if (input.startDate !== undefined) {
    if (!isValidBusinessDate(input.startDate)) throw invalidInput("Enter a valid start date.");
    startDate = input.startDate;
  }
  if (input.endDate !== undefined) {
    if (!isValidBusinessDate(input.endDate)) throw invalidInput("Enter a valid end date.");
    endDate = input.endDate;
  }
  if (startDate && endDate && startDate > endDate) {
    throw invalidInput("Start date cannot be after end date.");
  }
  return { startDate, endDate };
}

export function parseDamageHandoverCreateInput(body: unknown): DamageHandoverCreateInput {
  const input = readObject(body);
  allowFields(
    input,
    ["businessDate", "supplierId", "idempotencyKey", "reference", "notes", "items"],
    "damage handover",
  );

  if (!isValidBusinessDate(input.businessDate)) {
    throw invalidInput("Enter a valid handover date.");
  }
  const supplierId = readObjectId(input.supplierId, "supplierId");
  if (
    typeof input.idempotencyKey !== "string" ||
    !input.idempotencyKey.trim() ||
    input.idempotencyKey.trim().length > 200
  ) {
    throw invalidInput("A handover request ID is required.");
  }
  const idempotencyKey = input.idempotencyKey.trim();
  const reference = readOptionalText(input.reference, "reference", 200);
  const notes = readOptionalText(input.notes, "notes", 500);

  if (!Array.isArray(input.items) || !input.items.length) {
    throw invalidInput("Select at least one damaged product line to hand over.");
  }

  const seen = new Set<string>();
  const items = input.items.map(entry => {
    const row = readObject(entry, "Each handover line must be an object.");
    allowFields(row, ["driverSaleId", "productId", "quantity", "creditMinor"], "handover line");
    const driverSaleId = readObjectId(row.driverSaleId, "driverSaleId");
    const productId = readObjectId(row.productId, "productId");
    const key = `${driverSaleId}:${productId}`;
    if (seen.has(key)) {
      throw invalidInput("Each dispatch product can appear only once per handover.");
    }
    seen.add(key);

    if (typeof row.quantity !== "string" || !/^\d+(?:\.\d+)?$/.test(row.quantity)) {
      throw invalidInput("Enter a valid handover quantity.");
    }
    let quantity: string;
    try {
      quantity = normalizeDecimalQuantity(row.quantity);
    } catch (error) {
      throw invalidInput(error instanceof Error ? error.message : "Enter a valid handover quantity.");
    }
    if (compareDecimals(quantity, "0") <= 0) {
      throw invalidInput("Handover quantity must be greater than zero.");
    }
    const creditMinor = readMoney(row.creditMinor, "creditMinor");
    return { driverSaleId, productId, quantity, creditMinor };
  });

  return { businessDate: input.businessDate, supplierId, idempotencyKey, reference, notes, items };
}

export function parseDamageHandoverCancelInput(body: unknown): DamageHandoverCancelInput {
  const input = readObject(body);
  allowFields(input, ["reason", "version"], "cancellation");
  if (typeof input.reason !== "string" || !input.reason.trim()) {
    throw invalidInput("Enter a reason for cancelling this damage handover.");
  }
  const reason = input.reason.trim();
  if (reason.length > 500) {
    throw invalidInput("Cancellation reason must be at most 500 characters.");
  }
  let version: number | undefined;
  if (input.version !== undefined) {
    if (typeof input.version !== "number" || !Number.isSafeInteger(input.version) || input.version < 0) {
      throw invalidInput("version must be a nonnegative integer.");
    }
    version = input.version;
  }
  return { reason, version };
}

export function parseDamageHandoverListOptions(query: unknown): DamageHandoverListOptions {
  const input = readObject(query, "Query parameters must be an object.");
  allowFields(input, ["page", "limit", "status", "supplierId", "startDate", "endDate"], "query");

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
  const { startDate, endDate } = readDateRange(input);
  return { page, limit, status, supplierId, startDate, endDate };
}

export function parsePendingDamageListOptions(query: unknown): PendingDamageListOptions {
  const input = readObject(query, "Query parameters must be an object.");
  allowFields(input, ["page", "limit", "driverId", "productId", "startDate", "endDate"], "query");

  const page = positiveInteger(input.page, "page", 1);
  const limit = positiveInteger(input.limit, "limit", 50);
  if (limit > 100) throw invalidInput("limit cannot exceed 100.");
  if (!Number.isSafeInteger((page - 1) * limit)) {
    throw invalidInput("page is outside the supported range.");
  }
  const driverId = input.driverId === undefined ? undefined : readObjectId(input.driverId, "driverId");
  const productId = input.productId === undefined ? undefined : readObjectId(input.productId, "productId");
  const { startDate, endDate } = readDateRange(input);
  return { page, limit, driverId, productId, startDate, endDate };
}

function sortedItems(items: readonly DamageHandoverItemInput[]) {
  return [...items].sort((left, right) => {
    const bySale = left.driverSaleId.localeCompare(right.driverSaleId);
    return bySale !== 0 ? bySale : left.productId.localeCompare(right.productId);
  });
}

export function handoverMatchesCreateInput(
  existing: {
    businessDate: string;
    supplierId: string;
    reference: string;
    notes: string;
    items: readonly DamageHandoverItemInput[];
  },
  input: DamageHandoverCreateInput,
): boolean {
  if (
    existing.businessDate !== input.businessDate ||
    existing.supplierId.toLowerCase() !== input.supplierId ||
    existing.reference !== input.reference ||
    existing.notes !== input.notes ||
    existing.items.length !== input.items.length
  ) {
    return false;
  }
  const left = sortedItems(
    existing.items.map(item => ({
      driverSaleId: item.driverSaleId.toLowerCase(),
      productId: item.productId.toLowerCase(),
      quantity: normalizeDecimalQuantity(item.quantity),
      creditMinor: item.creditMinor,
    })),
  );
  const right = sortedItems(input.items);
  return left.every(
    (item, index) =>
      item.driverSaleId === right[index].driverSaleId &&
      item.productId === right[index].productId &&
      item.quantity === right[index].quantity &&
      item.creditMinor === right[index].creditMinor,
  );
}
