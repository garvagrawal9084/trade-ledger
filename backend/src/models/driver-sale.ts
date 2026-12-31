import { model, Schema, Types } from "mongoose";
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
  optionalNonnegativeIntegerField,
  optionalPositiveIntegerField,
  pendingMoneyField,
  pendingQuantityField,
  quantityField,
} from "./fields.ts";

function decimalParts(value: Types.Decimal128) {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value.toString());
  if (!match) return null;
  const fractionalDigits = match[3] ?? "";
  const digits = BigInt(match[2] + fractionalDigits);
  return {
    coefficient: match[1] === "-" ? -digits : digits,
    exponent: Number(match[4] ?? 0) - fractionalDigits.length,
  };
}

function decimalsTripleAddTo(
  first: Types.Decimal128,
  second: Types.Decimal128,
  third: Types.Decimal128,
  total: Types.Decimal128,
) {
  const a = decimalParts(first);
  const b = decimalParts(second);
  const c = decimalParts(third);
  const t = decimalParts(total);
  if (!a || !b || !c || !t) return false;
  const exponent = Math.min(a.exponent, b.exponent, c.exponent, t.exponent);
  const toInt = (parts: { coefficient: bigint; exponent: number }) =>
    parts.coefficient * 10n ** BigInt(parts.exponent - exponent);
  return toInt(a) + toInt(b) + toInt(c) === toInt(t);
}

function matchesMinorPairTotal(
  total: number | null | undefined,
  first: (number | null | undefined)[],
  second: (number | null | undefined)[],
) {
  if (total == null || !Number.isSafeInteger(total)) return false;
  let sum = 0n;
  for (const value of first) {
    if (value == null || !Number.isSafeInteger(value)) return false;
    sum += BigInt(value);
  }
  for (const value of second) {
    if (value == null || !Number.isSafeInteger(value)) return false;
    sum += BigInt(value);
  }
  return sum === BigInt(total);
}

const zeroDecimal = Types.Decimal128.fromString("0");

const driverSaleLineSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: nameField,
    unit: { type: String, trim: true },
    piecesPerCrate: optionalPositiveIntegerField,
    crateCount: optionalNonnegativeIntegerField,
    loosePieces: optionalNonnegativeIntegerField,
    saleUnitPriceMinor: moneyField,
    dispatchedQuantity: quantityField,
    returnedQuantity: pendingQuantityField,
    damagedQuantity: pendingQuantityField,
    soldQuantity: pendingQuantityField,
    grossAmountMinor: pendingMoneyField,
    returnAmountMinor: pendingMoneyField,
    damageReturnAmountMinor: pendingMoneyField,
    netSalesAmountMinor: pendingMoneyField,
  },
  { strict: "throw" },
);

