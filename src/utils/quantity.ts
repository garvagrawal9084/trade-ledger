export function parseQuantity(value: string): string | null {
  const trimmed = value.trim();
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) return null;

  const [whole, fraction = ""] = trimmed.split(".");
  const integer = whole.replace(/^0+/, "") || "0";
  const decimal = fraction.replace(/0+$/, "");
  const coefficient = (integer + decimal).replace(/^0+/, "");

  // MongoDB Decimal128 stores up to 34 significant digits exactly.
  if (coefficient.replace(/0+$/, "").length > 34 || decimal.length > 6176 || integer.length > 6145) return null;
  return decimal ? `${integer}.${decimal}` : integer;
}

export function quantityAtMost(left: string, right: string) {
  const [leftWhole, leftFraction = ""] = left.split(".");
  const [rightWhole, rightFraction = ""] = right.split(".");
  if (leftWhole.length !== rightWhole.length) return leftWhole.length < rightWhole.length;
  if (leftWhole !== rightWhole) return leftWhole < rightWhole;

  const length = Math.max(leftFraction.length, rightFraction.length);
  return leftFraction.padEnd(length, "0") <= rightFraction.padEnd(length, "0");
}

function parseDecimal(value: string) {
  const match = /^\+?(\d*)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value.trim());
  if (!match || (!match[1] && !match[2])) throw new Error(`Invalid decimal quantity: ${value}`);
  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0) - fraction.length;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 6176) throw new Error("Quantity precision is outside the supported range.");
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
  if (decimalPlaces >= digits.length) {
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

export function isCrateUnit(unit: string | null | undefined): boolean {
  return typeof unit === "string" && unit.trim().toLowerCase() === "crate";
}

export function parsePositiveInteger(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return null;
  return parsed;
}

export function parseNonnegativeInteger(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

export function computeCrateTotalPieces(
  crateCount: number,
  piecesPerCrate: number,
  loosePieces = 0,
): string {
  if (
    !Number.isSafeInteger(crateCount) || crateCount < 0 ||
    !Number.isSafeInteger(piecesPerCrate) || piecesPerCrate < 1 ||
    !Number.isSafeInteger(loosePieces) || loosePieces < 0
  ) {
    throw new Error("Enter valid whole numbers for crates, pieces per crate, and loose pieces.");
  }
  const total = BigInt(crateCount) * BigInt(piecesPerCrate) + BigInt(loosePieces);
  if (total <= 0n) {
    throw new Error("Enter at least one crate or loose piece.");
  }
  const text = total.toString();
  if (text.length > 34) {
    throw new Error("Total pieces exceeds the supported range.");
  }
  return text;
}

export function cratePriceMinor(unitPriceMinor: number, piecesPerCrate: number): number | null {
  if (
    !Number.isSafeInteger(unitPriceMinor) || unitPriceMinor < 0 ||
    !Number.isSafeInteger(piecesPerCrate) || piecesPerCrate < 1
  ) {
    return null;
  }
  const total = BigInt(unitPriceMinor) * BigInt(piecesPerCrate);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(total);
}

export function formatCrateBreakdown({
  quantity,
  piecesPerCrate,
  crateCount,
  loosePieces,
  unit,
}: {
  quantity: string;
  piecesPerCrate?: number | null;
  crateCount?: number | null;
  loosePieces?: number | null;
  unit?: string | null;
}): string {
  if (piecesPerCrate != null && crateCount != null) {
    const loose = loosePieces ?? 0;
    const crateLabel = crateCount === 1 ? "crate" : "crates";
    if (crateCount === 0) return `${quantity} pcs (loose)`;
    if (loose > 0) return `${quantity} pcs (${crateCount} ${crateLabel} × ${piecesPerCrate} + ${loose} pcs)`;
    return `${quantity} pcs (${crateCount} ${crateLabel} × ${piecesPerCrate})`;
  }
  if (piecesPerCrate != null) {
    return `${quantity} pcs (${piecesPerCrate} pcs/crate)`;
  }
  return `${quantity} ${unit ?? "units"}`;
}

export function formatPriceUnitLabel(unit: string | null | undefined, piecesPerCrate?: number | null): string {
  if (piecesPerCrate != null || isCrateUnit(unit)) return "pc";
  return unit ?? "unit";
}

export function formatDamageUnitLabel(unit: string | null | undefined, piecesPerCrate?: number | null): string {
  if (piecesPerCrate != null || isCrateUnit(unit)) return "pcs";
  return unit ?? "units";
}
