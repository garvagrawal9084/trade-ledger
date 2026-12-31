import { invalidInput } from "./api-error.ts";
import { isValidBusinessDate, isValidObjectId } from "./payment-validation.ts";
import { sumMinorAmounts } from "./purchase-calculation.ts";

export type DriverSaleStatus = "dispatched" | "finalized" | "cancelled";

export type DriverSaleCreateLineInput = {
  productId: string;
  dispatchedQuantity: string | null;
  crateCount: number | null;
  loosePieces: number | null;
  saleUnitPriceMinor: number;
};

export type DriverSaleCreateInput = {
  businessDate: string;
  driverId: string;
  areaId: string;
  idempotencyKey: string;
  items: DriverSaleCreateLineInput[];
};

export type DriverSaleSettleLineInput = {
  productId: string;
  returnedQuantity: string;
  damagedQuantity: string;
};

export type DriverSaleSettleInput = {
  version: number;
  items: DriverSaleSettleLineInput[];
};

export type DriverSaleEditLineInput = {
  productId: string;
  dispatchedQuantity: string | null;
  crateCount: number | null;
  loosePieces: number | null;
  saleUnitPriceMinor: number;
  returnedQuantity?: string;
  damagedQuantity?: string;
};

export type DriverSaleEditInput = {
  version: number;
  businessDate: string;
  driverId?: string;
  areaId?: string;
  reason: string;
  items: DriverSaleEditLineInput[];
};

export type DriverSaleCancelInput = {
  reason: string;
  version?: number;
};

export type DriverSaleListOptions = {
  page: number;
  limit: number;
  driverId?: string;
  areaId?: string;
  status: "all" | DriverSaleStatus;
  businessDate?: string;
};

type DecimalParts = {
  coefficient: bigint;
  exponent: number;
};

function parseDecimalParts(value: string): DecimalParts {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value);
  if (!match) throw new Error("Enter a valid nonnegative decimal.");

  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0) - fraction.length;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 6176) {
    throw new Error("Decimal precision is outside the supported range.");
  }

  const coefficient = BigInt(match[1] + fraction);
  return { coefficient, exponent };
}

function formatDecimalParts(coefficient: bigint, exponent: number): string {
  if (coefficient === 0n) return "0";

  let digits = coefficient.toString();
  let exp = exponent;
  while (exp < 0 && digits.endsWith("0")) {
    digits = digits.slice(0, -1);
    exp += 1;
  }

  if (exp >= 0) {
    const result = digits + "0".repeat(exp);
    if (result.length > 6145) throw new Error("Quantity is outside the supported range.");
    return result;
  }

  const decimalPlaces = -exp;
  if (decimalPlaces > 6176) throw new Error("Quantity precision is outside the supported range.");

  const significant = digits.replace(/^0+/, "");
  if (significant.length > 34) {
    throw new Error("Quantity exceeds the supported decimal precision (34 significant digits).");
  }

  if (digits.length <= decimalPlaces) {
    return `0.${"0".repeat(decimalPlaces - digits.length)}${digits}`;
  }
  const splitIndex = digits.length - decimalPlaces;
  return `${digits.slice(0, splitIndex)}.${digits.slice(splitIndex)}`;
}

export function normalizeDecimalQuantity(value: string): string {
  const parts = parseDecimalParts(value);
  return formatDecimalParts(parts.coefficient, parts.exponent);
}

function toRational(value: string) {
  const parts = parseDecimalParts(value);
  return parts.exponent >= 0
    ? { numerator: parts.coefficient * 10n ** BigInt(parts.exponent), denominator: 1n }
    : { numerator: parts.coefficient, denominator: 10n ** BigInt(-parts.exponent) };
}

function minor(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Amount exceeds the supported monetary range.");
  }
  return Number(value);
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function compareDecimals(left: string, right: string): -1 | 0 | 1 {
  const a = parseDecimalParts(left);
  const b = parseDecimalParts(right);
  const exponent = Math.min(a.exponent, b.exponent);
  const leftInt = a.coefficient * 10n ** BigInt(a.exponent - exponent);
  const rightInt = b.coefficient * 10n ** BigInt(b.exponent - exponent);
  if (leftInt < rightInt) return -1;
  if (leftInt > rightInt) return 1;
  return 0;
}

