import { Product } from "../models/product.ts";
import { createMasterDataService, serializeMasterRecord } from "./master-data.ts";

export const productService = createMasterDataService(Product, (product) => ({
  ...serializeMasterRecord(product),
  unit: product.unit ?? null,
  piecesPerCrate: product.piecesPerCrate ?? null,
  currency: product.currency,
  defaultPurchasePriceMinor: product.defaultPurchasePriceMinor,
  defaultSalePriceMinor: product.defaultSalePriceMinor,
  defaultLess: product.defaultLess
    ? {
        type: product.defaultLess.type,
        percentage: product.defaultLess.percentage?.toString() ?? null,
        amountMinor: product.defaultLess.amountMinor ?? null,
      }
    : null,
}));
