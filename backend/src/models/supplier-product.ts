import { model, Schema } from "mongoose";
import { discountSchema, documentOptions, moneyField } from "./fields.ts";

const supplierProductSchema = new Schema(
  {
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    purchasePriceMinor: moneyField,
    less: { type: discountSchema, required: true },
    active: { type: Boolean, required: true, default: true },
  },
  { ...documentOptions, optimisticConcurrency: true },
);

supplierProductSchema.index({ supplierId: 1, productId: 1 }, { unique: true });
supplierProductSchema.index({ productId: 1, active: 1 });

export const SupplierProduct = model("SupplierProduct", supplierProductSchema, "supplierProducts");
