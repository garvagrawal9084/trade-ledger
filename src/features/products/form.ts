import type { Discount, Product, ProductInput } from "./api";
import { moneyInput, parseMoneyMinor, parsePercentage } from "@/utils/money";
import { isCrateUnit, parsePositiveInteger } from "@/utils/quantity";

export type DiscountMode = "unset" | Discount["type"];
export type UnitMode = "piece" | "crate" | "custom";

export type ProductDraft = {
  name: string;
  unitMode: UnitMode;
  unit: string;
  piecesPerCrate: string;
  purchasePrice: string;
  salePrice: string;
  discountMode: DiscountMode;
  discountValue: string;
  active: boolean;
};

export const initialProductDraft: ProductDraft = {
  name: "",
  unitMode: "piece",
  unit: "piece",
  piecesPerCrate: "",
  purchasePrice: "",
  salePrice: "",
  discountMode: "unset",
  discountValue: "",
  active: true,
};

export function toProductDraft(product: Product): ProductDraft {
  const discount = product.defaultLess;
  const trimmedUnit = product.unit?.trim() ?? "";
  let unitMode: UnitMode = "custom";
  let unit = trimmedUnit;
  let piecesPerCrate = "";

  if (isCrateUnit(trimmedUnit) && product.piecesPerCrate != null) {
    unitMode = "crate";
    unit = "crate";
    piecesPerCrate = String(product.piecesPerCrate);
  } else if (trimmedUnit.toLowerCase() === "piece") {
    unitMode = "piece";
    unit = "piece";
  }

  return {
    name: product.name,
    unitMode,
    unit,
    piecesPerCrate,
    purchasePrice: moneyInput(product.defaultPurchasePriceMinor),
    salePrice: moneyInput(product.defaultSalePriceMinor),
    discountMode: discount?.type ?? "unset",
    discountValue: discount?.type === "percentage" ? discount.percentage
      : discount?.type === "perUnit" || discount?.type === "fixedLine" ? moneyInput(discount.amountMinor) : "",
    active: product.active,
  };
}

type Errors = Partial<Record<keyof ProductDraft, string>>;

export function validateProductDraft(draft: ProductDraft): { errors: Errors; input?: ProductInput } {
  const errors: Errors = {};
  const name = draft.name.trim();
  const defaultPurchasePriceMinor = parseMoneyMinor(draft.purchasePrice);
  const defaultSalePriceMinor = parseMoneyMinor(draft.salePrice);
  if (!name) errors.name = "Enter a product name.";
  if (defaultPurchasePriceMinor === null) errors.purchasePrice = "Enter a valid amount with up to two decimal places.";
  if (defaultSalePriceMinor === null) errors.salePrice = "Enter a valid amount with up to two decimal places.";

  let unit: string | null = null;
  let piecesPerCrate: number | null = null;
  if (draft.unitMode === "piece") {
    unit = "piece";
    piecesPerCrate = null;
  } else if (draft.unitMode === "crate") {
    unit = "crate";
    piecesPerCrate = parsePositiveInteger(draft.piecesPerCrate);
    if (piecesPerCrate === null) {
      errors.piecesPerCrate = "Enter a whole number of pieces per crate (1 or more).";
    }
  } else {
    const customUnit = draft.unit.trim();
    if (isCrateUnit(customUnit)) {
      errors.unit = "Select the Crate option above to configure pieces per crate.";
    } else {
      unit = customUnit || null;
      piecesPerCrate = null;
    }
  }

  let defaultLess: Discount | null = null;
  if (draft.discountMode === "none") defaultLess = { type: "none", percentage: null, amountMinor: null };
  else if (draft.discountMode === "percentage") {
    const percentage = parsePercentage(draft.discountValue);
    if (percentage === null) errors.discountValue = "Enter a percentage between 0 and 100.";
    else defaultLess = { type: "percentage", percentage, amountMinor: null };
  } else if (draft.discountMode === "perUnit" || draft.discountMode === "fixedLine") {
    const amountMinor = parseMoneyMinor(draft.discountValue);
    if (amountMinor === null) errors.discountValue = "Enter a valid discount amount.";
    else defaultLess = { type: draft.discountMode, percentage: null, amountMinor };
  }

  if (Object.keys(errors).length || defaultPurchasePriceMinor === null || defaultSalePriceMinor === null) return { errors };
  return {
    errors,
    input: {
      name,
      unit,
      piecesPerCrate,
      defaultPurchasePriceMinor,
      defaultSalePriceMinor,
      defaultLess,
      active: draft.active,
    },
  };
}
