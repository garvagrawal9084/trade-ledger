import { invalidInput, ApiError } from "./api-error.ts";
import { computeOutstandingMinor, isValidBusinessDate } from "./payment-validation.ts";
import { sumMinorAmounts, sumSignedMinorAmounts } from "./purchase-calculation.ts";

export type DailyPurchaseRecord = {
  id: string;
  currency: string;
  status: string;
  grossTotalMinor: number | null;
  damageTotalMinor: number | null;
  discountTotalMinor: number | null;
  tradeDiscount1TotalMinor?: number | null;
  tradeDiscount2TotalMinor?: number | null;
  roundOffTotalMinor?: number | null;
  netTotalMinor: number | null;
  creditEarnedMinor: number;
  creditAppliedMinor: number;
  payableMinor: number | null;
  paidMinor: number;
};

export type DailyPaymentRecord = {
  currency: string;
  status: string;
  amountMinor: number;
};

export type DailyDriverSaleLineRecord = {
  unit?: string | null;
  piecesPerCrate?: number | null;
  dispatchedQuantity: string;
  returnedQuantity?: string | null;
  damagedQuantity?: string | null;
  soldQuantity?: string | null;
};

export type DailyDriverSaleRecord = {
  driverId: string;
  driverName: string;
  currency: string;
  status: string;
  grossTotalMinor: number | null;
  returnTotalMinor: number | null;
  damageReturnTotalMinor?: number | null;
  netSalesTotalMinor: number | null;
  items: DailyDriverSaleLineRecord[];
  createdAt?: string;
};

export type UnitQuantityTotal = {
  unit: string;
  dispatched: string;
  returned: string;
  damaged: string;
  sold: string;
};

export type PendingUnitQuantityTotal = {
  unit: string;
  dispatched: string;
};

export type DriverDaySummary = {
  driverId: string;
  driverName: string;
  finalizedCount: number;
  pendingCount: number;
  finalizedGrossTotalMinor: number;
  finalizedReturnTotalMinor: number;
  finalizedDamageReturnTotalMinor: number;
  finalizedNetSalesTotalMinor: number;
  pendingDispatchTotalMinor: number;
};

export type DailyReport = {
  businessDate: string;
  currency: string;
  purchases: {
    invoiceCount: number;
    draftCount: number;
    cancelledCount: number;
    grossTotalMinor: number;
    discountTotalMinor: number;
    tradeDiscountTotalMinor: number;
    roundOffTotalMinor: number;
    damageDeductionTotalMinor: number;
    netTotalMinor: number;
    damageCreditEarnedMinor: number;
    priorCreditAppliedMinor: number;
    payableTotalMinor: number;
    paidAgainstDateMinor: number;
    outstandingAgainstDateMinor: number;
  };
  payments: {
    receiptCount: number;
    cancelledCount: number;
    totalPaidMinor: number;
  };
  sales: {
    finalizedCount: number;
    pendingCount: number;
    cancelledCount: number;
    finalizedGrossTotalMinor: number;
    finalizedReturnTotalMinor: number;
    finalizedDamageReturnTotalMinor: number;
    finalizedNetSalesTotalMinor: number;
    pendingDispatchTotalMinor: number;
    finalizedQuantitiesByUnit: UnitQuantityTotal[];
    pendingQuantitiesByUnit: PendingUnitQuantityTotal[];
  };
  drivers: DriverDaySummary[];
  salesMinusPurchasesMinor: number;
};

type DecimalParts = { coefficient: bigint; exponent: number };

function parseDecimal(value: string): DecimalParts {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value.trim());
  if (!match) throw new Error(`Invalid decimal quantity: ${value}`);
  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0) - fraction.length;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 6176) {
    throw new Error("Quantity precision is outside the supported range.");
  }
  return { coefficient: BigInt(match[1] + fraction), exponent };
}

function formatDecimal(coefficient: bigint, exponent: number): string {
  if (coefficient === 0n) return "0";
  let digits = coefficient.toString();
  let exp = exponent;
  while (exp < 0 && digits.endsWith("0")) {
    digits = digits.slice(0, -1);
    exp += 1;
  }
  if (exp >= 0) return digits + "0".repeat(exp);
  const decimalPlaces = -exp;
  if (digits.length <= decimalPlaces) {
    return `0.${"0".repeat(decimalPlaces - digits.length)}${digits}`;
  }
  const split = digits.length - decimalPlaces;
  return `${digits.slice(0, split)}.${digits.slice(split)}`;
}

