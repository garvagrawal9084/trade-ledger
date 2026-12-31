import { model, Schema } from "mongoose";
import { documentOptions, nameField } from "./fields.ts";

const driverSchema = new Schema(
  {
    name: nameField,
    active: { type: Boolean, required: true, default: true },
  },
  { ...documentOptions, optimisticConcurrency: true },
);

driverSchema.index({ active: 1, name: 1 });
driverSchema.index({ name: 1, _id: 1 });
driverSchema.index({ active: 1, name: 1, _id: 1 });

export const Driver = model("Driver", driverSchema, "drivers");
