type DecimalParts = {
  coefficient: bigint;
  exponent: number;
};

function parseDecimalParts(value: string): DecimalParts {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) throw new Error("Enter a valid nonnegative decimal.");
  const fraction = match[2] ?? "";
  return {
    coefficient: BigInt(match[1] + fraction),
    exponent: -fraction.length,
  };
}

function formatDecimalParts(coefficient: bigint, exponent: number): string {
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
  const splitIndex = digits.length - decimalPlaces;
  return `${digits.slice(0, splitIndex)}.${digits.slice(splitIndex)}`;
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function toMinor(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Amount exceeds the supported monetary range.");
  }
  return Number(value);
}

export function sumMinorAmounts(values: readonly number[]): number {
  return toMinor(
    values.reduce((sum, amount) => {
      if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("Invalid monetary amount.");
      return sum + BigInt(amount);
    }, 0n),
  );
}

export function subtractQuantity(left: string, right: string): string {
  const a = parseDecimalParts(left);
  const b = parseDecimalParts(right);
  const exponent = Math.min(a.exponent, b.exponent);
  const leftInt = a.coefficient * 10n ** BigInt(a.exponent - exponent);
  const rightInt = b.coefficient * 10n ** BigInt(b.exponent - exponent);
  if (rightInt > leftInt) {
    throw new Error("Returned quantity cannot exceed the dispatched quantity.");
  }
  return formatDecimalParts(leftInt - rightInt, exponent);
}

export function calculateDispatchLineAmounts(quantity: string, saleUnitPriceMinor: number) {
  if (!Number.isSafeInteger(saleUnitPriceMinor) || saleUnitPriceMinor < 0) {
    throw new Error("Invalid sale unit price.");
  }
  const parts = parseDecimalParts(quantity);
  if (parts.coefficient <= 0n) throw new Error("Quantity must be greater than zero.");
  const denominator = 10n ** BigInt(-parts.exponent);
  const grossAmountMinor = toMinor(roundHalfUp(parts.coefficient * BigInt(saleUnitPriceMinor), denominator));
  return { dispatchedQuantity: quantity, grossAmountMinor };
}

export function calculateSettledLineAmounts(
  dispatchedQuantity: string,
  returnedQuantity: string,
  saleUnitPriceMinor: number,
) {
  const dispatch = calculateDispatchLineAmounts(dispatchedQuantity, saleUnitPriceMinor);
  const soldQuantity = subtractQuantity(dispatchedQuantity, returnedQuantity);
  const retParts = parseDecimalParts(returnedQuantity);
  const denominator = 10n ** BigInt(-retParts.exponent);
  const returnAmountMinor = toMinor(roundHalfUp(retParts.coefficient * BigInt(saleUnitPriceMinor), denominator));
  return {
    dispatchedQuantity: dispatch.dispatchedQuantity,
    returnedQuantity,
    soldQuantity,
    grossAmountMinor: dispatch.grossAmountMinor,
    returnAmountMinor,
    netSalesAmountMinor: dispatch.grossAmountMinor - returnAmountMinor,
  };
}
