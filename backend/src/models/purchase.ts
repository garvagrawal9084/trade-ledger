import { model, Schema, Types } from "mongoose";
import {
  businessDateField,
  currencyField,
  decimalAtMost,
  decimalsAddTo,
  discountSchema,
  financialDocumentOptions,
  idempotencyKeyField,
  matchesMinorTotal,
  moneyField,
  nameField,
  optionalNonnegativeIntegerField,
  optionalPositiveIntegerField,
  pendingMoneyField,
  pendingSignedMoneyField,
  quantityField,
} from "./fields.ts";

const purchaseLineSchema = new Schema(
  {
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier" },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: nameField,
    unit: { type: String, trim: true },
    piecesPerCrate: optionalPositiveIntegerField,
    crateCount: optionalNonnegativeIntegerField,
    loosePieces: optionalNonnegativeIntegerField,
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
  const hasCrateFields =
    this.piecesPerCrate != null || this.crateCount != null || this.loosePieces != null;
  if (hasCrateFields) {
    if (this.piecesPerCrate == null || this.crateCount == null || this.loosePieces == null) {
      this.invalidate(
        "crateCount",
        "Crate purchases require pieces per crate, crate count, and loose pieces.",
      );
    } else if (this.quantity != null) {
      const expected =
        BigInt(this.crateCount) * BigInt(this.piecesPerCrate) + BigInt(this.loosePieces);
      if (
        !decimalsAddTo(
          Types.Decimal128.fromString(expected.toString()),
          Types.Decimal128.fromString("0"),
          this.quantity,
        )
      ) {
        this.invalidate(
          "quantity",
          "Total quantity must equal crates × pieces per crate + loose pieces.",
        );
      }
    }
  }
  if (
    this.quantity != null &&
    this.damagedQuantity != null &&
    !decimalAtMost(this.damagedQuantity, this.quantity)
  ) {
    this.invalidate("damagedQuantity", "Damage cannot exceed the purchase quantity.");
  }
});

const purchaseSupplierSchema = new Schema({
  supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
  supplierName: nameField,
  supplierInvoiceNumber: { type: String, trim: true },
  tradeDiscount1Minor: pendingMoneyField,
  tradeDiscount2Minor: pendingMoneyField,
  roundOffMinor: pendingSignedMoneyField,
}, { _id: false, strict: "throw" });

const purchaseSchema = new Schema(
  {
    businessDate: businessDateField,
    invoiceNumber: { ...nameField, immutable: true },
    idempotencyKey: idempotencyKeyField,
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier" },
    supplierName: nameField,
    supplierInvoiceNumber: { type: String, trim: true },
    suppliers: { type: [purchaseSupplierSchema], default: undefined },
    currency: currencyField,
    items: { type: [purchaseLineSchema], required: true, default: [] },
    grossTotalMinor: pendingMoneyField,
    damageTotalMinor: pendingMoneyField,
    discountTotalMinor: pendingMoneyField,
    tradeDiscount1TotalMinor: pendingMoneyField,
    tradeDiscount2TotalMinor: pendingMoneyField,
    roundOffTotalMinor: pendingSignedMoneyField,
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

  if (this.suppliers) {
    const supplierIds = this.suppliers.map(supplier => supplier?.supplierId?.toString());
    const lineSupplierIds = (this.items ?? []).map(line => line?.supplierId?.toString());
    if (!supplierIds.length || supplierIds.some(id => !id) || new Set(supplierIds).size !== supplierIds.length ||
      supplierIds.some(id => !lineSupplierIds.includes(id)) || lineSupplierIds.some(id => !id || !supplierIds.includes(id))) {
      this.invalidate("suppliers", "Each purchase supplier must have at least one line and each line must belong to a supplier on the invoice.");
    }
    const lineKeys = (this.items ?? []).map(line => `${line?.supplierId}:${line?.productId}`);
    if (new Set(lineKeys).size !== lineKeys.length) this.invalidate("items", "A product can appear only once per supplier.");
  }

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
  const lineNetSum = lines.reduce<bigint | null>((sum, line) => {
    if (sum === null || line?.totalAmountMinor == null || !Number.isSafeInteger(line.totalAmountMinor)) return null;
    return sum + BigInt(line.totalAmountMinor);
  }, 0n);
  const td1Total = this.tradeDiscount1TotalMinor ?? 0;
  const td2Total = this.tradeDiscount2TotalMinor ?? 0;
  const roundOffTotal = this.roundOffTotalMinor ?? 0;

  if (this.suppliers?.length) {
    const supplierTd1Sum = this.suppliers.reduce((sum, s) => sum + BigInt(s?.tradeDiscount1Minor ?? 0), 0n);
    const supplierTd2Sum = this.suppliers.reduce((sum, s) => sum + BigInt(s?.tradeDiscount2Minor ?? 0), 0n);
    const supplierRoundOffSum = this.suppliers.reduce((sum, s) => sum + BigInt(s?.roundOffMinor ?? 0), 0n);
    if (
      supplierTd1Sum !== BigInt(td1Total) ||
      supplierTd2Sum !== BigInt(td2Total) ||
      supplierRoundOffSum !== BigInt(roundOffTotal)
    ) {
      this.invalidate("netTotalMinor", "Invoice trade discount and round-off totals must match supplier adjustments.");
    }
    for (const supplier of this.suppliers) {
      const supplierLineNet = lines
        .filter(line => line?.supplierId?.toString() === supplier?.supplierId?.toString())
        .reduce((sum, line) => sum + BigInt(line?.totalAmountMinor ?? 0), 0n);
      const supplierTd = BigInt(supplier?.tradeDiscount1Minor ?? 0) + BigInt(supplier?.tradeDiscount2Minor ?? 0);
      if (supplierTd > supplierLineNet) {
        this.invalidate("suppliers", "Trade discounts cannot exceed the supplier subtotal.");
      } else if (supplierLineNet - supplierTd + BigInt(supplier?.roundOffMinor ?? 0) < 0n) {
        this.invalidate("suppliers", "Round off cannot make the supplier total negative.");
      }
    }
  }

  const expectedNet = lineNetSum === null
    ? null
    : lineNetSum - BigInt(td1Total) - BigInt(td2Total) + BigInt(roundOffTotal);
  if (
    !matchesMinorTotal(this.grossTotalMinor, lines.map((line) => line?.grossAmountMinor)) ||
    !matchesMinorTotal(this.damageTotalMinor, lines.map((line) => line?.damageDeductionMinor)) ||
    !matchesMinorTotal(this.discountTotalMinor, lines.map((line) => line?.discountAmountMinor)) ||
    lineNetSum === null ||
    BigInt(td1Total) + BigInt(td2Total) > lineNetSum ||
    expectedNet === null ||
    expectedNet < 0n ||
    BigInt(this.netTotalMinor!) !== expectedNet
  ) {
    this.invalidate("netTotalMinor", "Invoice totals must match their corresponding line amounts.");
  }
});

purchaseSchema.index({ invoiceNumber: 1 }, { unique: true });
purchaseSchema.index({ idempotencyKey: 1 }, { unique: true });
purchaseSchema.index({ businessDate: 1, status: 1 });
purchaseSchema.index({ businessDate: -1, createdAt: -1, _id: -1 });
purchaseSchema.index({ status: 1, businessDate: -1, createdAt: -1, _id: -1 });
purchaseSchema.index({ supplierId: 1, businessDate: 1 });
purchaseSchema.index({ "suppliers.supplierId": 1, businessDate: 1 });
purchaseSchema.index({ "items.productId": 1, businessDate: 1 });

export const Purchase = model("Purchase", purchaseSchema, "purchases");
