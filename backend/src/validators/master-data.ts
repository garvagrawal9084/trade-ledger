import mongoose, { Types } from "mongoose";
import { decimalAtMost, isNonnegativeDecimal } from "../models/fields.ts";
import { invalidInput } from "../utils/api-error.ts";

type InputMode = "create" | "update";

type NamedInput = {
  name?: string;
  active?: boolean;
};

type DiscountInput =
  | { type: "none"; percentage: null; amountMinor: null }
  | { type: "percentage"; percentage: Types.Decimal128; amountMinor: null }
  | { type: "perUnit" | "fixedLine"; percentage: null; amountMinor: number };

export type ProductInput = NamedInput & {
  unit?: string | null;
  defaultPurchasePriceMinor?: number;
  defaultSalePriceMinor?: number;
  defaultLess?: DiscountInput | null;
};

export type ListOptions = {
  search: string;
  status: "all" | "active" | "inactive";
  page: number;
  limit: number;
};

function readObject(input: unknown, label: string): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw invalidInput(`${label} must be an object.`);
  }
  return input as Record<string, unknown>;
}

function allowFields(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some((key) => !allowed.includes(key))) {
    throw invalidInput(`Only these fields are allowed: ${allowed.join(", ")}.`);
  }
}

function nonemptyString(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) {
    throw invalidInput(`${field} must be a nonempty string.`);
  }
  return value.trim();
}

function minorAmount(value: unknown, field: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw invalidInput(`${field} must be a nonnegative integer in minor units.`);
  }
  return value;
}

function readNamedFields(input: Record<string, unknown>, mode: InputMode) {
  const result: NamedInput = {};

  if (mode === "create" || Object.hasOwn(input, "name")) {
    result.name = nonemptyString(input.name, "name");
  }
  if (Object.hasOwn(input, "active")) {
    if (typeof input.active !== "boolean") {
      throw invalidInput("active must be a boolean.");
    }
    result.active = input.active;
  }
  return result;
}

function requireUpdate(input: Record<string, unknown>, mode: InputMode) {
  if (mode === "update" && Object.keys(input).length === 0) {
    throw invalidInput("At least one editable field is required.");
  }
}

const maximumPercentage = Types.Decimal128.fromString("100");

function readPercentage(value: unknown) {
  // Preserve the decimal input rather than casting it to a JavaScript number.
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value)) {
    throw invalidInput("defaultLess.percentage must be a decimal string.");
  }

  let decimal: Types.Decimal128;
  try {
    decimal = Types.Decimal128.fromString(value);
  } catch {
    throw invalidInput("defaultLess.percentage is not a valid exact decimal.");
  }

  if (!isNonnegativeDecimal(decimal) || !decimalAtMost(decimal, maximumPercentage)) {
    throw invalidInput("defaultLess.percentage must be between 0 and 100.");
  }
  return decimal;
}

function readDiscount(value: unknown): DiscountInput | null {
  if (value === null) return null;
  const input = readObject(value, "defaultLess");
  allowFields(input, ["type", "percentage", "amountMinor"]);

  switch (input.type) {
    case "none":
      if (input.percentage != null || input.amountMinor != null) {
        throw invalidInput("A no-discount entry cannot contain a discount value.");
      }
      return { type: "none", percentage: null, amountMinor: null };

    case "percentage":
      if (input.amountMinor != null) {
        throw invalidInput("A percentage discount cannot contain a fixed amount.");
      }
      return {
        type: "percentage",
        percentage: readPercentage(input.percentage),
        amountMinor: null,
      };

    case "perUnit":
    case "fixedLine":
      if (input.percentage != null) {
        throw invalidInput("A fixed discount cannot contain a percentage.");
      }
      return {
        type: input.type,
        percentage: null,
        amountMinor: minorAmount(input.amountMinor, "defaultLess.amountMinor"),
      };

    default:
      throw invalidInput("defaultLess.type must be none, percentage, perUnit or fixedLine.");
  }
}

export function parseDirectoryInput(body: unknown, mode: InputMode) {
  const input = readObject(body, "Request body");
  allowFields(input, ["name", "active"]);
  requireUpdate(input, mode);
  return readNamedFields(input, mode);
}

export function parseProductInput(body: unknown, mode: InputMode): ProductInput {
  const input = readObject(body, "Request body");
  allowFields(input, [
    "name",
    "unit",
    "defaultPurchasePriceMinor",
    "defaultSalePriceMinor",
    "defaultLess",
    "active",
  ]);
  requireUpdate(input, mode);
  const result: ProductInput = readNamedFields(input, mode);

  if (Object.hasOwn(input, "unit")) {
    result.unit = input.unit === null ? null : nonemptyString(input.unit, "unit");
  }
  if (mode === "create" || Object.hasOwn(input, "defaultPurchasePriceMinor")) {
    result.defaultPurchasePriceMinor = minorAmount(
      input.defaultPurchasePriceMinor,
      "defaultPurchasePriceMinor",
    );
  }
  if (mode === "create" || Object.hasOwn(input, "defaultSalePriceMinor")) {
    result.defaultSalePriceMinor = minorAmount(
      input.defaultSalePriceMinor,
      "defaultSalePriceMinor",
    );
  }
  if (Object.hasOwn(input, "defaultLess")) {
    result.defaultLess = readDiscount(input.defaultLess);
  }
  return result;
}

function positiveInteger(value: unknown, field: string, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw invalidInput(`${field} must be a positive integer.`);
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw invalidInput(`${field} must be a positive integer.`);
  }
  return number;
}

export function parseListOptions(query: unknown): ListOptions {
  const input = readObject(query, "Query parameters");
  allowFields(input, ["search", "status", "page", "limit"]);

  const search = input.search === undefined ? "" : input.search;
  if (typeof search !== "string" || search.length > 200) {
    throw invalidInput("search must be a string of at most 200 characters.");
  }

  const status = input.status === undefined ? "all" : input.status;
  if (status !== "all" && status !== "active" && status !== "inactive") {
    throw invalidInput("status must be all, active or inactive.");
  }

  const page = positiveInteger(input.page, "page", 1);
  const limit = positiveInteger(input.limit, "limit", 20);
  if (limit > 100) throw invalidInput("limit cannot exceed 100.");
  if (!Number.isSafeInteger((page - 1) * limit)) {
    throw invalidInput("page is outside the supported range.");
  }

  return { search: search.trim(), status, page, limit };
}

export function parseRecordId(id: unknown) {
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) {
    throw invalidInput("id must be a valid MongoDB ObjectId.");
  }
  return id;
}
