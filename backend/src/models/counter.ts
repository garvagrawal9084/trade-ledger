import { model, Schema } from "mongoose";
import { documentOptions, nameField, nonnegativeIntegerField } from "./fields.ts";

const counterSchema = new Schema(
  {
    _id: nameField,
    sequence: { ...nonnegativeIntegerField, default: 0 },
  },
  documentOptions,
);

export const Counter = model("Counter", counterSchema, "counters");
