import { model, Schema, Types } from "mongoose";
import {
  businessDateField,
  currencyField,
  decimalAtMost,
  financialDocumentOptions,
  idempotencyKeyField,
  matchesMinorTotal,
  moneyField,
  nameField,
  optionalPositiveIntegerField,
  quantityField,
} from "./fields.ts";

const zeroDecimal = Types.Decimal128.fromString("0");

const damageHandoverLineSchema = new Schema(
  {
    driverSaleId: { type: Schema.Types.ObjectId, ref: "DriverSale", required: true },
    dispatchNumber: nameField,
    dispatchBusinessDate: businessDateField,
    driverId: { type: Schema.Types.ObjectId, ref: "Driver", required: true },
    driverName: nameField,
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: nameField,
    unit: { type: String, trim: true },
    piecesPerCrate: optionalPositiveIntegerField,
    quantity: quantityField,
    creditMinor: moneyField,
  },
  { _id: false, strict: "throw" },
);

damageHandoverLineSchema.pre("validate", function () {
  if (this.quantity != null && decimalAtMost(this.quantity, zeroDecimal)) {
    this.invalidate("quantity", "Handover quantity must be greater than zero.");
  }
});

const damageHandoverSchema = new Schema(
  {
    businessDate: businessDateField,
    handoverNumber: { ...nameField, immutable: true },
    idempotencyKey: idempotencyKeyField,
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
    supplierName: nameField,
    currency: currencyField,
    items: { type: [damageHandoverLineSchema], required: true, default: [] },
    totalCreditMinor: moneyField,
    creditBalanceAfterMinor: moneyField,
    reference: { type: String, trim: true },
    notes: { type: String, trim: true },
    status: {
      type: String,
      required: true,
      enum: ["recorded", "cancelled"],
      default: "recorded",
    },
  },
  financialDocumentOptions,
);

damageHandoverSchema.pre("validate", function () {
  if (!this.items?.length) {
    this.invalidate("items", "Add at least one damaged product line to hand over.");
    return;
  }
  const seen = new Set<string>();
  for (const line of this.items) {
    if (!line) {
      this.invalidate("items", "Handover lines cannot be empty.");
      continue;
    }
    const key = `${line.driverSaleId?.toString()}:${line.productId?.toString()}`;
    if (seen.has(key)) {
      this.invalidate("items", "Each dispatch product can appear only once per handover.");
    }
    seen.add(key);
  }
  if (!matchesMinorTotal(this.totalCreditMinor, this.items.map(line => line?.creditMinor))) {
    this.invalidate("totalCreditMinor", "Total handover credit must match the sum of line credits.");
  }
});

damageHandoverSchema.index({ handoverNumber: 1 }, { unique: true });
damageHandoverSchema.index({ idempotencyKey: 1 }, { unique: true });
damageHandoverSchema.index({ businessDate: -1, createdAt: -1, _id: -1 });
damageHandoverSchema.index({ status: 1, businessDate: -1, createdAt: -1, _id: -1 });
damageHandoverSchema.index({ supplierId: 1, businessDate: -1 });
damageHandoverSchema.index({ "items.driverSaleId": 1, "items.productId": 1 });

export const DamageHandover = model("DamageHandover", damageHandoverSchema, "damageHandovers");
