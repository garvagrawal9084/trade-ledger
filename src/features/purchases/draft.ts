import type { MasterRecord } from "@/features/master-data/api";
import type { Discount } from "@/features/products/api";
import type { DiscountMode } from "@/features/products/form";
import type { SupplierPrice } from "./supplier-pricing-api";
import { moneyInput, parseMoneyMinor, parsePercentage, parseSignedMoneyMinor } from "@/utils/money";
import {
  computeCrateTotalPieces,
  parseNonnegativeInteger,
  parseQuantity,
  quantityAtMost,
} from "@/utils/quantity";
import { isBusinessDate } from "./business-date";
import {
  calculatePurchaseLine,
  calculateSupplierInvoiceTotals,
  computeNearestRupeeRoundOffMinor,
  sumMinorAmounts,
  sumSignedMinorAmounts,
} from "../../../backend/src/utils/purchase-calculation";

export type PurchaseLineDraft = {
  supplierPriceId: string;
  productId: string;
  productName: string;
  unit: string | null;
  piecesPerCrate: number | null;
  crateCount: string;
  loosePieces: string;
  unitPrice: string;
  quantity: string;
  damagedQuantity: string;
  discountMode: DiscountMode;
  discountValue: string;
  damageCredit: string;
};

export type SupplierPurchaseDraft = {
  supplier: Pick<MasterRecord, "id" | "name">;
  creditApplied: string;
  tradeDiscount1: string;
  tradeDiscount2: string;
  roundOff: string;
  lines: PurchaseLineDraft[];
};

export type SupplierAdjustmentErrors = Partial<Record<"tradeDiscount1" | "tradeDiscount2" | "roundOff", string>>;

export type PurchaseDraft = {
  businessDate: string;
  invoiceNumber: string;
  suppliers: SupplierPurchaseDraft[];
};

export type PurchaseLineErrors = Partial<Record<"quantity" | "crateCount" | "loosePieces" | "damagedQuantity" | "unitPrice" | "discountValue" | "discountMode" | "damageCredit", string>>;

export function emptyPurchaseDraft(businessDate: string): PurchaseDraft {
  return { businessDate, invoiceNumber: "", suppliers: [] };
}

export function createSupplierDraft(supplier: SupplierPurchaseDraft["supplier"]): SupplierPurchaseDraft {
  return {
    supplier: { id: supplier.id, name: supplier.name },
    creditApplied: "0",
    tradeDiscount1: "0",
    tradeDiscount2: "0",
    roundOff: "0",
    lines: [],
  };
}

export function createPurchaseLine(product: SupplierPrice): PurchaseLineDraft {
  const discount = product.less;
  return {
    supplierPriceId: product.id,
    productId: product.productId,
    productName: product.productName,
    unit: product.unit,
    piecesPerCrate: product.piecesPerCrate,
    crateCount: "",
    loosePieces: "0",
    unitPrice: moneyInput(product.purchasePriceMinor),
    quantity: "",
    damagedQuantity: "0",
    discountMode: discount?.type ?? "unset",
    discountValue: discount?.type === "percentage" ? discount.percentage
      : discount?.type === "perUnit" || discount?.type === "fixedLine" ? moneyInput(discount.amountMinor) : "",
    damageCredit: "0",
  };
}

