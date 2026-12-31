import { createMasterDataApi, readMasterRecord, type MasterRecord } from "@/features/master-data/api";
import { ApiError, readObject } from "@/services/api";

export type Discount =
  | { type: "none"; percentage: null; amountMinor: null }
  | { type: "percentage"; percentage: string; amountMinor: null }
  | { type: "perUnit" | "fixedLine"; percentage: null; amountMinor: number };

export type Product = MasterRecord & {
  unit: string | null;
  piecesPerCrate: number | null;
  currency: string;
  defaultPurchasePriceMinor: number;
  defaultSalePriceMinor: number;
  defaultLess: Discount | null;
};

export type ProductInput = Pick<Product,
  "name" | "unit" | "piecesPerCrate" | "defaultPurchasePriceMinor" | "defaultSalePriceMinor" | "defaultLess" | "active"
>;

function readPiecesPerCrate(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1) return value;
  throw new ApiError("The backend returned an invalid pieces-per-crate value.", "INVALID_RESPONSE");
}

function readDiscount(value: unknown): Discount | null {
  if (value === null) return null;
  const discount = readObject(value);
  if (discount.type === "none") return { type: "none", percentage: null, amountMinor: null };
  if (discount.type === "percentage" && typeof discount.percentage === "string") {
    return { type: "percentage", percentage: discount.percentage, amountMinor: null };
  }
  if ((discount.type === "perUnit" || discount.type === "fixedLine") &&
    typeof discount.amountMinor === "number" && Number.isSafeInteger(discount.amountMinor) && discount.amountMinor >= 0) {
    return { type: discount.type, percentage: null, amountMinor: discount.amountMinor };
  }
  throw new ApiError("The backend returned an invalid discount.", "INVALID_RESPONSE");
}

function readProduct(value: unknown): Product {
  const row = readObject(value);
  const { unit, currency, defaultPurchasePriceMinor, defaultSalePriceMinor } = row;
  if ((unit !== null && typeof unit !== "string") || typeof currency !== "string" ||
    typeof defaultPurchasePriceMinor !== "number" || !Number.isSafeInteger(defaultPurchasePriceMinor) || defaultPurchasePriceMinor < 0 ||
    typeof defaultSalePriceMinor !== "number" || !Number.isSafeInteger(defaultSalePriceMinor) || defaultSalePriceMinor < 0) {
    throw new ApiError("The backend returned invalid product details.", "INVALID_RESPONSE");
  }
  return {
    ...readMasterRecord(row),
    unit,
    piecesPerCrate: readPiecesPerCrate(row.piecesPerCrate),
    currency,
    defaultPurchasePriceMinor,
    defaultSalePriceMinor,
    defaultLess: readDiscount(row.defaultLess),
  };
}

export const productsApi = createMasterDataApi<Product, ProductInput>("products", readProduct);
