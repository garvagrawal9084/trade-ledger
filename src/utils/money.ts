export function parseMoneyMinor(value: string): number | null {
  const normalized = value.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return null;

  const [whole, fraction = ""] = normalized.split(".");
  const digits = whole.replace(/^0+/, "") || "0";
  if (digits.length > 14) return null;
  const minor = BigInt(digits) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(minor);
}

export function moneyInput(minor: number) {
  const value = BigInt(minor);
  return `${value / 100n}.${(value % 100n).toString().padStart(2, "0")}`;
}

export function formatMoney(minor: number, currency = "INR") {
  const [whole, fraction] = moneyInput(minor).split(".");
  const formatted = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(whole));
  return `${currency === "INR" ? "₹" : `${currency} `}${formatted}.${fraction}`;
}

export function parseSignedMoneyMinor(value: string): number | null {
  const normalized = value.trim().replace(/^−/, "-");
  if (!/^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return null;
  const negative = normalized.startsWith("-");
  const unsigned = normalized.replace(/^[+-]/, "");
  const minor = parseMoneyMinor(unsigned);
  if (minor === null) return null;
  return negative && minor !== 0 ? -minor : minor;
}

export function signedMoneyInput(minor: number) {
  return minor < 0 ? `-${moneyInput(-minor)}` : moneyInput(minor);
}

export function formatSignedMoney(minor: number, currency = "INR") {
  if (minor < 0) return `−${formatMoney(-minor, currency)}`;
  if (minor > 0) return `+${formatMoney(minor, currency)}`;
  return formatMoney(0, currency);
}

export function parsePercentage(value: string): string | null {
  const trimmed = value.trim();
  const normalized = trimmed.startsWith(".") ? `0${trimmed}` : trimmed.replace(/\.$/, "");
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(normalized);
  if (!match) return null;

  const fraction = match[2] ?? "";
  const significant = (match[1] + fraction).replace(/^0+/, "");
  const exponent = Number(match[3] ?? 0);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 6176) return null;
  if (!significant) return normalized;

  // Compare the exact decimal text against 100 without rounding through a number.
  const magnitude = significant.length + exponent - fraction.length;
  const exceeds100 = magnitude > 3 || (magnitude === 3 && !/^10*$/.test(significant));
  return exceeds100 ? null : normalized;
}
