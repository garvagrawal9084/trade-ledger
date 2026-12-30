export type PurchaseDiscount = { type: "none" | "percentage" | "perUnit" | "fixedLine"; percentage?: string | null; amountMinor?: number | null };
export type PurchaseLineAmounts = { grossAmountMinor: number; discountAmountMinor: number; totalAmountMinor: number };

function decimal(value: string) {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value);
  if (!match) throw new Error("Enter a valid nonnegative decimal.");
  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0) - fraction.length;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 6176) throw new Error("Decimal precision is outside the supported range.");
  const coefficient = BigInt(match[1] + fraction);
  return exponent >= 0 ? { numerator: coefficient * 10n ** BigInt(exponent), denominator: 1n }
    : { numerator: coefficient, denominator: 10n ** BigInt(-exponent) };
}

function minor(value: bigint) {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount exceeds the supported monetary range.");
  return Number(value);
}

function round(numerator: bigint, denominator: bigint) {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function calculatePurchaseLine(quantity: string, unitPriceMinor: number, less: PurchaseDiscount): PurchaseLineAmounts {
  if (!Number.isSafeInteger(unitPriceMinor) || unitPriceMinor < 0) throw new Error("Invalid purchase price.");
  const units = decimal(quantity);
  if (units.numerator === 0n) throw new Error("Quantity must be greater than zero.");
  const gross = round(units.numerator * BigInt(unitPriceMinor), units.denominator);
  let discount = 0n;
  if (less.type === "percentage") {
    const percentage = decimal(less.percentage ?? "");
    if (percentage.numerator > 100n * percentage.denominator) throw new Error("LESS must be between 0 and 100 percent.");
    discount = round(gross * percentage.numerator, percentage.denominator * 100n);
  } else if (less.type === "perUnit" || less.type === "fixedLine") {
    if (!Number.isSafeInteger(less.amountMinor) || less.amountMinor! < 0) throw new Error("Invalid fixed LESS amount.");
    const amount = BigInt(less.amountMinor!);
    discount = less.type === "perUnit" ? round(units.numerator * amount, units.denominator) : amount;
  }
  if (discount > gross) throw new Error("LESS cannot exceed the purchase amount.");
  return { grossAmountMinor: minor(gross), discountAmountMinor: minor(discount), totalAmountMinor: minor(gross - discount) };
}

export function sumMinorAmounts(values: readonly number[]) {
  return minor(values.reduce((sum, amount) => {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("Invalid monetary amount.");
    return sum + BigInt(amount);
  }, 0n));
}
