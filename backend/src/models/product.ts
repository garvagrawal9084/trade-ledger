import { model, Schema } from "mongoose";
import {
  currencyField,
  discountSchema,
  documentOptions,
  moneyField,
  nameField,
} from "./fields.ts";

const productSchema = new Schema(
  {
    name: nameField,
    unit: { type: String, trim: true },
    currency: currencyField,
    defaultPurchasePriceMinor: moneyField,
    defaultSalePriceMinor: moneyField,
    defaultLess: { type: discountSchema, default: null },
    active: { type: Boolean, required: true, default: true },
  },
  { ...documentOptions, optimisticConcurrency: true },
);

productSchema.index({ active: 1, name: 1 });

export const Product = model("Product", productSchema, "products");
