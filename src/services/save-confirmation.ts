import { ApiError } from "./api-request.ts";

export const recordSaveTimeoutMs = 4500;
export const transactionSaveTimeoutMs = 8000;
export const saveConfirmationTimeoutMs = 3500;

export function newRecordId() {
  const timestamp = Math.floor(Date.now() / 1000).toString(16).padStart(8, "0").slice(-8);
  const randomPart = () => Math.floor(Math.random() * 2 ** 32).toString(16).padStart(8, "0");
  return `${timestamp}${randomPart()}${randomPart()}`;
}

export function isUncertainSave(error: unknown): boolean {
  return error instanceof ApiError && (
    error.code === "NETWORK_ERROR" || error.code === "REQUEST_TIMEOUT" || error.code === "INVALID_RESPONSE" ||
    error.status === 408 || (error.status ?? 0) >= 500
  );
}

const decimalFields = new Set(["percentage", "quantity", "dispatchedQuantity", "returnedQuantity", "damagedQuantity"]);

function decimalKey(value: string) {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value);
  if (!match) return null;
  const fraction = match[2] ?? "";
  const digits = (match[1] + fraction).replace(/^0+/, "");
  if (!digits) return "0";
  const coefficient = digits.replace(/0+$/, "");
  return `${coefficient}e${Number(match[3] ?? 0) - fraction.length + digits.length - coefficient.length}`;
}

// Responses also contain server-calculated fields; only submitted fields need to match.
export function matchesSavedFields(actual: unknown, expected: unknown, field = ""): boolean {
  if (actual === expected) return true;
  if (decimalFields.has(field) && typeof actual === "string" && typeof expected === "string") {
    const key = decimalKey(actual);
    return key !== null && key === decimalKey(expected);
  }
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length &&
      expected.every((value, index) => matchesSavedFields(actual[index], value));
  }
  if (expected && typeof expected === "object" && actual && typeof actual === "object" && !Array.isArray(actual)) {
    const fields = actual as Record<string, unknown>;
    return Object.entries(expected).every(([name, value]) => matchesSavedFields(fields[name], value, name));
  }
  return false;
}

export function saveConflict(message = "This record changed. Refresh it before trying again.") {
  return new ApiError(message, "SAVE_CONFLICT", 409);
}

export function confirmCreatedRecord<T extends { id: string }>(record: T, id: string, input: unknown): T {
  if (record.id !== id) throw new ApiError("The backend returned a different record.", "INVALID_RESPONSE");
  if (!matchesSavedFields(record, input)) {
    throw saveConflict("This record was already saved with different details. Open the record list to review and edit it.");
  }
  return record;
}

export function confirmMasterUpdate<T extends { id: string; version?: number }>(record: T, id: string, input: unknown, version?: number): T | null {
  if (record.id !== id) throw new ApiError("The backend returned a different record.", "INVALID_RESPONSE");
  if (matchesSavedFields(record, input)) return record;
  if (version !== undefined && record.version !== version) throw saveConflict();
  return null;
}

type SaveOptions<T> = {
  submit: () => Promise<T>;
  confirm?: () => Promise<T | null>;
  retrySafe: boolean;
  confirmOnConflict?: boolean;
};

// A retry must carry the original creation identifier or a server-enforced version/status guard.
export async function saveWithConfirmation<T>({ submit, confirm, retrySafe, confirmOnConflict = true }: SaveOptions<T>): Promise<T> {
  let sentUnconfirmed = false;
  for (let attempt = 0; ; attempt++) {
    let failure: ApiError;
    try {
      return await submit();
    } catch (error) {
      if (!(error instanceof ApiError) || error.code === "SAVE_CONFLICT") throw error;
      if (error.status === 409 && !confirmOnConflict) throw error;
      if (isUncertainSave(error)) sentUnconfirmed = true;
      else if (!confirm || (!sentUnconfirmed && error.status !== 409)) throw error;
      failure = error;
    }

    if (confirm) {
      try {
        const saved = await confirm();
        if (saved) return saved;
      } catch (error) {
        if (!isUncertainSave(error) && !(error instanceof ApiError && error.status === 404)) throw error;
        if (error instanceof ApiError && isUncertainSave(error) && failure.status !== 409) failure = error;
      }
    }

    if (!retrySafe || attempt === 1 || !isUncertainSave(failure)) {
      if (!isUncertainSave(failure)) throw failure;
      throw new ApiError(
        "The save is still unconfirmed. Your entries are preserved. Try again with the same details.",
        failure.code, failure.status, failure.requestId, failure.retryAfterMs,
      );
    }
  }
}

export function confirmVersionedRecord<T extends { id: string; version: number }>(record: T, id: string, version: number | undefined, matches: boolean): T | null {
  if (record.id !== id) throw new ApiError("The backend returned a different record.", "INVALID_RESPONSE");
  if (matches && (version === undefined || record.version === version + 1)) return record;
  if (version !== undefined && record.version !== version) throw saveConflict();
  return null;
}

export function hasMatchingAudit(record: { auditLogs: { action: string; reason: string; previousVersion: number }[] }, action: string, reason: string, version?: number) {
  return record.auditLogs.some(entry => entry.action === action && entry.reason === reason &&
    (version === undefined || entry.previousVersion === version));
}
