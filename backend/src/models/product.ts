import { model, Schema } from "mongoose";
import {
  currencyField,
  discountSchema,
  documentOptions,
  moneyField,
  nameField,
  optionalPositiveIntegerField,
} from "./fields.ts";

const productSchema = new Schema(
  {
    name: nameField,
    unit: { type: String, trim: true },
    piecesPerCrate: optionalPositiveIntegerField,
    currency: currencyField,
    defaultPurchasePriceMinor: moneyField,
    defaultSalePriceMinor: moneyField,
    defaultLess: { type: discountSchema, default: null },
    active: { type: Boolean, required: true, default: true },
  },
  { ...documentOptions, optimisticConcurrency: true },
);

productSchema.pre("validate", function () {
  const isCrate = typeof this.unit === "string" && this.unit.trim().toLowerCase() === "crate";
  if (isCrate && this.piecesPerCrate == null) {
    this.invalidate("piecesPerCrate", "Enter how many pieces are in one crate.");
  }
  if (!isCrate && this.piecesPerCrate != null) {
    this.invalidate("piecesPerCrate", "Pieces per crate can only be set when the unit is crate.");
  }
});

productSchema.index({ active: 1, name: 1 });
productSchema.index({ name: 1, _id: 1 });
productSchema.index({ active: 1, name: 1, _id: 1 });

export const Product = model("Product", productSchema, "products");