export function addDecimalQuantities(left: string, right: string): string {
  const a = parseDecimal(left);
  const b = parseDecimal(right);
  const exponent = Math.min(a.exponent, b.exponent);
  const leftInt = a.coefficient * 10n ** BigInt(a.exponent - exponent);
  const rightInt = b.coefficient * 10n ** BigInt(b.exponent - exponent);
  return formatDecimal(leftInt + rightInt, exponent);
}

function normalizeUnit(unit?: string | null) {
  const trimmed = unit?.trim().toLowerCase();
  return trimmed || "unspecified";
}

function ensureInr(currency: string) {
  if (currency !== "INR") {
    throw new ApiError(409, "CONFLICT", `Mixed currency records (${currency}) cannot be combined into a single INR summary.`);
  }
}

export function currentIndiaBusinessDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find(part => part.type === "year")?.value;
  const month = parts.find(part => part.type === "month")?.value;
  const day = parts.find(part => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function parseDailyReportQuery(query: unknown): { businessDate: string } {
  if (!query || typeof query !== "object" || Array.isArray(query)) {
    throw invalidInput("Query parameters must be an object.");
  }
  const input = query as Record<string, unknown>;
  if (Object.keys(input).some(key => key !== "businessDate")) {
    throw invalidInput("Only businessDate is allowed as a query parameter.");
  }
  if (input.businessDate === undefined) {
    return { businessDate: currentIndiaBusinessDate() };
  }
  if (!isValidBusinessDate(input.businessDate)) {
    throw invalidInput("Enter a valid business date (YYYY-MM-DD).");
  }
  return { businessDate: input.businessDate };
}

function signedMinorDiff(salesMinor: number, purchasesMinor: number) {
  const diff = BigInt(salesMinor) - BigInt(purchasesMinor);
  if (diff < BigInt(Number.MIN_SAFE_INTEGER) || diff > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Comparison exceeds the supported monetary range.");
  }
  return Number(diff);
}

export function buildDailyReport(params: {
  businessDate: string;
  purchases: readonly DailyPurchaseRecord[];
  payments: readonly DailyPaymentRecord[];
  driverSales: readonly DailyDriverSaleRecord[];
}): DailyReport {
  const { businessDate, purchases, payments, driverSales } = params;

  let draftCount = 0;
  let cancelledPurchaseCount = 0;
  const finalizedPurchases: DailyPurchaseRecord[] = [];
  for (const purchase of purchases) {
    if (purchase.status === "draft") {
      draftCount += 1;
    } else if (purchase.status === "cancelled") {
      cancelledPurchaseCount += 1;
    } else if (purchase.status === "finalized") {
      ensureInr(purchase.currency);
      finalizedPurchases.push(purchase);
    }
  }

  const grossTotalMinor = sumMinorAmounts(finalizedPurchases.map(p => p.grossTotalMinor ?? 0));
  const discountTotalMinor = sumMinorAmounts(finalizedPurchases.map(p => p.discountTotalMinor ?? 0));
  const tradeDiscountTotalMinor = sumMinorAmounts(
    finalizedPurchases.map(p => sumMinorAmounts([p.tradeDiscount1TotalMinor ?? 0, p.tradeDiscount2TotalMinor ?? 0])),
  );
  const roundOffTotalMinor = sumSignedMinorAmounts(finalizedPurchases.map(p => p.roundOffTotalMinor ?? 0));
  const damageDeductionTotalMinor = sumMinorAmounts(finalizedPurchases.map(p => p.damageTotalMinor ?? 0));
  const netTotalMinor = sumMinorAmounts(finalizedPurchases.map(p => p.netTotalMinor ?? 0));
  const damageCreditEarnedMinor = sumMinorAmounts(finalizedPurchases.map(p => p.creditEarnedMinor));
  const priorCreditAppliedMinor = sumMinorAmounts(finalizedPurchases.map(p => p.creditAppliedMinor));
  const payableTotalMinor = sumMinorAmounts(finalizedPurchases.map(p => p.payableMinor ?? p.netTotalMinor ?? 0));
  const paidAgainstDateMinor = sumMinorAmounts(finalizedPurchases.map(p => p.paidMinor));
  const outstandingAgainstDateMinor = sumMinorAmounts(
    finalizedPurchases.map(p => computeOutstandingMinor(p.payableMinor ?? p.netTotalMinor ?? 0, p.paidMinor)),
  );

  let receiptCount = 0;
  let cancelledPaymentCount = 0;
  const recordedPayments: number[] = [];
  for (const payment of payments) {
    if (payment.status === "cancelled") {
      cancelledPaymentCount += 1;
    } else if (payment.status === "recorded") {
      ensureInr(payment.currency);
      receiptCount += 1;
      recordedPayments.push(payment.amountMinor);
    }
  }
  const totalPaidMinor = sumMinorAmounts(recordedPayments);

  let finalizedCount = 0;
  let pendingCount = 0;
  let cancelledSaleCount = 0;
  const finalizedGross: number[] = [];
  const finalizedReturns: number[] = [];
  const finalizedDamageReturns: number[] = [];
  const finalizedNet: number[] = [];
  const pendingGross: number[] = [];

  const finalizedUnits = new Map<string, UnitQuantityTotal>();
  const pendingUnits = new Map<string, PendingUnitQuantityTotal>();
  const driverMap = new Map<
    string,
    {
      driverId: string;
      driverName: string;
      latestCreatedAt: string;
      finalizedCount: number;
      pendingCount: number;
      finalizedGross: number[];
      finalizedReturns: number[];
      finalizedDamageReturns: number[];
      finalizedNet: number[];
      pendingGross: number[];
    }
  >();

  for (const sale of driverSales) {
    if (sale.status === "cancelled") {
      cancelledSaleCount += 1;
      continue;
    }
    if (sale.status !== "finalized" && sale.status !== "dispatched") {
      continue;
    }
    ensureInr(sale.currency);

    const createdAt = sale.createdAt ?? "";
    let driver = driverMap.get(sale.driverId);
    if (!driver) {
      driver = {
        driverId: sale.driverId,
        driverName: sale.driverName,
        latestCreatedAt: createdAt,
        finalizedCount: 0,
        pendingCount: 0,
        finalizedGross: [],
        finalizedReturns: [],
        finalizedDamageReturns: [],
        finalizedNet: [],
        pendingGross: [],
      };
      driverMap.set(sale.driverId, driver);
    } else if (createdAt >= driver.latestCreatedAt) {
      driver.driverName = sale.driverName;
      driver.latestCreatedAt = createdAt;
    }

    if (sale.status === "finalized") {
      finalizedCount += 1;
      const gross = sale.grossTotalMinor ?? 0;
      const ret = sale.returnTotalMinor ?? 0;
      const dmg = sale.damageReturnTotalMinor ?? 0;
      const net = sale.netSalesTotalMinor ?? 0;
      finalizedGross.push(gross);
      finalizedReturns.push(ret);
      finalizedDamageReturns.push(dmg);
      finalizedNet.push(net);
      driver.finalizedCount += 1;
      driver.finalizedGross.push(gross);
      driver.finalizedReturns.push(ret);
      driver.finalizedDamageReturns.push(dmg);
      driver.finalizedNet.push(net);

      for (const item of sale.items) {
        const unit = item.piecesPerCrate ? "piece" : normalizeUnit(item.unit);
        const existing = finalizedUnits.get(unit) ?? { unit, dispatched: "0", returned: "0", damaged: "0", sold: "0" };
        finalizedUnits.set(unit, {
          unit,
          dispatched: addDecimalQuantities(existing.dispatched, item.dispatchedQuantity),
          returned: addDecimalQuantities(existing.returned, item.returnedQuantity ?? "0"),
          damaged: addDecimalQuantities(existing.damaged, item.damagedQuantity ?? "0"),
          sold: addDecimalQuantities(existing.sold, item.soldQuantity ?? "0"),
        });
      }
    } else {
      pendingCount += 1;
      const gross = sale.grossTotalMinor ?? 0;
      pendingGross.push(gross);
      driver.pendingCount += 1;
      driver.pendingGross.push(gross);

      for (const item of sale.items) {
        const unit = item.piecesPerCrate ? "piece" : normalizeUnit(item.unit);
        const existing = pendingUnits.get(unit) ?? { unit, dispatched: "0" };
        pendingUnits.set(unit, {
          unit,
          dispatched: addDecimalQuantities(existing.dispatched, item.dispatchedQuantity),
        });
      }
    }
  }

  const finalizedGrossTotalMinor = sumMinorAmounts(finalizedGross);
  const finalizedReturnTotalMinor = sumMinorAmounts(finalizedReturns);
  const finalizedDamageReturnTotalMinor = sumMinorAmounts(finalizedDamageReturns);
  const finalizedNetSalesTotalMinor = sumMinorAmounts(finalizedNet);
  const pendingDispatchTotalMinor = sumMinorAmounts(pendingGross);

  const drivers: DriverDaySummary[] = [...driverMap.values()]
    .map(entry => ({
      driverId: entry.driverId,
      driverName: entry.driverName,
      finalizedCount: entry.finalizedCount,
      pendingCount: entry.pendingCount,
      finalizedGrossTotalMinor: sumMinorAmounts(entry.finalizedGross),
      finalizedReturnTotalMinor: sumMinorAmounts(entry.finalizedReturns),
      finalizedDamageReturnTotalMinor: sumMinorAmounts(entry.finalizedDamageReturns),
      finalizedNetSalesTotalMinor: sumMinorAmounts(entry.finalizedNet),
      pendingDispatchTotalMinor: sumMinorAmounts(entry.pendingGross),
    }))
    .sort((left, right) => {
      if (right.finalizedNetSalesTotalMinor !== left.finalizedNetSalesTotalMinor) {
        return right.finalizedNetSalesTotalMinor - left.finalizedNetSalesTotalMinor;
      }
      if (right.pendingDispatchTotalMinor !== left.pendingDispatchTotalMinor) {
        return right.pendingDispatchTotalMinor - left.pendingDispatchTotalMinor;
      }
      return left.driverName.localeCompare(right.driverName);
    });

  return {
    businessDate,
    currency: "INR",
    purchases: {
      invoiceCount: finalizedPurchases.length,
      draftCount,
      cancelledCount: cancelledPurchaseCount,
      grossTotalMinor,
      discountTotalMinor,
      tradeDiscountTotalMinor,
      roundOffTotalMinor,
      damageDeductionTotalMinor,
      netTotalMinor,
      damageCreditEarnedMinor,
      priorCreditAppliedMinor,
      payableTotalMinor,
      paidAgainstDateMinor,
      outstandingAgainstDateMinor,
    },
    payments: {
      receiptCount,
      cancelledCount: cancelledPaymentCount,
      totalPaidMinor,
    },
    sales: {
      finalizedCount,
      pendingCount,
      cancelledCount: cancelledSaleCount,
      finalizedGrossTotalMinor,
      finalizedReturnTotalMinor,
      finalizedDamageReturnTotalMinor,
      finalizedNetSalesTotalMinor,
      pendingDispatchTotalMinor,
      finalizedQuantitiesByUnit: [...finalizedUnits.values()].sort((a, b) => a.unit.localeCompare(b.unit)),
      pendingQuantitiesByUnit: [...pendingUnits.values()].sort((a, b) => a.unit.localeCompare(b.unit)),
    },
    drivers,
    salesMinusPurchasesMinor: signedMinorDiff(finalizedNetSalesTotalMinor, netTotalMinor),
  };
}

/** Percentage rounded to two decimal places, using like-unit quantities. */
export function returnRatePercent(returned: string, dispatched: string): number | null {
  const a = parseDecimal(returned);
  const b = parseDecimal(dispatched);
  if (b.coefficient === 0n) return null;
  const exponent = Math.min(a.exponent, b.exponent);
  const numerator = a.coefficient * 10n ** BigInt(a.exponent - exponent) * 10000n;
  const denominator = b.coefficient * 10n ** BigInt(b.exponent - exponent);
  return Number((numerator + denominator / 2n) / denominator) / 100;
}