driverSaleLineSchema.pre("validate", function () {
  const hasCrateFields =
    this.piecesPerCrate != null || this.crateCount != null || this.loosePieces != null;
  if (hasCrateFields) {
    if (this.piecesPerCrate == null || this.crateCount == null || this.loosePieces == null) {
      this.invalidate(
        "crateCount",
        "Crate dispatches require pieces per crate, crate count, and loose pieces.",
      );
    } else if (this.dispatchedQuantity != null) {
      const expected =
        BigInt(this.crateCount) * BigInt(this.piecesPerCrate) + BigInt(this.loosePieces);
      if (
        !decimalsAddTo(
          Types.Decimal128.fromString(expected.toString()),
          zeroDecimal,
          this.dispatchedQuantity,
        )
      ) {
        this.invalidate(
          "dispatchedQuantity",
          "Dispatched quantity must equal crates × pieces per crate + loose pieces.",
        );
      }
    }
  }
  if (
    this.returnedQuantity != null &&
    this.dispatchedQuantity != null &&
    !decimalAtMost(this.returnedQuantity, this.dispatchedQuantity)
  ) {
    this.invalidate("returnedQuantity", "Returns cannot exceed the dispatched quantity.");
  }
  if (
    this.damagedQuantity != null &&
    this.dispatchedQuantity != null &&
    !decimalAtMost(this.damagedQuantity, this.dispatchedQuantity)
  ) {
    this.invalidate("damagedQuantity", "Damaged returns cannot exceed the dispatched quantity.");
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
    this.dispatchedQuantity != null
  ) {
    const damaged = this.damagedQuantity ?? zeroDecimal;
    if (!decimalsTripleAddTo(this.returnedQuantity, damaged, this.soldQuantity, this.dispatchedQuantity)) {
      this.invalidate(
        "soldQuantity",
        this.damagedQuantity != null
          ? "Sold, good returned, and damaged returned quantities must add up to the dispatched quantity."
          : "Sold and returned quantities must add up to the dispatched quantity.",
      );
    }
  }
  if (
    this.returnedQuantity == null &&
    (this.soldQuantity != null ||
      this.damagedQuantity != null ||
      this.returnAmountMinor != null ||
      this.damageReturnAmountMinor != null ||
      this.netSalesAmountMinor != null)
  ) {
    this.invalidate("returnedQuantity", "Return quantities must be confirmed before recording sales amounts.");
  }
  if (this.damagedQuantity == null && this.damageReturnAmountMinor != null) {
    this.invalidate("damagedQuantity", "Damaged quantity must be confirmed before recording its return amount.");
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
    damageReturnTotalMinor: pendingMoneyField,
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
  let hasDamageAmounts = false;
  for (const [index, line] of lines.entries()) {
    if (!line || line.grossAmountMinor == null) {
      this.invalidate(`items.${index}.grossAmountMinor`, "A dispatch line requires its gross value.");
    }
    if (line?.damageReturnAmountMinor != null || line?.damagedQuantity != null) {
      hasDamageAmounts = true;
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
  if (this.status === "finalized") {
    if (
      !matchesMinorTotal(this.returnTotalMinor, lines.map((line) => line?.returnAmountMinor)) ||
      !matchesMinorTotal(this.netSalesTotalMinor, lines.map((line) => line?.netSalesAmountMinor))
    ) {
      this.invalidate("netSalesTotalMinor", "Finalized totals must match the corresponding sales line amounts.");
    }
    if (hasDamageAmounts && this.damageReturnTotalMinor == null) {
      this.invalidate("damageReturnTotalMinor", "Damaged return total is required when lines include damaged returns.");
    }
    if (
      this.damageReturnTotalMinor != null &&
      !matchesMinorTotal(this.damageReturnTotalMinor, lines.map((line) => line?.damageReturnAmountMinor ?? 0))
    ) {
      this.invalidate("damageReturnTotalMinor", "Damaged return total must match the damaged return line amounts.");
    }
    if (
      !matchesMinorPairTotal(
        this.grossTotalMinor,
        [this.returnTotalMinor, this.damageReturnTotalMinor ?? 0],
        [this.netSalesTotalMinor],
      )
    ) {
      this.invalidate("netSalesTotalMinor", "Returns, damaged returns, and net sales must add up to gross dispatch value.");
    }
  }
});

driverSaleSchema.index({ dispatchNumber: 1 }, { unique: true });
driverSaleSchema.index({ idempotencyKey: 1 }, { unique: true });
driverSaleSchema.index({ businessDate: 1, status: 1 });
driverSaleSchema.index({ businessDate: -1, createdAt: -1, _id: -1 });
driverSaleSchema.index({ status: 1, businessDate: -1, createdAt: -1, _id: -1 });
driverSaleSchema.index({ driverId: 1, businessDate: 1 });
driverSaleSchema.index({ areaId: 1, businessDate: 1 });
driverSaleSchema.index({ "items.productId": 1, businessDate: 1 });

export const DriverSale = model("DriverSale", driverSaleSchema, "driverSales");
