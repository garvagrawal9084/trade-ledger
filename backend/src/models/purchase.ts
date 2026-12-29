import { model, Schema } from "mongoose";
import {
  businessDateField,
  currencyField,
  decimalAtMost,
  discountSchema,
  financialDocumentOptions,
  idempotencyKeyField,
  matchesMinorTotal,
  moneyField,
  nameField,
  pendingMoneyField,
  quantityField,
} from "./fields.ts";

const purchaseLineSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: nameField,
    unit: { type: String, trim: true },
    unitPriceMinor: moneyField,
    quantity: quantityField,
    damagedQuantity: quantityField,
    less: { type: discountSchema, default: null },
    damageTreatment: {
      type: String,
      enum: ["reportedOnly", "credited"],
      default: null,
    },
    grossAmountMinor: pendingMoneyField,
    damageDeductionMinor: pendingMoneyField,
    discountAmountMinor: pendingMoneyField,
    totalAmountMinor: pendingMoneyField,
  },
  { strict: "throw" },
);

purchaseLineSchema.pre("validate", function () {
  if (
    this.quantity != null &&
    this.damagedQuantity != null &&
    !decimalAtMost(this.damagedQuantity, this.quantity)
  ) {
    this.invalidate("damagedQuantity", "Damage cannot exceed the purchase quantity.");
  }
});

const purchaseSchema = new Schema(
  {
    businessDate: businessDateField,
    invoiceNumber: { ...nameField, immutable: true },
    idempotencyKey: idempotencyKeyField,
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier" },
    supplierName: nameField,
    supplierInvoiceNumber: { type: String, trim: true },
    currency: currencyField,
    items: { type: [purchaseLineSchema], required: true, default: [] },
    grossTotalMinor: pendingMoneyField,
    damageTotalMinor: pendingMoneyField,
    discountTotalMinor: pendingMoneyField,
    netTotalMinor: pendingMoneyField,
    status: {
      type: String,
      required: true,
      enum: ["draft", "finalized", "cancelled"],
      default: "draft",
    },
  },
  financialDocumentOptions,
);

purchaseSchema.pre("validate", function () {
  if (this.items?.some((line) => line == null)) {
    this.invalidate("items", "Purchase lines cannot be empty entries.");
  }
  if (this.status !== "finalized") return;

  if (!this.items?.length) {
    this.invalidate("items", "A finalized purchase requires at least one product.");
  }
  for (const [index, line] of (this.items ?? []).entries()) {
    if (
      !line ||
      line.less == null ||
      line.damageTreatment == null ||
      line.grossAmountMinor == null ||
      line.damageDeductionMinor == null ||
      line.discountAmountMinor == null ||
      line.totalAmountMinor == null
    ) {
      this.invalidate(`items.${index}`, "Finalized purchase lines require confirmed terms and amounts.");
    }
  }
  if (
    this.grossTotalMinor == null ||
    this.damageTotalMinor == null ||
    this.discountTotalMinor == null ||
    this.netTotalMinor == null
  ) {
    this.invalidate("netTotalMinor", "A finalized purchase requires all invoice totals.");
  }

  const lines = this.items ?? [];
  if (
    !matchesMinorTotal(this.grossTotalMinor, lines.map((line) => line?.grossAmountMinor)) ||
    !matchesMinorTotal(this.damageTotalMinor, lines.map((line) => line?.damageDeductionMinor)) ||
    !matchesMinorTotal(this.discountTotalMinor, lines.map((line) => line?.discountAmountMinor)) ||
    !matchesMinorTotal(this.netTotalMinor, lines.map((line) => line?.totalAmountMinor))
  ) {
    this.invalidate("netTotalMinor", "Invoice totals must match their corresponding line amounts.");
  }
});

purchaseSchema.index({ invoiceNumber: 1 }, { unique: true });
purchaseSchema.index({ idempotencyKey: 1 }, { unique: true });
purchaseSchema.index({ businessDate: 1, status: 1 });
purchaseSchema.index({ supplierId: 1, businessDate: 1 });
purchaseSchema.index({ "items.productId": 1, businessDate: 1 });

export const Purchase = model("Purchase", purchaseSchema, "purchases");