export function resolvePurchaseLineQuantity(line: Pick<PurchaseLineDraft, "piecesPerCrate" | "crateCount" | "loosePieces" | "quantity">): {
  quantity: string | null;
  crateCount: number | null;
  loosePieces: number | null;
  crateError?: string;
  looseError?: string;
  quantityError?: string;
} {
  if (line.piecesPerCrate === null) {
    const quantity = parseQuantity(line.quantity);
    return {
      quantity: quantity === null || quantity === "0" ? null : quantity,
      crateCount: null,
      loosePieces: null,
      ...(quantity === null || quantity === "0" ? { quantityError: "Enter a quantity greater than zero." } : {}),
    };
  }

  const rawCrates = line.crateCount.trim();
  const rawLoose = line.loosePieces.trim();
  const crateCount = rawCrates === "" ? 0 : parseNonnegativeInteger(rawCrates);
  const loosePieces = rawLoose === "" ? 0 : parseNonnegativeInteger(rawLoose);
  let crateError: string | undefined;
  let looseError: string | undefined;

  if (crateCount === null) crateError = "Enter whole crates (0 or more).";
  if (loosePieces === null) looseError = "Enter whole loose pieces (0 or more).";
  if (crateCount === null || loosePieces === null) {
    return { quantity: null, crateCount, loosePieces, crateError, looseError };
  }
  if (crateCount === 0 && loosePieces === 0) {
    return {
      quantity: null,
      crateCount,
      loosePieces,
      crateError: "Enter at least 1 crate or loose piece.",
    };
  }
  try {
    return {
      quantity: computeCrateTotalPieces(crateCount, line.piecesPerCrate, loosePieces),
      crateCount,
      loosePieces,
    };
  } catch (error) {
    return {
      quantity: null,
      crateCount,
      loosePieces,
      crateError: error instanceof Error ? error.message : "Invalid crate quantity.",
    };
  }
}

export function parsePurchaseDiscount(line: Pick<PurchaseLineDraft, "discountMode" | "discountValue">): Discount | null {
  if (line.discountMode === "none") return { type: "none", percentage: null, amountMinor: null };
  if (line.discountMode === "percentage") {
    const percentage = parsePercentage(line.discountValue);
    return percentage === null ? null : { type: "percentage", percentage, amountMinor: null };
  }
  if (line.discountMode === "perUnit" || line.discountMode === "fixedLine") {
    const amountMinor = parseMoneyMinor(line.discountValue);
    return amountMinor === null ? null : { type: line.discountMode, percentage: null, amountMinor };
  }
  return null;
}

export function validatePurchaseLine(line: PurchaseLineDraft): PurchaseLineErrors {
  const errors: PurchaseLineErrors = {};
  const resolved = resolvePurchaseLineQuantity(line);
  const quantity = resolved.quantity;
  const damage = parseQuantity(line.damagedQuantity);

  if (resolved.crateError) errors.crateCount = resolved.crateError;
  if (resolved.looseError) errors.loosePieces = resolved.looseError;
  if (resolved.quantityError) errors.quantity = resolved.quantityError;
  if (damage === null) errors.damagedQuantity = "Enter a nonnegative damaged quantity.";
  else if (quantity !== null && !quantityAtMost(damage, quantity)) {
    errors.damagedQuantity = line.piecesPerCrate !== null
      ? `Damaged pieces cannot exceed total quantity (${quantity} pcs).`
      : "Damage cannot exceed the purchase quantity.";
  }
  if (parseMoneyMinor(line.unitPrice) === null) errors.unitPrice = "Enter an amount with up to two decimal places.";
  const credit = parseMoneyMinor(line.damageCredit);
  if (credit === null) errors.damageCredit = "Enter a valid credit amount.";
  else if (credit > 0 && damage === "0") errors.damageCredit = "Damage credit requires damaged quantity.";
  if (line.discountMode === "unset") errors.discountMode = "Choose a LESS type.";
  if (line.discountMode !== "unset" && parsePurchaseDiscount(line) === null) {
    errors.discountValue = line.discountMode === "percentage" ? "Enter a percentage between 0 and 100." : "Enter a valid discount amount.";
  }
  return errors;
}

export function validateSupplierAdjustments(draft: Pick<SupplierPurchaseDraft, "tradeDiscount1" | "tradeDiscount2" | "roundOff">): SupplierAdjustmentErrors {
  const errors: SupplierAdjustmentErrors = {};
  if (parseMoneyMinor(draft.tradeDiscount1) === null) {
    errors.tradeDiscount1 = "Enter a valid amount with up to two decimal places.";
  }
  if (parseMoneyMinor(draft.tradeDiscount2) === null) {
    errors.tradeDiscount2 = "Enter a valid amount with up to two decimal places.";
  }
  if (parseSignedMoneyMinor(draft.roundOff) === null) {
    errors.roundOff = "Enter a signed amount (e.g. -0.06 or +0.40).";
  }
  return errors;
}

