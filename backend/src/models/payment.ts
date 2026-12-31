import { model, Schema } from "mongoose";
import {
  businessDateField,
  currencyField,
  financialDocumentOptions,
  idempotencyKeyField,
  moneyField,
  nameField,
} from "./fields.ts";

const allocationSchema = new Schema(
  {
    purchaseId: { type: Schema.Types.ObjectId, ref: "Purchase", required: true },
    amountMinor: moneyField,
  },
  { _id: false, strict: "throw" },
);

const paymentSchema = new Schema(
  {
    businessDate: businessDateField,
    receiptNumber: { ...nameField, immutable: true },
    idempotencyKey: idempotencyKeyField,
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier" },
    supplierName: { type: String, trim: true },
    currency: currencyField,
    amountMinor: moneyField,
    allocations: { type: [allocationSchema], required: true, default: [] },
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

paymentSchema.pre("validate", function () {
  let allocatedMinor = 0n;
  const purchaseIds = new Set<string>();

  for (const allocation of this.allocations ?? []) {
    if (!allocation) {
      this.invalidate("allocations", "Allocations cannot contain empty entries.");
      continue;
    }
    if (allocation.purchaseId != null) {
      const purchaseId = allocation.purchaseId.toString();
      if (purchaseIds.has(purchaseId)) {
        this.invalidate("allocations", "An invoice can appear only once per payment.");
      }
      purchaseIds.add(purchaseId);
    }
    if (Number.isSafeInteger(allocation.amountMinor)) {
      allocatedMinor += BigInt(allocation.amountMinor);
    }
  }

  if (
    Number.isSafeInteger(this.amountMinor) &&
    allocatedMinor > BigInt(this.amountMinor)
  ) {
    this.invalidate("allocations", "Allocations cannot exceed the payment amount.");
  }
});

paymentSchema.index({ receiptNumber: 1 }, { unique: true });
paymentSchema.index({ idempotencyKey: 1 }, { unique: true });
paymentSchema.index({ businessDate: 1, status: 1 });
paymentSchema.index({ businessDate: -1, createdAt: -1, _id: -1 });
paymentSchema.index({ status: 1, businessDate: -1, createdAt: -1, _id: -1 });
paymentSchema.index({ "allocations.purchaseId": 1 });

export const Payment = model("Payment", paymentSchema, "payments");
