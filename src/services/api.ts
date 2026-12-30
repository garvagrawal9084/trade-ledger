import Constants from "expo-constants";
import { resolveApiUrl } from "./api-url";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status?: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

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

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  signal?: AbortSignal;
};

export async function apiRequest<T>(
  path: string,
  decode: (response: unknown) => T,
  options: RequestOptions = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 15000);

  try {
    const response = await fetch(`${getApiUrl()}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const envelope = payload && typeof payload === "object" && "error" in payload
        ? payload.error : null;
      const detail = envelope && typeof envelope === "object" ? envelope : {};
      throw new ApiError(
        "message" in detail && typeof detail.message === "string"
          ? detail.message : "The backend could not complete this request.",
        "code" in detail && typeof detail.code === "string" ? detail.code : "API_ERROR",
        response.status,
        "requestId" in detail && typeof detail.requestId === "string" ? detail.requestId : undefined,
      );
    }

    return decode(payload);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    const failure = error instanceof ApiError ? error : new ApiError(
      "Unable to reach the backend. Check your connection and that the backend is running.",
      "NETWORK_ERROR",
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
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}
