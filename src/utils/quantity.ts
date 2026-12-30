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
