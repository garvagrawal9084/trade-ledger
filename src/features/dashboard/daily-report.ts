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

export type DailyReportResult = {
  report: DailyReport;
  source: "server" | "client-fallback";
  truncated: boolean;
  missingPurchaseBreakdown: boolean;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readObject(value: unknown, label: string): Record<string, unknown> {
  if (!isObject(value)) throw new Error(`Invalid ${label} in daily report.`);
  return value;
}

function readNonnegativeMinor(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid ${label} in daily report.`);
  }
  return value;
}

function readSignedMinor(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new Error(`Invalid ${label} in daily report.`);
  }
  return value;
}

function readCount(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid ${label} in daily report.`);
  }
  return value;
}

function readString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Invalid ${label} in daily report.`);
  }
  return value;
}

export function decodeDailyReport(payload: unknown): DailyReport {
  const root = readObject(payload, "response");
  const data = readObject(root.data, "data");
  const purchases = readObject(data.purchases, "purchases");
  const payments = readObject(data.payments, "payments");
  const sales = readObject(data.sales, "sales");

  if (!Array.isArray(sales.finalizedQuantitiesByUnit) || !Array.isArray(sales.pendingQuantitiesByUnit)) {
    throw new Error("Invalid unit quantities in daily report.");
  }
  if (!Array.isArray(data.drivers)) {
    throw new Error("Invalid driver summary in daily report.");
  }

  return {
    businessDate: readString(data.businessDate, "businessDate"),
    currency: readString(data.currency, "currency"),
    purchases: {
      invoiceCount: readCount(purchases.invoiceCount, "purchases.invoiceCount"),
      draftCount: readCount(purchases.draftCount, "purchases.draftCount"),
      cancelledCount: readCount(purchases.cancelledCount, "purchases.cancelledCount"),
      grossTotalMinor: readNonnegativeMinor(purchases.grossTotalMinor, "purchases.grossTotalMinor"),
      discountTotalMinor: readNonnegativeMinor(purchases.discountTotalMinor, "purchases.discountTotalMinor"),
      tradeDiscountTotalMinor: readNonnegativeMinor(purchases.tradeDiscountTotalMinor ?? 0, "purchases.tradeDiscountTotalMinor"),
      roundOffTotalMinor: readSignedMinor(purchases.roundOffTotalMinor ?? 0, "purchases.roundOffTotalMinor"),
      damageDeductionTotalMinor: readNonnegativeMinor(purchases.damageDeductionTotalMinor, "purchases.damageDeductionTotalMinor"),
      netTotalMinor: readNonnegativeMinor(purchases.netTotalMinor, "purchases.netTotalMinor"),
      damageCreditEarnedMinor: readNonnegativeMinor(purchases.damageCreditEarnedMinor, "purchases.damageCreditEarnedMinor"),
      priorCreditAppliedMinor: readNonnegativeMinor(purchases.priorCreditAppliedMinor, "purchases.priorCreditAppliedMinor"),
      payableTotalMinor: readNonnegativeMinor(purchases.payableTotalMinor, "purchases.payableTotalMinor"),
      paidAgainstDateMinor: readNonnegativeMinor(purchases.paidAgainstDateMinor, "purchases.paidAgainstDateMinor"),
      outstandingAgainstDateMinor: readNonnegativeMinor(purchases.outstandingAgainstDateMinor, "purchases.outstandingAgainstDateMinor"),
    },
    payments: {
      receiptCount: readCount(payments.receiptCount, "payments.receiptCount"),
      cancelledCount: readCount(payments.cancelledCount, "payments.cancelledCount"),
      totalPaidMinor: readNonnegativeMinor(payments.totalPaidMinor, "payments.totalPaidMinor"),
    },
    sales: {
      finalizedCount: readCount(sales.finalizedCount, "sales.finalizedCount"),
      pendingCount: readCount(sales.pendingCount, "sales.pendingCount"),
      cancelledCount: readCount(sales.cancelledCount, "sales.cancelledCount"),
      finalizedGrossTotalMinor: readNonnegativeMinor(sales.finalizedGrossTotalMinor, "sales.finalizedGrossTotalMinor"),
      finalizedReturnTotalMinor: readNonnegativeMinor(sales.finalizedReturnTotalMinor, "sales.finalizedReturnTotalMinor"),
      finalizedDamageReturnTotalMinor: readNonnegativeMinor(sales.finalizedDamageReturnTotalMinor ?? 0, "sales.finalizedDamageReturnTotalMinor"),
      finalizedNetSalesTotalMinor: readNonnegativeMinor(sales.finalizedNetSalesTotalMinor, "sales.finalizedNetSalesTotalMinor"),
      pendingDispatchTotalMinor: readNonnegativeMinor(sales.pendingDispatchTotalMinor, "sales.pendingDispatchTotalMinor"),
      finalizedQuantitiesByUnit: sales.finalizedQuantitiesByUnit.map((entry) => {
        const row = readObject(entry, "finalized quantity");
        return {
          unit: readString(row.unit, "unit"),
          dispatched: readString(row.dispatched, "dispatched"),
          returned: readString(row.returned, "returned"),
          damaged: readString(row.damaged ?? "0", "damaged"),
          sold: readString(row.sold, "sold"),
        };
      }),
      pendingQuantitiesByUnit: sales.pendingQuantitiesByUnit.map((entry) => {
        const row = readObject(entry, "pending quantity");
        return {
          unit: readString(row.unit, "unit"),
          dispatched: readString(row.dispatched, "dispatched"),
        };
      }),
    },
    drivers: data.drivers.map((entry) => {
      const row = readObject(entry, "driver summary");
      return {
        driverId: readString(row.driverId, "driverId"),
        driverName: readString(row.driverName, "driverName"),
        finalizedCount: readCount(row.finalizedCount, "driver.finalizedCount"),
        pendingCount: readCount(row.pendingCount, "driver.pendingCount"),
        finalizedGrossTotalMinor: readNonnegativeMinor(row.finalizedGrossTotalMinor, "driver.finalizedGrossTotalMinor"),
        finalizedReturnTotalMinor: readNonnegativeMinor(row.finalizedReturnTotalMinor, "driver.finalizedReturnTotalMinor"),
        finalizedDamageReturnTotalMinor: readNonnegativeMinor(row.finalizedDamageReturnTotalMinor ?? 0, "driver.finalizedDamageReturnTotalMinor"),
        finalizedNetSalesTotalMinor: readNonnegativeMinor(row.finalizedNetSalesTotalMinor, "driver.finalizedNetSalesTotalMinor"),
        pendingDispatchTotalMinor: readNonnegativeMinor(row.pendingDispatchTotalMinor, "driver.pendingDispatchTotalMinor"),
      };
    }),
    salesMinusPurchasesMinor: readSignedMinor(data.salesMinusPurchasesMinor, "salesMinusPurchasesMinor"),
  };
}

type DecimalParts = { coefficient: bigint; exponent: number };

function parseDecimal(value: string): DecimalParts {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value.trim());
  if (!match) throw new Error(`Invalid decimal quantity: ${value}`);
  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0) - fraction.length;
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

function addDecimals(left: string, right: string): string {
  const a = parseDecimal(left);
  const b = parseDecimal(right);
  const exponent = Math.min(a.exponent, b.exponent);
  const leftInt = a.coefficient * 10n ** BigInt(a.exponent - exponent);
  const rightInt = b.coefficient * 10n ** BigInt(b.exponent - exponent);
  return formatDecimal(leftInt + rightInt, exponent);
}

function sumMinor(values: readonly number[]): number {
  let total = 0n;
  for (const value of values) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid monetary amount.");
    total += BigInt(value);
  }
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Amount exceeds the supported monetary range.");
  }
  return Number(total);
}

function normalizeUnit(unit: string | null | undefined) {
  const trimmed = unit?.trim().toLowerCase();
  return trimmed || "unspecified";
}

export type ClientPurchaseInput = {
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
  outstandingMinor: number | null;
};

export type ClientPaymentInput = {
  status: string;
  amountMinor: number;
};

export type ClientDriverSaleInput = {
  driverId: string;
  driverName: string;
  status: string;
  grossTotalMinor: number | null;
  returnTotalMinor: number | null;
  damageReturnTotalMinor?: number | null;
  netSalesTotalMinor: number | null;
  createdAt: string;
  items: {
    unit: string | null;
    piecesPerCrate?: number | null;
    damagedQuantity?: string | null;
    dispatchedQuantity: string;
    returnedQuantity: string | null;
    soldQuantity: string | null;
  }[];
};

export function aggregateClientDailyReport(params: {
  businessDate: string;
  purchases: readonly ClientPurchaseInput[];
  payments: readonly ClientPaymentInput[];
  driverSales: readonly ClientDriverSaleInput[];
}): { report: DailyReport; missingPurchaseBreakdown: boolean } {
  let draftCount = 0;
  let cancelledPurchaseCount = 0;
  let missingPurchaseBreakdown = false;
  const finalizedPurchases: ClientPurchaseInput[] = [];

  for (const purchase of params.purchases) {
    if (purchase.status === "draft") draftCount += 1;
    else if (purchase.status === "cancelled") cancelledPurchaseCount += 1;
    else if (purchase.status === "finalized") {
      if (purchase.grossTotalMinor === null || purchase.discountTotalMinor === null) {
        missingPurchaseBreakdown = true;
      }
      finalizedPurchases.push(purchase);
    }
  }

  const grossTotalMinor = sumMinor(finalizedPurchases.map((p) => p.grossTotalMinor ?? 0));
  const discountTotalMinor = sumMinor(finalizedPurchases.map((p) => p.discountTotalMinor ?? 0));
  const tradeDiscountTotalMinor = sumMinor(
    finalizedPurchases.map((p) => sumMinor([p.tradeDiscount1TotalMinor ?? 0, p.tradeDiscount2TotalMinor ?? 0])),
  );
  const roundOffTotalMinor = Number(
    finalizedPurchases.reduce((sum, p) => {
      const value = p.roundOffTotalMinor ?? 0;
      if (!Number.isSafeInteger(value)) throw new Error("Invalid round-off amount.");
      return sum + BigInt(value);
    }, 0n),
  );
  if (!Number.isSafeInteger(roundOffTotalMinor)) {
    throw new Error("Round-off total exceeds the supported monetary range.");
  }
  const damageDeductionTotalMinor = sumMinor(finalizedPurchases.map((p) => p.damageTotalMinor ?? 0));
  const netTotalMinor = sumMinor(finalizedPurchases.map((p) => p.netTotalMinor ?? 0));
  const damageCreditEarnedMinor = sumMinor(finalizedPurchases.map((p) => p.creditEarnedMinor));
  const priorCreditAppliedMinor = sumMinor(finalizedPurchases.map((p) => p.creditAppliedMinor));
  const payableTotalMinor = sumMinor(finalizedPurchases.map((p) => p.payableMinor ?? p.netTotalMinor ?? 0));
  const paidAgainstDateMinor = sumMinor(finalizedPurchases.map((p) => p.paidMinor));
  const outstandingAgainstDateMinor = sumMinor(
    finalizedPurchases.map((p) => p.outstandingMinor ?? Math.max(0, (p.payableMinor ?? p.netTotalMinor ?? 0) - p.paidMinor)),
  );

  let receiptCount = 0;
  let cancelledPaymentCount = 0;
  const recordedPayments: number[] = [];
  for (const payment of params.payments) {
    if (payment.status === "cancelled") cancelledPaymentCount += 1;
    else if (payment.status === "recorded") {
      receiptCount += 1;
      recordedPayments.push(payment.amountMinor);
    }
  }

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

  for (const sale of params.driverSales) {
    if (sale.status === "cancelled") {
      cancelledSaleCount += 1;
      continue;
    }
    if (sale.status !== "finalized" && sale.status !== "dispatched") continue;

    let driver = driverMap.get(sale.driverId);
    if (!driver) {
      driver = {
        driverId: sale.driverId,
        driverName: sale.driverName,
        latestCreatedAt: sale.createdAt,
        finalizedCount: 0,
        pendingCount: 0,
        finalizedGross: [],
        finalizedReturns: [],
        finalizedDamageReturns: [],
        finalizedNet: [],
        pendingGross: [],
      };
      driverMap.set(sale.driverId, driver);
    } else if (sale.createdAt >= driver.latestCreatedAt) {
      driver.driverName = sale.driverName;
      driver.latestCreatedAt = sale.createdAt;
    }

    if (sale.status === "finalized") {
      finalizedCount += 1;
      const gross = sale.grossTotalMinor ?? 0;
      const ret = sale.returnTotalMinor ?? 0;
      const damage = sale.damageReturnTotalMinor ?? 0;
      const net = sale.netSalesTotalMinor ?? 0;
      finalizedGross.push(gross);
      finalizedReturns.push(ret);
      finalizedDamageReturns.push(damage);
      finalizedNet.push(net);
      driver.finalizedCount += 1;
      driver.finalizedGross.push(gross);
      driver.finalizedReturns.push(ret);
      driver.finalizedDamageReturns.push(damage);
      driver.finalizedNet.push(net);

      for (const item of sale.items) {
        const unit = item.piecesPerCrate ? "piece" : normalizeUnit(item.unit);
        const existing = finalizedUnits.get(unit) ?? { unit, dispatched: "0", returned: "0", damaged: "0", sold: "0" };
        finalizedUnits.set(unit, {
          unit,
          dispatched: addDecimals(existing.dispatched, item.dispatchedQuantity),
          returned: addDecimals(existing.returned, item.returnedQuantity ?? "0"),
          damaged: addDecimals(existing.damaged, item.damagedQuantity ?? "0"),
          sold: addDecimals(existing.sold, item.soldQuantity ?? "0"),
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
          dispatched: addDecimals(existing.dispatched, item.dispatchedQuantity),
        });
      }
    }
  }

  const finalizedNetSalesTotalMinor = sumMinor(finalizedNet);
  const drivers: DriverDaySummary[] = [...driverMap.values()]
    .map((entry) => ({
      driverId: entry.driverId,
      driverName: entry.driverName,
      finalizedCount: entry.finalizedCount,
      pendingCount: entry.pendingCount,
      finalizedGrossTotalMinor: sumMinor(entry.finalizedGross),
      finalizedReturnTotalMinor: sumMinor(entry.finalizedReturns),
      finalizedDamageReturnTotalMinor: sumMinor(entry.finalizedDamageReturns),
      finalizedNetSalesTotalMinor: sumMinor(entry.finalizedNet),
      pendingDispatchTotalMinor: sumMinor(entry.pendingGross),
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
    missingPurchaseBreakdown,
    report: {
      businessDate: params.businessDate,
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
        totalPaidMinor: sumMinor(recordedPayments),
      },
      sales: {
        finalizedCount,
        pendingCount,
        cancelledCount: cancelledSaleCount,
        finalizedGrossTotalMinor: sumMinor(finalizedGross),
        finalizedReturnTotalMinor: sumMinor(finalizedReturns),
        finalizedDamageReturnTotalMinor: sumMinor(finalizedDamageReturns),
        finalizedNetSalesTotalMinor,
        pendingDispatchTotalMinor: sumMinor(pendingGross),
        finalizedQuantitiesByUnit: [...finalizedUnits.values()].sort((a, b) => a.unit.localeCompare(b.unit)),
        pendingQuantitiesByUnit: [...pendingUnits.values()].sort((a, b) => a.unit.localeCompare(b.unit)),
      },
      drivers,
      salesMinusPurchasesMinor: Number(BigInt(finalizedNetSalesTotalMinor) - BigInt(netTotalMinor)),
    },
  };
}

export function formatUnitLabel(unit: string): string {
  if (unit === "unspecified") return "units";
  return unit;
}

export function formatSignedMoneyDelta(minor: number, formatPositive: (value: number) => string): string {
  if (minor < 0) return `−${formatPositive(Math.abs(minor))}`;
  if (minor > 0) return `+${formatPositive(minor)}`;
  return formatPositive(0);
}
