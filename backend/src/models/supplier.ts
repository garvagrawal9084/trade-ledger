import { model, Schema } from "mongoose";
import { documentOptions, nameField } from "./fields.ts";

const supplierSchema = new Schema(
  {
    name: nameField,
    active: { type: Boolean, required: true, default: true },
  },
  { ...documentOptions, optimisticConcurrency: true },
);

supplierSchema.index({ active: 1, name: 1 });
supplierSchema.index({ name: 1, _id: 1 });
supplierSchema.index({ active: 1, name: 1, _id: 1 });

export const Supplier = model("Supplier", supplierSchema, "suppliers");
