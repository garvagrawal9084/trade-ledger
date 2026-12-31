import type { MasterRecord } from "@/features/master-data/api";
import type { Discount } from "@/features/products/api";
import type { DiscountMode } from "@/features/products/form";
import type { SupplierPrice } from "./supplier-pricing-api";
import { moneyInput, parseMoneyMinor, parsePercentage } from "@/utils/money";
import { parseQuantity, quantityAtMost } from "@/utils/quantity";
import { isBusinessDate } from "./business-date";
import { calculatePurchaseLine, sumMinorAmounts } from "../../../backend/src/utils/purchase-calculation";

export type PurchaseLineDraft = {
  supplierPriceId: string;
  productId: string;
  productName: string;
  unit: string | null;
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
  lines: PurchaseLineDraft[];
};

export type PurchaseDraft = {
  businessDate: string;
  invoiceNumber: string;
  suppliers: SupplierPurchaseDraft[];
};

export type PurchaseLineErrors = Partial<Record<"quantity" | "damagedQuantity" | "unitPrice" | "discountValue" | "discountMode" | "damageCredit", string>>;

export function emptyPurchaseDraft(businessDate: string): PurchaseDraft {
  return { businessDate, invoiceNumber: "", suppliers: [] };
}

export function createSupplierDraft(supplier: SupplierPurchaseDraft["supplier"]): SupplierPurchaseDraft {
  return { supplier: { id: supplier.id, name: supplier.name }, creditApplied: "0", lines: [] };
}

export function createPurchaseLine(product: SupplierPrice): PurchaseLineDraft {
  const discount = product.less;
  return {
    supplierPriceId: product.id,
    productId: product.productId,
    productName: product.productName,
    unit: product.unit,
    unitPrice: moneyInput(product.purchasePriceMinor),
    quantity: "",
    damagedQuantity: "0",
    discountMode: discount?.type ?? "unset",
    discountValue: discount?.type === "percentage" ? discount.percentage
      : discount?.type === "perUnit" || discount?.type === "fixedLine" ? moneyInput(discount.amountMinor) : "",
    damageCredit: "0",
  };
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
  const quantity = parseQuantity(line.quantity);
  const damage = parseQuantity(line.damagedQuantity);

  if (quantity === null || quantity === "0") errors.quantity = "Enter a quantity greater than zero.";
  if (damage === null) errors.damagedQuantity = "Enter a nonnegative damaged quantity.";
  else if (quantity !== null && !quantityAtMost(damage, quantity)) errors.damagedQuantity = "Damage cannot exceed the purchase quantity.";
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

export function validatePurchaseDraft(draft: PurchaseDraft) {
  const businessDate = isBusinessDate(draft.businessDate) ? undefined : "Enter a valid purchase date.";
  const supplier = draft.suppliers.length ? undefined : "Add at least one supplier.";
  const suppliers = Object.fromEntries(draft.suppliers.map(group => {
    const products = group.lines.length ? undefined : "Add at least one product for this supplier.";
    const lines = Object.fromEntries(group.lines.map(line => [line.productId, validatePurchaseLine(line)]));
    return [group.supplier.id, { products, lines, valid: !products && Object.values(lines).every(errors => !Object.keys(errors).length) }];
  }));
  const valid = !businessDate && !supplier && Object.values(suppliers).every(group => group.valid);
  return { valid, businessDate, supplier, suppliers };
}

export function previewPurchaseLine(line: PurchaseLineDraft) {
  const quantity = parseQuantity(line.quantity);
  const unitPriceMinor = parseMoneyMinor(line.unitPrice);
  const less = parsePurchaseDiscount(line);
  if (quantity === null || quantity === "0" || unitPriceMinor === null || !less) return null;
  const errors = validatePurchaseLine(line);
  if (errors.quantity || errors.unitPrice || errors.discountMode || errors.discountValue) return null;
  try {
    return calculatePurchaseLine(quantity, unitPriceMinor, less);
  } catch {
    return null;
  }
}

export function supplierPurchaseTotals(draft: SupplierPurchaseDraft, availableCredit: number) {
  const items = draft.lines.map(line => {
    const quantity = parseQuantity(line.quantity);
    const damagedQuantity = parseQuantity(line.damagedQuantity);
    const unitPriceMinor = parseMoneyMinor(line.unitPrice);
    const damageCreditMinor = parseMoneyMinor(line.damageCredit);
    const less = parsePurchaseDiscount(line);
    if (quantity === null || damagedQuantity === null || unitPriceMinor === null || damageCreditMinor === null || !less || Object.keys(validatePurchaseLine(line)).length) throw new Error("Complete all purchase line fields.");
    return { productId: line.productId, quantity, damagedQuantity, unitPriceMinor, damageCreditMinor, less, ...calculatePurchaseLine(quantity, unitPriceMinor, less) };
  });
  const gross = sumMinorAmounts(items.map(item => item.grossAmountMinor));
  const discount = sumMinorAmounts(items.map(item => item.discountAmountMinor));
  const net = sumMinorAmounts(items.map(item => item.totalAmountMinor));
  const earned = sumMinorAmounts(items.map(item => item.damageCreditMinor));
  const applied = parseMoneyMinor(draft.creditApplied);
  if (applied === null || applied > availableCredit || applied > net) throw new Error("Credit applied cannot exceed the available balance or invoice amount.");
  return { items, gross, discount, net, earned, applied, payable: net - applied, balanceAfter: sumMinorAmounts([availableCredit - applied, earned]) };
}

export function purchaseTotals(draft: PurchaseDraft, availableCredits: Record<string, number>) {
  const suppliers = draft.suppliers.map(group => {
    try {
      return { supplierId: group.supplier.id, ...supplierPurchaseTotals(group, availableCredits[group.supplier.id]) };
    } catch (error) {
      throw new Error(`${group.supplier.name}: ${error instanceof Error ? error.message : "Invalid purchase totals."}`);
    }
  });
  return { suppliers, gross: sumMinorAmounts(suppliers.map(group => group.gross)), discount: sumMinorAmounts(suppliers.map(group => group.discount)),
    net: sumMinorAmounts(suppliers.map(group => group.net)), earned: sumMinorAmounts(suppliers.map(group => group.earned)),
    applied: sumMinorAmounts(suppliers.map(group => group.applied)), payable: sumMinorAmounts(suppliers.map(group => group.payable)),
    balanceAfter: sumMinorAmounts(suppliers.map(group => group.balanceAfter)) };
}
