export type AllocationTarget = {
  purchaseId: string;
  invoiceNumber: string;
  outstandingMinor: number;
};

export type AllocationValidation = {
  valid: boolean;
  totalMinor: number;
  selected: { purchaseId: string; amountMinor: number }[];
  errors: Record<string, string>;
  summaryError: string | null;
};

export function validatePaymentAllocations(
  targets: readonly AllocationTarget[],
  draftAmounts: Readonly<Record<string, string>>,
  parseMinor: (value: string) => number | null,
): AllocationValidation {
  const errors: Record<string, string> = {};
  const selected: { purchaseId: string; amountMinor: number }[] = [];
  let total = 0n;

  for (const target of targets) {
    if (!Object.hasOwn(draftAmounts, target.purchaseId)) continue;
    const raw = draftAmounts[target.purchaseId];
    const parsed = parseMinor(raw);
    if (parsed === null || parsed <= 0) {
      errors[target.purchaseId] = "Enter an amount greater than ₹0.00 (up to 2 decimal places).";
      continue;
    }
    if (parsed > target.outstandingMinor) {
      errors[target.purchaseId] = "Amount cannot exceed this invoice's remaining balance.";
      continue;
    }
    total += BigInt(parsed);
    selected.push({ purchaseId: target.purchaseId, amountMinor: parsed });
  }

  let summaryError: string | null = null;
  const selectedCount = targets.filter(target => Object.hasOwn(draftAmounts, target.purchaseId)).length;
  if (selectedCount === 0) {
    summaryError = "Select at least one unpaid invoice to pay.";
  } else if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    summaryError = "Total payment exceeds the supported monetary range.";
  }

  const valid = Object.keys(errors).length === 0 && summaryError === null && selected.length > 0;
  return {
    valid,
    totalMinor: total <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(total) : 0,
    selected,
    errors,
    summaryError,
  };
}

export function createPaymentRequestId() {
  return `payment-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
