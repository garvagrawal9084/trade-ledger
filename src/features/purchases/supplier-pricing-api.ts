import { createMasterDataApi, readMasterRecord, type MasterRecord } from "@/features/master-data/api";
import type { Discount } from "@/features/products/api";
import { ApiError, readObject } from "@/services/api";

export type SupplierPrice = MasterRecord & {
  productId: string;
  supplierId: string;
  supplierName: string;
  productName: string;
  productActive: boolean;
  supplierActive: boolean;
  unit: string | null;
  piecesPerCrate: number | null;
  currency: string;
  purchasePriceMinor: number;
  less: Discount;
};

export type SupplierPriceInput = {
  productId: string;
  supplierId: string;
  purchasePriceMinor: number;
  less: Discount;
  active: boolean;
};

function readPiecesPerCrate(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1) return value;
  throw new ApiError("Invalid pieces-per-crate returned.", "INVALID_RESPONSE");
}

export function readSupplierPrice(value: unknown): SupplierPrice {
  const row = readObject(value);
  const less = readObject(row.less);
  const { productId, supplierId, supplierName, productName, productActive, supplierActive, unit, currency, purchasePriceMinor } = row;
  let discount: Discount;
  if (less.type === "none") discount = { type: "none", percentage: null, amountMinor: null };
  else if (less.type === "percentage" && typeof less.percentage === "string") discount = { type: "percentage", percentage: less.percentage, amountMinor: null };
  else if ((less.type === "perUnit" || less.type === "fixedLine") && typeof less.amountMinor === "number" && Number.isSafeInteger(less.amountMinor) && less.amountMinor >= 0) discount = { type: less.type, percentage: null, amountMinor: less.amountMinor };
  else throw new ApiError("Invalid supplier discount returned.", "INVALID_RESPONSE");
  if (typeof productId !== "string" || typeof supplierId !== "string" || typeof supplierName !== "string" || typeof productName !== "string" ||
    typeof productActive !== "boolean" || typeof supplierActive !== "boolean" || (unit !== null && typeof unit !== "string") ||
    typeof currency !== "string" || typeof purchasePriceMinor !== "number" || !Number.isSafeInteger(purchasePriceMinor) || purchasePriceMinor < 0) {
    throw new ApiError("Invalid supplier pricing returned.", "INVALID_RESPONSE");
  }
  return { ...readMasterRecord(row), productId, supplierId, supplierName, productName, productActive, supplierActive, unit, piecesPerCrate: readPiecesPerCrate(row.piecesPerCrate), currency, purchasePriceMinor, less: discount };
}

export const supplierPricesApi = createMasterDataApi<SupplierPrice, SupplierPriceInput>("supplier-products", readSupplierPrice);
export function pricesForSupplier(supplierId: string) {
  return createMasterDataApi<SupplierPrice, SupplierPriceInput>("supplier-products", readSupplierPrice, { supplierId });
}