export function addDecimals(left: string, right: string): string {
  const a = parseDecimalParts(left);
  const b = parseDecimalParts(right);
  const exponent = Math.min(a.exponent, b.exponent);
  const leftInt = a.coefficient * 10n ** BigInt(a.exponent - exponent);
  const rightInt = b.coefficient * 10n ** BigInt(b.exponent - exponent);
  return formatDecimalParts(leftInt + rightInt, exponent);
}

export function subtractDecimals(left: string, right: string, message = "Returned quantity cannot exceed the dispatched quantity."): string {
  const a = parseDecimalParts(left);
  const b = parseDecimalParts(right);
  const exponent = Math.min(a.exponent, b.exponent);
  const leftInt = a.coefficient * 10n ** BigInt(a.exponent - exponent);
  const rightInt = b.coefficient * 10n ** BigInt(b.exponent - exponent);
  if (rightInt > leftInt) {
    throw new Error(message);
  }
  return formatDecimalParts(leftInt - rightInt, exponent);
}

export function calculateDispatchLine(dispatchedQuantity: string, saleUnitPriceMinor: number) {
  if (!Number.isSafeInteger(saleUnitPriceMinor) || saleUnitPriceMinor < 0) {
    throw new Error("Invalid sale unit price.");
  }
  const units = toRational(dispatchedQuantity);
  if (units.numerator <= 0n) {
    throw new Error("Dispatched quantity must be greater than zero.");
  }
  const gross = roundHalfUp(units.numerator * BigInt(saleUnitPriceMinor), units.denominator);
  return {
    dispatchedQuantity: normalizeDecimalQuantity(dispatchedQuantity),
    grossAmountMinor: minor(gross),
  };
}

export function calculateSettledLine(
  dispatchedQuantity: string,
  returnedQuantity: string,
  saleUnitPriceMinor: number,
  damagedQuantity = "0",
) {
  const dispatched = calculateDispatchLine(dispatchedQuantity, saleUnitPriceMinor);
  const normalizedReturned = normalizeDecimalQuantity(returnedQuantity);
  const normalizedDamaged = normalizeDecimalQuantity(damagedQuantity);
  const totalReturned = addDecimals(normalizedReturned, normalizedDamaged);
  const soldQuantity = subtractDecimals(
    dispatched.dispatchedQuantity,
    totalReturned,
    "Good and damaged returns together cannot exceed the dispatched quantity.",
  );

  const returnedUnits = toRational(normalizedReturned);
  const rawReturnAmount = minor(
    roundHalfUp(returnedUnits.numerator * BigInt(saleUnitPriceMinor), returnedUnits.denominator),
  );
  const returnAmountMinor = Math.min(rawReturnAmount, dispatched.grossAmountMinor);

  let damageReturnAmountMinor = 0;
  if (compareDecimals(normalizedDamaged, "0") > 0) {
    const damagedUnits = toRational(normalizedDamaged);
    const rawDamageAmount = minor(
      roundHalfUp(damagedUnits.numerator * BigInt(saleUnitPriceMinor), damagedUnits.denominator),
    );
    damageReturnAmountMinor = Math.min(rawDamageAmount, dispatched.grossAmountMinor - returnAmountMinor);
  }

  return {
    dispatchedQuantity: dispatched.dispatchedQuantity,
    returnedQuantity: normalizedReturned,
    damagedQuantity: normalizedDamaged,
    soldQuantity,
    grossAmountMinor: dispatched.grossAmountMinor,
    returnAmountMinor,
    damageReturnAmountMinor,
    netSalesAmountMinor: dispatched.grossAmountMinor - returnAmountMinor - damageReturnAmountMinor,
  };
}

export { sumMinorAmounts };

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

function readVersion(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw invalidInput("version must be a nonnegative integer.");
  }
  return value;
}

