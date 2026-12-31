import type { MasterRecord } from "@/features/master-data/api";
import type { Product } from "@/features/products/api";
import { isBusinessDate } from "@/features/purchases/business-date";
import { moneyInput, parseMoneyMinor } from "@/utils/money";
import { parseQuantity, quantityAtMost } from "@/utils/quantity";
import {
  calculateDispatchLineAmounts,
  calculateSettledLineAmounts,
  subtractQuantity,
  sumMinorAmounts,
} from "./calculations";

export {
  calculateDispatchLineAmounts,
  calculateSettledLineAmounts,
  subtractQuantity,
  sumMinorAmounts,
};

export type DriverSaleStatus = "dispatched" | "finalized" | "cancelled";

export type DriverSaleLinePriceSource = "area" | "default" | "manual" | "saved";

export type DriverSaleLineInput = {
  productId: string;
  productName: string;
  unit: string | null;
  dispatchedQuantity: string;
  returnedQuantity: string;
  saleUnitPrice: string;
  defaultSalePriceMinor?: number;
  priceSource?: DriverSaleLinePriceSource;
  /** True when the line came from an existing invoice (keeps historical snapshot even if deactivated). */
  existing?: boolean;
};

export type DriverDispatchDraft = {
  businessDate: string;
  driver: Pick<MasterRecord, "id" | "name"> | null;
  area: Pick<MasterRecord, "id" | "name"> | null;
  reason: string;
  lines: DriverSaleLineInput[];
};

export type DriverLineErrors = Partial<Record<"dispatchedQuantity" | "returnedQuantity" | "saleUnitPrice", string>>;

export function emptyDispatchDraft(businessDate: string): DriverDispatchDraft {
  return { businessDate, driver: null, area: null, reason: "", lines: [] };
}

export function createDispatchLine(product: Product, areaPriceMinor?: number): DriverSaleLineInput {
  const hasAreaPrice = areaPriceMinor !== undefined;
  return {
    productId: product.id,
    productName: product.name,
    unit: product.unit,
    dispatchedQuantity: "",
    returnedQuantity: "",
    saleUnitPrice: moneyInput(hasAreaPrice ? areaPriceMinor : product.defaultSalePriceMinor),
    defaultSalePriceMinor: product.defaultSalePriceMinor,
    priceSource: hasAreaPrice ? "area" : "default",
    existing: false,
  };
}

export function newDispatchIdempotencyKey() {
  return `dispatch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function validateDispatchLine(
  line: DriverSaleLineInput,
  { requireReturned }: { requireReturned: boolean },
): DriverLineErrors {
  const errors: DriverLineErrors = {};
  const dispatched = parseQuantity(line.dispatchedQuantity);
  if (dispatched === null || dispatched === "0") {
    errors.dispatchedQuantity = "Enter a quantity greater than zero.";
  }

  if (parseMoneyMinor(line.saleUnitPrice) === null) {
    errors.saleUnitPrice = "Enter an amount with up to two decimal places.";
  }

  if (requireReturned) {
    const returned = parseQuantity(line.returnedQuantity);
    if (returned === null) {
      errors.returnedQuantity = "Enter returned quantity (0 if all sold).";
    } else if (dispatched !== null && !quantityAtMost(returned, dispatched)) {
      errors.returnedQuantity = "Returns cannot exceed the dispatched quantity.";
    }
  }
  return errors;
}

export function validateDispatchDraft(
  draft: DriverDispatchDraft,
  {
    requireArea = true,
    requireReturned,
    requireReason,
  }: { requireArea?: boolean; requireReturned: boolean; requireReason: boolean },
) {
  const businessDate = isBusinessDate(draft.businessDate) ? undefined : "Enter a valid dispatch date.";
  const driver = draft.driver ? undefined : "Select a delivery driver.";
  const area = requireArea && !draft.area ? "Select a selling area." : undefined;
  const products = draft.lines.length ? undefined : "Add at least one product.";
  const reason = requireReason && !draft.reason.trim()
    ? "Enter a reason for editing this finalized invoice."
    : undefined;
  const lines = Object.fromEntries(
    draft.lines.map(line => [line.productId, validateDispatchLine(line, { requireReturned })]),
  );
  const validLines = Object.values(lines).every(errors => Object.keys(errors).length === 0);
  const valid = !businessDate && !driver && !area && !products && !reason && validLines;
  return { valid, businessDate, driver, area, products, reason, lines };
}

export function previewDispatchLine(line: DriverSaleLineInput) {
  const dispatched = parseQuantity(line.dispatchedQuantity);
  const priceMinor = parseMoneyMinor(line.saleUnitPrice);
  if (dispatched === null || dispatched === "0" || priceMinor === null) return null;
  try {
    return calculateDispatchLineAmounts(dispatched, priceMinor);
  } catch {
    return null;
  }
}

export function previewSettledLine(line: DriverSaleLineInput) {
  const dispatched = parseQuantity(line.dispatchedQuantity);
  const returned = parseQuantity(line.returnedQuantity);
  const priceMinor = parseMoneyMinor(line.saleUnitPrice);
  if (dispatched === null || dispatched === "0" || returned === null || priceMinor === null) return null;
  if (!quantityAtMost(returned, dispatched)) return null;
  try {
    return calculateSettledLineAmounts(dispatched, returned, priceMinor);
  } catch {
    return null;
  }
}

export function computeDispatchTotals(draft: DriverDispatchDraft) {
  const items = draft.lines.map(line => {
    const dispatched = parseQuantity(line.dispatchedQuantity);
    const priceMinor = parseMoneyMinor(line.saleUnitPrice);
    if (dispatched === null || dispatched === "0" || priceMinor === null) {
      throw new Error("Complete all product quantities and sale prices.");
    }
    return {
      productId: line.productId,
      saleUnitPriceMinor: priceMinor,
      ...calculateDispatchLineAmounts(dispatched, priceMinor),
    };
  });
  return {
    items,
    grossTotalMinor: sumMinorAmounts(items.map(item => item.grossAmountMinor)),
  };
}

export function computeSettledTotals(draft: DriverDispatchDraft) {
  const items = draft.lines.map(line => {
    const dispatched = parseQuantity(line.dispatchedQuantity);
    const returned = parseQuantity(line.returnedQuantity);
    const priceMinor = parseMoneyMinor(line.saleUnitPrice);
    if (dispatched === null || dispatched === "0" || returned === null || priceMinor === null) {
      throw new Error("Complete all quantities and sale prices.");
    }
    return {
      productId: line.productId,
      saleUnitPriceMinor: priceMinor,
      ...calculateSettledLineAmounts(dispatched, returned, priceMinor),
    };
  });
  return {
    items,
    grossTotalMinor: sumMinorAmounts(items.map(item => item.grossAmountMinor)),
    returnTotalMinor: sumMinorAmounts(items.map(item => item.returnAmountMinor)),
    netSalesTotalMinor: sumMinorAmounts(items.map(item => item.netSalesAmountMinor)),
  };
}
