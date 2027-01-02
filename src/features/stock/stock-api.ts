import { apiRequest, ApiError, readObject } from "@/services/api";

export type StockRow = {
  productId: string;
  productName: string;
  unit: string;
  active: boolean;
  purchased: string;
  purchaseDamaged: string;
  dispatched: string;
  returned: string;
  available: string;
};

function readQuantity(value: unknown, signed = false): string {
  const pattern = signed ? /^-?\d+(?:\.\d+)?$/ : /^\d+(?:\.\d+)?$/;
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new ApiError("The backend returned an invalid stock quantity.", "INVALID_RESPONSE");
  }
  return value;
}

export function getStock(signal?: AbortSignal): Promise<StockRow[]> {
  return apiRequest("/reports/stock", payload => {
    const { data } = readObject(payload);
    if (!Array.isArray(data)) throw new ApiError("The backend returned an invalid stock report.", "INVALID_RESPONSE");
    return data.map(value => {
      const row = readObject(value);
      const { productId, productName, unit, active } = row;
      if (typeof productId !== "string" || typeof productName !== "string" || typeof unit !== "string" || typeof active !== "boolean") {
        throw new ApiError("The backend returned invalid product stock.", "INVALID_RESPONSE");
      }
      return {
        productId, productName, unit, active,
        purchased: readQuantity(row.purchased), purchaseDamaged: readQuantity(row.purchaseDamaged),
        dispatched: readQuantity(row.dispatched), returned: readQuantity(row.returned),
        available: readQuantity(row.available, true),
      };
    });
  }, { signal });
}

export function stockKey(productId: string, unit: string | null, piecesPerCrate: number | null) {
  return JSON.stringify([productId, piecesPerCrate !== null ? "piece" : unit?.trim().toLowerCase() || "unspecified"]);
}

export function stockUnitLabel(unit: string) {
  return unit === "piece" ? "pcs" : unit === "unspecified" ? "units" : unit;
}