function readNonnegativeInteger(value: unknown, field: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw invalidInput(`${field} must be a nonnegative whole number.`);
  }
  return value;
}

function readQuantityString(value: unknown, field: string, { allowZero }: { allowZero: boolean }) {
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value)) {
    throw invalidInput(`Enter a valid ${field}.`);
  }
  let normalized: string;
  try {
    normalized = normalizeDecimalQuantity(value);
  } catch (error) {
    throw invalidInput(error instanceof Error ? error.message : `Enter a valid ${field}.`);
  }
  if (!allowZero && compareDecimals(normalized, "0") <= 0) {
    throw invalidInput(`${field} must be greater than zero.`);
  }
  return normalized;
}

function readOptionalReason(value: unknown) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw invalidInput("Reason must be a string.");
  const trimmed = value.trim();
  if (trimmed.length > 500) throw invalidInput("Reason must be at most 500 characters.");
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

function parseDispatchQuantityFields(row: Record<string, unknown>, saleUnitPriceMinor: number) {
  const hasCrateInput = Object.hasOwn(row, "crateCount") || Object.hasOwn(row, "loosePieces");
  if (hasCrateInput) {
    if (!Object.hasOwn(row, "crateCount")) {
      throw invalidInput("Enter the number of crates.");
    }
    const crateCount = readNonnegativeInteger(row.crateCount, "crateCount");
    const loosePieces = row.loosePieces === undefined ? 0 : readNonnegativeInteger(row.loosePieces, "loosePieces");
    if (crateCount === 0 && loosePieces === 0) {
      throw invalidInput("Enter at least one crate or loose piece.");
    }
    const dispatchedQuantity =
      row.dispatchedQuantity === undefined || row.dispatchedQuantity === null
        ? null
        : readQuantityString(row.dispatchedQuantity, "dispatched quantity", { allowZero: false });
    return { dispatchedQuantity, crateCount, loosePieces };
  }

  const dispatchedQuantity = readQuantityString(row.dispatchedQuantity, "dispatched quantity", {
    allowZero: false,
  });
  try {
    calculateDispatchLine(dispatchedQuantity, saleUnitPriceMinor);
  } catch (error) {
    throw invalidInput(error instanceof Error ? error.message : "Invalid dispatch line amount.");
  }
  return { dispatchedQuantity, crateCount: null as number | null, loosePieces: null as number | null };
}

export function parseDriverSaleCreateInput(body: unknown): DriverSaleCreateInput {
  const input = readObject(body);
  allowFields(input, ["businessDate", "driverId", "areaId", "idempotencyKey", "items"], "dispatch");

  if (!isValidBusinessDate(input.businessDate)) {
    throw invalidInput("Enter a valid dispatch date.");
  }
  const driverId = readObjectId(input.driverId, "driverId");
  const areaId = readObjectId(input.areaId, "areaId");

  if (
    typeof input.idempotencyKey !== "string" ||
    !input.idempotencyKey.trim() ||
    input.idempotencyKey.trim().length > 200
  ) {
    throw invalidInput("A dispatch request ID is required.");
  }
  const idempotencyKey = input.idempotencyKey.trim();

  if (!Array.isArray(input.items) || !input.items.length) {
    throw invalidInput("Add at least one product to the dispatch.");
  }

  const seenProducts = new Set<string>();
  const items = input.items.map(entry => {
    const row = readObject(entry, "Each dispatch line must be an object.");
    allowFields(
      row,
      ["productId", "dispatchedQuantity", "crateCount", "loosePieces", "saleUnitPriceMinor"],
      "dispatch line",
    );
    const productId = readObjectId(row.productId, "productId");
    if (seenProducts.has(productId)) {
      throw invalidInput("A product can appear only once per dispatch.");
    }
    seenProducts.add(productId);
    const saleUnitPriceMinor = readMoney(row.saleUnitPriceMinor, "saleUnitPriceMinor");
    const { dispatchedQuantity, crateCount, loosePieces } = parseDispatchQuantityFields(row, saleUnitPriceMinor);
    return { productId, dispatchedQuantity, crateCount, loosePieces, saleUnitPriceMinor };
  });

  return { businessDate: input.businessDate, driverId, areaId, idempotencyKey, items };
}

