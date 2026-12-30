import { model, Schema } from "mongoose";
import { financialDocumentOptions, moneyField, nameField } from "./fields.ts";

const balanceSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, ref: "Supplier" },
  balanceMinor: moneyField,
}, financialDocumentOptions);

const purchaseCreditSchema = new Schema({
  purchaseId: { type: Schema.Types.ObjectId, ref: "Purchase", required: true, immutable: true },
  supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true, immutable: true },
  requestFingerprint: { ...nameField, immutable: true },
  earnedMinor: moneyField,
  appliedMinor: moneyField,
  payableMinor: moneyField,
  balanceAfterMinor: moneyField,
  lines: [{ productId: { type: Schema.Types.ObjectId, required: true }, creditMinor: moneyField }],
}, financialDocumentOptions);

purchaseCreditSchema.index({ purchaseId: 1, supplierId: 1 }, { unique: true });
purchaseCreditSchema.index({ supplierId: 1, createdAt: 1 });

export const SupplierCreditBalance = model("SupplierCreditBalance", balanceSchema, "supplierCreditBalances");
export const PurchaseCredit = model("PurchaseCredit", purchaseCreditSchema, "purchaseCredits");
