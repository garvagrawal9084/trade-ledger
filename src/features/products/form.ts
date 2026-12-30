import type { Discount, Product, ProductInput } from "./api";
import { moneyInput, parseMoneyMinor, parsePercentage } from "@/utils/money";

export type DiscountMode = "unset" | Discount["type"];

export type ProductDraft = {
  name: string;
  unit: string;
  purchasePrice: string;
  salePrice: string;
  discountMode: DiscountMode;
  discountValue: string;
  active: boolean;
};

export const initialProductDraft: ProductDraft = {
  name: "", unit: "", purchasePrice: "", salePrice: "", discountMode: "unset", discountValue: "", active: true,
};

export function toProductDraft(product: Product): ProductDraft {
  const discount = product.defaultLess;
  return {
    name: product.name,
    unit: product.unit ?? "",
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
      unit: draft.unit.trim() || null,
      defaultPurchasePriceMinor,
      defaultSalePriceMinor,
      defaultLess,
      active: draft.active,
    },
  };
}
