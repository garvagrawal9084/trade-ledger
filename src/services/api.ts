import Constants from "expo-constants";
import { cacheStorage } from "./cache-storage";
import { resolveApiUrl } from "./api-url";
import { ApiError, configureScreenReadStorage, invalidateScreenReads, requestJson, type RequestOptions } from "./api-request";
import { saveConfirmationTimeoutMs, saveWithConfirmation, transactionSaveTimeoutMs } from "./save-confirmation";

export { ApiError, invalidateScreenReads } from "./api-request";

configureScreenReadStorage(cacheStorage);

export function getApiUrl() {
  const isWeb = process.env.EXPO_OS === "web";
  const developmentHost = isWeb
    ? typeof window !== "undefined" ? window.location.hostname : "localhost"
    : Constants.expoConfig?.hostUri;

  try {
    return resolveApiUrl(process.env.EXPO_PUBLIC_API_URL, __DEV__, developmentHost);
  } catch {
    throw new ApiError(
      "Set the backend address in EXPO_PUBLIC_API_URL, or start Expo on your local network.",
      "API_CONFIGURATION",
    );
  }
}

export function readObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError("The backend returned an unexpected response.", "INVALID_RESPONSE");
  }
  return value as Record<string, unknown>;
}

export async function apiRequest<T>(
  path: string,
  decode: (response: unknown) => T,
  options: RequestOptions = {},
): Promise<T> {
  const method = options.method ?? "GET";
  try {
    const url = `${getApiUrl()}${path}`;
    return await requestJson(url, options, decode);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    const failure = error instanceof ApiError ? error : new ApiError(
      "The backend returned an unexpected response.",
      "INVALID_RESPONSE",
    );
    // URLs, record IDs, query values and request bodies are deliberately omitted.
    console.warn("[api] Request failed", {
      resource: path.split("/")[1]?.split("?")[0],
      method,
      code: failure.code,
      status: failure.status,
      requestId: failure.requestId,
    });
    throw failure;
  }
}

// Read-only screens can reuse recent responses while writes and explicit refreshes invalidate them.
export function apiScreenRead<T>(path: string, decode: (response: unknown) => T, signal?: AbortSignal, freshForMs = 30_000) {
  return apiRequest(path, decode, { signal, screenCache: true, screenCacheTtlMs: freshForMs });
}

export function apiSave<T>(path: string, decode: (response: unknown) => T, options: {
  method: "POST" | "PATCH";
  body: unknown;
  retrySafe: boolean;
  confirmOnConflict?: boolean;
  timeoutMs?: number;
  confirmation?: { path: string; check: (record: T) => T | null } | { path: string; decode: (response: unknown) => T | null };
}): Promise<T> {
  const { method, body, retrySafe, confirmOnConflict, confirmation, timeoutMs = transactionSaveTimeoutMs } = options;
  return saveWithConfirmation({
    submit: () => apiRequest(path, decode, { method, body, timeoutMs }),
    confirm: confirmation && (async () => {
      const readOptions = { timeoutMs: saveConfirmationTimeoutMs };
      if ("decode" in confirmation) return apiRequest(confirmation.path, confirmation.decode, readOptions);
      return confirmation.check(await apiRequest(confirmation.path, decode, readOptions));
    }),
    retrySafe,
    confirmOnConflict,
  }).finally(invalidateScreenReads);
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}
