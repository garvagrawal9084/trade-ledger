import { model, Schema } from "mongoose";
import { documentOptions, moneyField } from "./fields.ts";

const areaProductSchema = new Schema(
  {
    areaId: { type: Schema.Types.ObjectId, ref: "Area", required: true },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    salePriceMinor: moneyField,
    active: { type: Boolean, required: true, default: true },
  },
  { ...documentOptions, optimisticConcurrency: true },
);

areaProductSchema.index({ areaId: 1, productId: 1 }, { unique: true });
areaProductSchema.index({ productId: 1, active: 1 });

export const AreaProduct = model("AreaProduct", areaProductSchema, "areaProducts");
