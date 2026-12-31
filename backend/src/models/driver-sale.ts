import { model, Schema } from "mongoose";
import {
  businessDateField,
  currencyField,
  decimalAtMost,
  decimalsAddTo,
  financialDocumentOptions,
  idempotencyKeyField,
  matchesMinorTotal,
  moneyField,
  nameField,
  pendingMoneyField,
  pendingQuantityField,
  quantityField,
} from "./fields.ts";

const driverSaleLineSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: nameField,
    unit: { type: String, trim: true },
    saleUnitPriceMinor: moneyField,
    dispatchedQuantity: quantityField,
    returnedQuantity: pendingQuantityField,
    soldQuantity: pendingQuantityField,
    grossAmountMinor: pendingMoneyField,
    returnAmountMinor: pendingMoneyField,
    netSalesAmountMinor: pendingMoneyField,
  },
  { strict: "throw" },
);

driverSaleLineSchema.pre("validate", function () {
  if (
    this.returnedQuantity != null &&
    this.dispatchedQuantity != null &&
    !decimalAtMost(this.returnedQuantity, this.dispatchedQuantity)
  ) {
    this.invalidate("returnedQuantity", "Returns cannot exceed the dispatched quantity.");
  }
  if (
    this.soldQuantity != null &&
    this.dispatchedQuantity != null &&
    !decimalAtMost(this.soldQuantity, this.dispatchedQuantity)
  ) {
    this.invalidate("soldQuantity", "Sales cannot exceed the dispatched quantity.");
  }
  if (
    this.returnedQuantity != null &&
    this.soldQuantity != null &&
    this.dispatchedQuantity != null &&
    !decimalsAddTo(this.returnedQuantity, this.soldQuantity, this.dispatchedQuantity)
  ) {
    this.invalidate("soldQuantity", "Sold and returned quantities must add up to the dispatched quantity.");
  }
  if (
    this.returnedQuantity == null &&
    (this.soldQuantity != null ||
      this.returnAmountMinor != null ||
      this.netSalesAmountMinor != null)
  ) {
    this.invalidate("returnedQuantity", "Return quantities must be confirmed before recording sales amounts.");
  }
});

const driverSaleSchema = new Schema(
  {
    businessDate: businessDateField,
    dispatchNumber: { ...nameField, immutable: true },
    idempotencyKey: idempotencyKeyField,
    driverId: { type: Schema.Types.ObjectId, ref: "Driver", required: true },
    driverName: nameField,
    areaId: { type: Schema.Types.ObjectId, ref: "Area", default: null },
    areaName: { type: String, trim: true, default: null },
    currency: currencyField,
    items: { type: [driverSaleLineSchema], required: true, default: [] },
    grossTotalMinor: pendingMoneyField,
    returnTotalMinor: pendingMoneyField,
    netSalesTotalMinor: pendingMoneyField,
    status: {
      type: String,
      required: true,
      enum: ["draft", "dispatched", "finalized", "cancelled"],
      default: "draft",
    },
  },
  financialDocumentOptions,
);

driverSaleSchema.pre("validate", function () {
  if (this.items?.some((line) => line == null)) {
    this.invalidate("items", "Dispatch lines cannot be empty entries.");
  }
  if (this.status !== "dispatched" && this.status !== "finalized") return;

  if (!this.items?.length) {
    this.invalidate("items", "A dispatch requires at least one product.");
  }
  if (this.grossTotalMinor == null) {
    this.invalidate("grossTotalMinor", "A dispatch requires the gross dispatch value.");
  }
  const lines = this.items ?? [];
  if (!matchesMinorTotal(this.grossTotalMinor, lines.map((line) => line?.grossAmountMinor))) {
    this.invalidate("grossTotalMinor", "Gross dispatch total must match the dispatch lines.");
  }
  for (const [index, line] of (this.items ?? []).entries()) {
    if (!line || line.grossAmountMinor == null) {
      this.invalidate(`items.${index}.grossAmountMinor`, "A dispatch line requires its gross value.");
    }
    if (
      this.status === "finalized" &&
      (!line ||
        line.returnedQuantity == null ||
        line.soldQuantity == null ||
        line.returnAmountMinor == null ||
        line.netSalesAmountMinor == null)
    ) {
      this.invalidate(`items.${index}`, "Finalized sales require confirmed returns and sales amounts.");
    }
  }
  if (
    this.status === "finalized" &&
    (this.returnTotalMinor == null || this.netSalesTotalMinor == null)
  ) {
    this.invalidate("netSalesTotalMinor", "Finalized sales require return and net sales totals.");
  }
  if (
    this.status === "finalized" &&
    (!matchesMinorTotal(this.returnTotalMinor, lines.map((line) => line?.returnAmountMinor)) ||
      !matchesMinorTotal(this.netSalesTotalMinor, lines.map((line) => line?.netSalesAmountMinor)))
  ) {
    this.invalidate("netSalesTotalMinor", "Finalized totals must match the corresponding sales line amounts.");
  }
});

driverSaleSchema.index({ dispatchNumber: 1 }, { unique: true });
driverSaleSchema.index({ idempotencyKey: 1 }, { unique: true });
driverSaleSchema.index({ businessDate: 1, status: 1 });
driverSaleSchema.index({ driverId: 1, businessDate: 1 });
driverSaleSchema.index({ areaId: 1, businessDate: 1 });
driverSaleSchema.index({ "items.productId": 1, businessDate: 1 });

export const DriverSale = model("DriverSale", driverSaleSchema, "driverSales");