export function validatePurchaseDraft(draft: PurchaseDraft) {
  const businessDate = isBusinessDate(draft.businessDate) ? undefined : "Enter a valid purchase date.";
  const supplier = draft.suppliers.length ? undefined : "Add at least one supplier.";
  const suppliers = Object.fromEntries(draft.suppliers.map(group => {
    const products = group.lines.length ? undefined : "Add at least one product for this supplier.";
    const lines = Object.fromEntries(group.lines.map(line => [line.productId, validatePurchaseLine(line)]));
    const adjustments = validateSupplierAdjustments(group);
    return [
      group.supplier.id,
      {
        products,
        lines,
        adjustments,
        valid: !products && !Object.keys(adjustments).length && Object.values(lines).every(errors => !Object.keys(errors).length),
      },
    ];
  }));
  const valid = !businessDate && !supplier && Object.values(suppliers).every(group => group.valid);
  return { valid, businessDate, supplier, suppliers };
}

export function previewPurchaseLine(line: PurchaseLineDraft) {
  const resolved = resolvePurchaseLineQuantity(line);
  const unitPriceMinor = parseMoneyMinor(line.unitPrice);
  const less = parsePurchaseDiscount(line);
  if (resolved.quantity === null || unitPriceMinor === null || !less) return null;
  const errors = validatePurchaseLine(line);
  if (errors.quantity || errors.crateCount || errors.loosePieces || errors.unitPrice || errors.discountMode || errors.discountValue) return null;
  try {
    return {
      ...calculatePurchaseLine(resolved.quantity, unitPriceMinor, less),
      quantity: resolved.quantity,
      crateCount: resolved.crateCount,
      loosePieces: resolved.loosePieces,
    };
  } catch {
    return null;
  }
}

export function previewSupplierSubTotal(group: SupplierPurchaseDraft) {
  if (!group.lines.length) return null;
  const previews = group.lines.map(previewPurchaseLine);
  if (previews.some(item => item === null)) return null;
  const lineNet = sumMinorAmounts(previews.map(item => item!.totalAmountMinor));
  const tradeDiscount1 = parseMoneyMinor(group.tradeDiscount1);
  const tradeDiscount2 = parseMoneyMinor(group.tradeDiscount2);
  if (tradeDiscount1 === null || tradeDiscount2 === null) return null;
  if (BigInt(tradeDiscount1) + BigInt(tradeDiscount2) > BigInt(lineNet)) return null;
  const subTotal = lineNet - tradeDiscount1 - tradeDiscount2;
  return {
    lineNet,
    tradeDiscount1,
    tradeDiscount2,
    subTotal,
    suggestedRoundOff: computeNearestRupeeRoundOffMinor(subTotal),
  };
}

export type PreviousCreditContext = { earnedMinor: number; appliedMinor: number; paidMinor: number };