export function parseDriverSaleSettleInput(body: unknown): DriverSaleSettleInput {
  const input = readObject(body);
  allowFields(input, ["version", "items"], "settlement");
  const version = readVersion(input.version);

  if (!Array.isArray(input.items) || !input.items.length) {
    throw invalidInput("Confirm the returned quantity for every product.");
  }

  const seenProducts = new Set<string>();
  const items = input.items.map(entry => {
    const row = readObject(entry, "Each settlement line must be an object.");
    allowFields(row, ["productId", "returnedQuantity", "damagedQuantity"], "settlement line");
    const productId = readObjectId(row.productId, "productId");
    if (seenProducts.has(productId)) {
      throw invalidInput("A product can appear only once in settlement.");
    }
    seenProducts.add(productId);
    const returnedQuantity = readQuantityString(row.returnedQuantity, "returned quantity", {
      allowZero: true,
    });
    const damagedQuantity =
      row.damagedQuantity === undefined
        ? "0"
        : readQuantityString(row.damagedQuantity, "damaged quantity", { allowZero: true });
    return { productId, returnedQuantity, damagedQuantity };
  });

  return { version, items };
}

export function parseDriverSaleEditInput(body: unknown): DriverSaleEditInput {
  const input = readObject(body);
  allowFields(input, ["version", "businessDate", "driverId", "areaId", "reason", "items"], "dispatch edit");

  const version = readVersion(input.version);
  if (!isValidBusinessDate(input.businessDate)) {
    throw invalidInput("Enter a valid dispatch date.");
  }
  const driverId = input.driverId === undefined ? undefined : readObjectId(input.driverId, "driverId");
  const areaId = input.areaId === undefined ? undefined : readObjectId(input.areaId, "areaId");
  const reason = readOptionalReason(input.reason);

  if (!Array.isArray(input.items) || !input.items.length) {
    throw invalidInput("Keep at least one product on the invoice.");
  }

  const seenProducts = new Set<string>();
  const items = input.items.map(entry => {
    const row = readObject(entry, "Each invoice line must be an object.");
    allowFields(
      row,
      ["productId", "dispatchedQuantity", "crateCount", "loosePieces", "saleUnitPriceMinor", "returnedQuantity", "damagedQuantity"],
      "invoice line",
    );
    const productId = readObjectId(row.productId, "productId");
    if (seenProducts.has(productId)) {
      throw invalidInput("A product can appear only once per invoice.");
    }
    seenProducts.add(productId);
    const saleUnitPriceMinor = readMoney(row.saleUnitPriceMinor, "saleUnitPriceMinor");
    const { dispatchedQuantity, crateCount, loosePieces } = parseDispatchQuantityFields(row, saleUnitPriceMinor);

    let returnedQuantity: string | undefined;
    let damagedQuantity: string | undefined;
    if (row.returnedQuantity !== undefined && row.returnedQuantity !== null) {
      returnedQuantity = readQuantityString(row.returnedQuantity, "returned quantity", {
        allowZero: true,
      });
    }
    if (row.damagedQuantity !== undefined && row.damagedQuantity !== null) {
      damagedQuantity = readQuantityString(row.damagedQuantity, "damaged quantity", {
        allowZero: true,
      });
      if (returnedQuantity === undefined) {
        throw invalidInput("Confirm the good returned quantity along with damaged quantity.");
      }
    }

    if (dispatchedQuantity !== null && returnedQuantity !== undefined) {
      const dmg = damagedQuantity ?? "0";
      if (compareDecimals(addDecimals(returnedQuantity, dmg), dispatchedQuantity) > 0) {
        throw invalidInput("Good and damaged returns together cannot exceed the dispatched quantity.");
      }
      try {
        calculateSettledLine(dispatchedQuantity, returnedQuantity, saleUnitPriceMinor, dmg);
      } catch (error) {
        throw invalidInput(error instanceof Error ? error.message : "Invalid invoice line amounts.");
      }
    }

    return {
      productId,
      dispatchedQuantity,
      crateCount,
      loosePieces,
      saleUnitPriceMinor,
      ...(returnedQuantity === undefined ? {} : { returnedQuantity }),
      ...(damagedQuantity === undefined ? {} : { damagedQuantity }),
    };
  });

  return { version, businessDate: input.businessDate, driverId, areaId, reason, items };
}

