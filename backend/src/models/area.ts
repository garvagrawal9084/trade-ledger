import { model, Schema } from "mongoose";
import { documentOptions, nameField } from "./fields.ts";

const areaSchema = new Schema(
  {
    name: nameField,
    active: { type: Boolean, required: true, default: true },
  },
  { ...documentOptions, optimisticConcurrency: true },
);

areaSchema.index({ active: 1, name: 1 });
areaSchema.index({ name: 1, _id: 1 });
areaSchema.index({ active: 1, name: 1, _id: 1 });

export const Area = model("Area", areaSchema, "areas");
