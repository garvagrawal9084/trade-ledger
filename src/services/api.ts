import Constants from "expo-constants";
import { resolveApiUrl } from "./api-url";
import { ApiError, requestJson, type RequestOptions } from "./api-request";

export { ApiError } from "./api-request";

function getApiUrl() {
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
    return decode(await requestJson(`${getApiUrl()}${path}`, options));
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

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}