export function parseDriverSaleCancelInput(body: unknown): DriverSaleCancelInput {
  const input = readObject(body);
  allowFields(input, ["reason", "version"], "cancellation");
  if (typeof input.reason !== "string" || !input.reason.trim()) {
    throw invalidInput("Enter a reason for cancelling this dispatch invoice.");
  }
  const reason = input.reason.trim();
  if (reason.length > 500) {
    throw invalidInput("Cancellation reason must be at most 500 characters.");
  }
  const version = input.version === undefined ? undefined : readVersion(input.version);
  return { reason, version };
}

export function parseDriverSaleListOptions(query: unknown): DriverSaleListOptions {
  const input = readObject(query, "Query parameters must be an object.");
  allowFields(input, ["page", "limit", "driverId", "areaId", "status", "businessDate"], "query");

  const status = input.status === undefined ? "all" : input.status;
  if (status !== "all" && status !== "dispatched" && status !== "finalized" && status !== "cancelled") {
    throw invalidInput("status must be all, dispatched, finalized or cancelled.");
  }

  const page = positiveInteger(input.page, "page", 1);
  const limit = positiveInteger(input.limit, "limit", 20);
  if (limit > 100) throw invalidInput("limit cannot exceed 100.");
  if (!Number.isSafeInteger((page - 1) * limit)) {
    throw invalidInput("page is outside the supported range.");
  }

  const driverId = input.driverId === undefined ? undefined : readObjectId(input.driverId, "driverId");
  const areaId = input.areaId === undefined ? undefined : readObjectId(input.areaId, "areaId");
  let businessDate: string | undefined;
  if (input.businessDate !== undefined) {
    if (!isValidBusinessDate(input.businessDate)) {
      throw invalidInput("Enter a valid business date filter.");
    }
    businessDate = input.businessDate;
  }

  return { page, limit, driverId, areaId, status, businessDate };
}

type MatchableCreateLine = {
  productId: string;
  dispatchedQuantity?: string | null;
  crateCount?: number | null;
  loosePieces?: number | null;
  saleUnitPriceMinor: number;
};

function sortedCreateLines<T extends MatchableCreateLine>(lines: readonly T[]) {
  return [...lines].sort((left, right) => left.productId.localeCompare(right.productId));
}

export function dispatchMatchesCreateInput(
  existing: {
    businessDate: string;
    driverId: string;
    areaId?: string | null;
    items: readonly MatchableCreateLine[];
  },
  input: DriverSaleCreateInput,
): boolean {
  if (
    existing.businessDate !== input.businessDate ||
    existing.driverId.toLowerCase() !== input.driverId ||
    (existing.areaId?.toLowerCase() ?? null) !== input.areaId ||
    existing.items.length !== input.items.length
  ) {
    return false;
  }

  const left = sortedCreateLines(
    existing.items.map(item => ({
      productId: item.productId.toLowerCase(),
      dispatchedQuantity: item.dispatchedQuantity == null ? null : normalizeDecimalQuantity(item.dispatchedQuantity),
      crateCount: item.crateCount ?? null,
      loosePieces: item.loosePieces ?? null,
      saleUnitPriceMinor: item.saleUnitPriceMinor,
    })),
  );
  const right = sortedCreateLines(input.items);

  return left.every((item, index) => {
    const target = right[index];
    if (
      item.productId !== target.productId ||
      item.saleUnitPriceMinor !== target.saleUnitPriceMinor ||
      item.crateCount !== target.crateCount ||
      item.loosePieces !== target.loosePieces
    ) {
      return false;
    }
    if (target.crateCount !== null && target.dispatchedQuantity === null) {
      return true;
    }
    return item.dispatchedQuantity === target.dispatchedQuantity;
  });
}
