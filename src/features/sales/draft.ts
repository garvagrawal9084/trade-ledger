import type { MasterRecord } from "@/features/master-data/api";
import type { Product } from "@/features/products/api";
import { isBusinessDate } from "@/features/purchases/business-date";
import { moneyInput, parseMoneyMinor } from "@/utils/money";
import {
  computeCrateTotalPieces,
  parseNonnegativeInteger,
  parseQuantity,
  quantityAtMost,
} from "@/utils/quantity";
import {
  addQuantity,
  calculateDispatchLineAmounts,
  calculateSettledLineAmounts,
  subtractQuantity,
  sumMinorAmounts,
} from "./calculations";

export {
  addQuantity,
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
  piecesPerCrate: number | null;
  crateCount: string;
  loosePieces: string;
  dispatchedQuantity: string;
  returnedQuantity: string;
  damagedQuantity: string;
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

export type DriverLineErrors = Partial<
  Record<"dispatchedQuantity" | "crateCount" | "loosePieces" | "returnedQuantity" | "damagedQuantity" | "saleUnitPrice", string>
>;

export function emptyDispatchDraft(businessDate: string): DriverDispatchDraft {
  return { businessDate, driver: null, area: null, reason: "", lines: [] };
}

export function createDispatchLine(product: Product, areaPriceMinor?: number): DriverSaleLineInput {
  const hasAreaPrice = areaPriceMinor !== undefined;
  return {
    productId: product.id,
    productName: product.name,
    unit: product.unit,
    piecesPerCrate: product.piecesPerCrate,
    crateCount: "",
    loosePieces: "0",
    dispatchedQuantity: "",
    returnedQuantity: "",
    damagedQuantity: "0",
    saleUnitPrice: moneyInput(hasAreaPrice ? areaPriceMinor : product.defaultSalePriceMinor),
    defaultSalePriceMinor: product.defaultSalePriceMinor,
    priceSource: hasAreaPrice ? "area" : "default",
    existing: false,
  };
}

export function newDispatchIdempotencyKey() {
  return `dispatch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function resolveDispatchLineQuantity(
  line: Pick<DriverSaleLineInput, "piecesPerCrate" | "crateCount" | "loosePieces" | "dispatchedQuantity">,
): {
  dispatchedQuantity: string | null;
  crateCount: number | null;
  loosePieces: number | null;
  crateError?: string;
  looseError?: string;
  quantityError?: string;
} {
  if (line.piecesPerCrate === null) {
    const qty = parseQuantity(line.dispatchedQuantity);
    return {
      dispatchedQuantity: qty === null || qty === "0" ? null : qty,
      crateCount: null,
      loosePieces: null,
      ...(qty === null || qty === "0" ? { quantityError: "Enter a quantity greater than zero." } : {}),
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
    return { dispatchedQuantity: null, crateCount, loosePieces, crateError, looseError };
  }
  if (crateCount === 0 && loosePieces === 0) {
    return {
      dispatchedQuantity: null,
      crateCount,
      loosePieces,
      crateError: "Enter at least 1 crate or loose piece.",
    };
  }
  try {
    return {
      dispatchedQuantity: computeCrateTotalPieces(crateCount, line.piecesPerCrate, loosePieces),
      crateCount,
      loosePieces,
    };
  } catch (error) {
    return {
      dispatchedQuantity: null,
      crateCount,
      loosePieces,
      crateError: error instanceof Error ? error.message : "Invalid crate quantity.",
    };
  }
}

export function validateDispatchLine(
  line: DriverSaleLineInput,
  { requireReturned }: { requireReturned: boolean },
): DriverLineErrors {
  const errors: DriverLineErrors = {};
  const resolved = resolveDispatchLineQuantity(line);
  if (resolved.crateError) errors.crateCount = resolved.crateError;
  if (resolved.looseError) errors.loosePieces = resolved.looseError;
  if (resolved.quantityError) errors.dispatchedQuantity = resolved.quantityError;

  if (parseMoneyMinor(line.saleUnitPrice) === null) {
    errors.saleUnitPrice = "Enter an amount with up to two decimal places.";
  }

  if (requireReturned) {
    const returned = parseQuantity(line.returnedQuantity);
    const damaged = parseQuantity(line.damagedQuantity);
    if (returned === null) {
      errors.returnedQuantity = "Enter good returned qty (0 if none).";
    }
    if (damaged === null) {
      errors.damagedQuantity = "Enter damaged returned qty (0 if none).";
    }
    if (resolved.dispatchedQuantity !== null && returned !== null && damaged !== null) {
      if (!quantityAtMost(addQuantity(returned, damaged), resolved.dispatchedQuantity)) {
        errors.damagedQuantity = line.piecesPerCrate !== null
          ? `Good + damaged cannot exceed total pieces (${resolved.dispatchedQuantity} pcs).`
          : "Good + damaged returns cannot exceed the dispatched quantity.";
      }
    } else if (resolved.dispatchedQuantity !== null && returned !== null && !quantityAtMost(returned, resolved.dispatchedQuantity)) {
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
  const resolved = resolveDispatchLineQuantity(line);
  const priceMinor = parseMoneyMinor(line.saleUnitPrice);
  if (resolved.dispatchedQuantity === null || priceMinor === null) return null;
  try {
    return {
      ...calculateDispatchLineAmounts(resolved.dispatchedQuantity, priceMinor),
      crateCount: resolved.crateCount,
      loosePieces: resolved.loosePieces,
    };
  } catch {
    return null;
  }
}

export function previewSettledLine(line: DriverSaleLineInput) {
  const resolved = resolveDispatchLineQuantity(line);
  const returned = parseQuantity(line.returnedQuantity);
  const damaged = parseQuantity(line.damagedQuantity);
  const priceMinor = parseMoneyMinor(line.saleUnitPrice);
  if (resolved.dispatchedQuantity === null || returned === null || damaged === null || priceMinor === null) return null;
  if (!quantityAtMost(addQuantity(returned, damaged), resolved.dispatchedQuantity)) return null;
  try {
    return {
      ...calculateSettledLineAmounts(resolved.dispatchedQuantity, returned, priceMinor, damaged),
      crateCount: resolved.crateCount,
      loosePieces: resolved.loosePieces,
    };
  } catch {
    return null;
  }
}

export function computeDispatchTotals(draft: DriverDispatchDraft) {
  const items = draft.lines.map(line => {
    const resolved = resolveDispatchLineQuantity(line);
    const priceMinor = parseMoneyMinor(line.saleUnitPrice);
    if (resolved.dispatchedQuantity === null || priceMinor === null) {
      throw new Error("Complete all product quantities and sale prices.");
    }
    return {
      productId: line.productId,
      saleUnitPriceMinor: priceMinor,
      crateCount: resolved.crateCount,
      loosePieces: resolved.loosePieces,
      ...calculateDispatchLineAmounts(resolved.dispatchedQuantity, priceMinor),
    };
  });
  return {
    items,
    grossTotalMinor: sumMinorAmounts(items.map(item => item.grossAmountMinor)),
  };
}

export function computeSettledTotals(draft: DriverDispatchDraft) {
  const items = draft.lines.map(line => {
    const resolved = resolveDispatchLineQuantity(line);
    const returned = parseQuantity(line.returnedQuantity);
    const damaged = parseQuantity(line.damagedQuantity);
    const priceMinor = parseMoneyMinor(line.saleUnitPrice);
    if (resolved.dispatchedQuantity === null || returned === null || damaged === null || priceMinor === null) {
      throw new Error("Complete all quantities and sale prices.");
    }
    return {
      productId: line.productId,
      saleUnitPriceMinor: priceMinor,
      crateCount: resolved.crateCount,
      loosePieces: resolved.loosePieces,
      ...calculateSettledLineAmounts(resolved.dispatchedQuantity, returned, priceMinor, damaged),
    };
  });
  return {
    items,
    grossTotalMinor: sumMinorAmounts(items.map(item => item.grossAmountMinor)),
    returnTotalMinor: sumMinorAmounts(items.map(item => item.returnAmountMinor)),
    damageReturnTotalMinor: sumMinorAmounts(items.map(item => item.damageReturnAmountMinor)),
    netSalesTotalMinor: sumMinorAmounts(items.map(item => item.netSalesAmountMinor)),
  };
}