export function supplierPurchaseTotals(
  draft: SupplierPurchaseDraft,
  availableCredit: number,
  previous?: PreviousCreditContext,
) {
  const items = draft.lines.map(line => {
    const resolved = resolvePurchaseLineQuantity(line);
    const damagedQuantity = parseQuantity(line.damagedQuantity);
    const unitPriceMinor = parseMoneyMinor(line.unitPrice);
    const damageCreditMinor = parseMoneyMinor(line.damageCredit);
    const less = parsePurchaseDiscount(line);
    if (resolved.quantity === null || damagedQuantity === null || unitPriceMinor === null || damageCreditMinor === null || !less || Object.keys(validatePurchaseLine(line)).length) throw new Error("Complete all purchase line fields.");
    return {
      productId: line.productId,
      quantity: resolved.quantity,
      crateCount: resolved.crateCount,
      loosePieces: resolved.loosePieces,
      damagedQuantity,
      unitPriceMinor,
      damageCreditMinor,
      less,
      ...calculatePurchaseLine(resolved.quantity, unitPriceMinor, less),
    };
  });
  const gross = sumMinorAmounts(items.map(item => item.grossAmountMinor));
  const discount = sumMinorAmounts(items.map(item => item.discountAmountMinor));
  const lineNet = sumMinorAmounts(items.map(item => item.totalAmountMinor));
  const tradeDiscount1 = parseMoneyMinor(draft.tradeDiscount1);
  const tradeDiscount2 = parseMoneyMinor(draft.tradeDiscount2);
  const roundOff = parseSignedMoneyMinor(draft.roundOff);
  if (tradeDiscount1 === null) throw new Error("Enter a valid Trade Discount (1) amount.");
  if (tradeDiscount2 === null) throw new Error("Enter a valid Trade Discount (2) amount.");
  if (roundOff === null) throw new Error("Enter a valid round-off amount.");
  const adjusted = calculateSupplierInvoiceTotals(lineNet, tradeDiscount1, tradeDiscount2, roundOff);
  const net = adjusted.netTotalMinor;
  const earned = sumMinorAmounts(items.map(item => item.damageCreditMinor));
  const applied = parseMoneyMinor(draft.creditApplied);
  if (applied === null || applied > net) {
    throw new Error("Credit applied cannot exceed the invoice amount.");
  }

  const payable = net - applied;
  if (previous) {
    if (payable < previous.paidMinor) {
      throw new Error(`Payable amount cannot be less than already-paid amount (₹${(previous.paidMinor / 100).toFixed(2)}).`);
    }
    const nextBalanceBigInt =
      BigInt(availableCredit) - BigInt(previous.earnedMinor) + BigInt(previous.appliedMinor) + BigInt(earned) - BigInt(applied);
    if (nextBalanceBigInt < 0n) {
      throw new Error("Damage credit earned on this invoice has already been applied elsewhere.");
    }
    const availablePriorBigInt = BigInt(availableCredit) + BigInt(previous.appliedMinor) - BigInt(previous.earnedMinor);
    if (applied > previous.appliedMinor && BigInt(applied) > availablePriorBigInt) {
      throw new Error("Credit applied cannot exceed the available prior credit balance.");
    }
    return {
      items,
      gross,
      discount,
      lineNet,
      tradeDiscount1,
      tradeDiscount2,
      subTotal: adjusted.subTotalMinor,
      roundOff,
      net,
      earned,
      applied,
      payable,
      balanceAfter: Number(nextBalanceBigInt),
    };
  }

  if (applied > availableCredit) throw new Error("Credit applied cannot exceed the available balance or invoice amount.");
  return {
    items,
    gross,
    discount,
    lineNet,
    tradeDiscount1,
    tradeDiscount2,
    subTotal: adjusted.subTotalMinor,
    roundOff,
    net,
    earned,
    applied,
    payable,
    balanceAfter: sumMinorAmounts([availableCredit - applied, earned]),
  };
}

export function purchaseTotals(
  draft: PurchaseDraft,
  availableCredits: Record<string, number>,
  previousCredits?: Record<string, PreviousCreditContext>,
) {
  const suppliers = draft.suppliers.map(group => {
    try {
      return { supplierId: group.supplier.id, ...supplierPurchaseTotals(group, availableCredits[group.supplier.id], previousCredits?.[group.supplier.id]) };
    } catch (error) {
      throw new Error(`${group.supplier.name}: ${error instanceof Error ? error.message : "Invalid purchase totals."}`);
    }
  });
  return {
    suppliers,
    gross: sumMinorAmounts(suppliers.map(group => group.gross)),
    discount: sumMinorAmounts(suppliers.map(group => group.discount)),
    lineNet: sumMinorAmounts(suppliers.map(group => group.lineNet)),
    tradeDiscount1: sumMinorAmounts(suppliers.map(group => group.tradeDiscount1)),
    tradeDiscount2: sumMinorAmounts(suppliers.map(group => group.tradeDiscount2)),
    subTotal: sumMinorAmounts(suppliers.map(group => group.subTotal)),
    roundOff: sumSignedMinorAmounts(suppliers.map(group => group.roundOff)),
    net: sumMinorAmounts(suppliers.map(group => group.net)),
    earned: sumMinorAmounts(suppliers.map(group => group.earned)),
    applied: sumMinorAmounts(suppliers.map(group => group.applied)),
    payable: sumMinorAmounts(suppliers.map(group => group.payable)),
    balanceAfter: sumMinorAmounts(suppliers.map(group => group.balanceAfter)),
  };
}
