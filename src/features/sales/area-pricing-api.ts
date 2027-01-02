import { createMasterDataApi, readMasterRecord, type MasterRecord } from "@/features/master-data/api";
import { ApiError, readObject } from "@/services/api";

export type AreaPrice = MasterRecord & {
  productId: string;
  areaId: string;
  areaName: string;
  productName: string;
  productActive: boolean;
  areaActive: boolean;
  unit: string | null;
  piecesPerCrate: number | null;
  currency: string;
  salePriceMinor: number;
};

export type AreaPriceInput = {
  productId: string;
  areaId: string;
  salePriceMinor: number;
  active: boolean;
};

function readPiecesPerCrate(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1) return value;
  throw new ApiError("Invalid pieces-per-crate returned.", "INVALID_RESPONSE");
}

export function readAreaPrice(value: unknown): AreaPrice {
  const row = readObject(value);
  const { productId, areaId, areaName, productName, productActive, areaActive, unit, currency, salePriceMinor } = row;
  if (
    typeof productId !== "string" ||
    typeof areaId !== "string" ||
    typeof areaName !== "string" ||
    typeof productName !== "string" ||
    typeof productActive !== "boolean" ||
    typeof areaActive !== "boolean" ||
    (unit !== null && typeof unit !== "string") ||
    typeof currency !== "string" ||
    typeof salePriceMinor !== "number" ||
    !Number.isSafeInteger(salePriceMinor) ||
    salePriceMinor < 0
  ) {
    throw new ApiError("Invalid area pricing returned.", "INVALID_RESPONSE");
  }
  return {
    ...readMasterRecord(row),
    productId,
    areaId,
    areaName,
    productName,
    productActive,
    areaActive,
    unit,
    piecesPerCrate: readPiecesPerCrate(row.piecesPerCrate),
    currency,
    salePriceMinor,
  };
}

export const areaPricesApi = createMasterDataApi<AreaPrice, AreaPriceInput>("area-products", readAreaPrice);

export function pricesForArea(areaId: string) {
  return createMasterDataApi<AreaPrice, AreaPriceInput>("area-products", readAreaPrice, { areaId });
}

export async function loadActiveAreaPriceMap(areaId: string, signal?: AbortSignal, force = false): Promise<Map<string, number>> {
  const api = pricesForArea(areaId);
  // Catalog loading already batches network pages. The requested page below is
  // sliced from the local snapshot, so all active prices can be read at once.
  const result = await api.list({ search: "", status: "active", page: 1, limit: Number.MAX_SAFE_INTEGER }, signal, force);
  return new Map(result.data.map(item => [item.productId, item.salePriceMinor]));
}
