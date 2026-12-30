export class ApiError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly requestId?: string;

  constructor(
    message: string,
    code: string,
    status?: number,
    requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

export type RequestOptions = {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  signal?: AbortSignal;
};

const readTimeoutMs = 15000;
const writeTimeoutMs = 30000;
const retryDelayMs = 500;
const retryableStatuses = new Set([408, 500, 502, 503, 504]);

function cancelledRequest() {
  return new ApiError("Request cancelled.", "REQUEST_CANCELLED");
}

async function requestOnce(url: string, options: RequestOptions): Promise<unknown> {
  if (options.signal?.aborted) throw cancelledRequest();

  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });

  const method = options.method ?? "GET";
  const timeoutMs = method === "GET" ? readTimeoutMs : writeTimeoutMs;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });

    const body = await response.text();
    if (controller.signal.aborted) throw cancelledRequest();

    const requestId = response.headers.get("X-Request-Id") ??
      response.headers.get("X-Vercel-Id") ?? undefined;
    let payload: unknown = null;
    try {
      payload = JSON.parse(body);
    } catch {
      if (response.ok) {
        throw new ApiError("The backend returned an unexpected response.", "INVALID_RESPONSE", response.status, requestId);
      }
    }

    if (!response.ok) {
      const envelope = payload && typeof payload === "object" && "error" in payload
        ? payload.error : null;
      const detail = envelope && typeof envelope === "object" ? envelope : {};
      throw new ApiError(
        "message" in detail && typeof detail.message === "string"
          ? detail.message : "The backend could not complete this request. Please try again.",
        "code" in detail && typeof detail.code === "string" ? detail.code : "API_ERROR",
        response.status,
        "requestId" in detail && typeof detail.requestId === "string" ? detail.requestId : requestId,
      );
    }

    return payload;
  } catch (error) {
    if (options.signal?.aborted) throw cancelledRequest();
    if (timedOut) {
      const message = method === "GET"
        ? "The backend took too long to respond. Please try again."
        : "The request timed out before confirmation. Your draft is still here—check saved records before editing, or try again unchanged.";
      throw new ApiError(message, "REQUEST_TIMEOUT");
    }
    if (error instanceof ApiError) throw error;
    throw new ApiError("Unable to reach the backend. Check your internet connection and try again.", "NETWORK_ERROR");
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}

function waitBeforeRetry(signal?: AbortSignal) {
  return new Promise<void>(resolve => {
    if (signal?.aborted) {
      resolve();
      return;
    }

    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, retryDelayMs);
    signal?.addEventListener("abort", finish, { once: true });
  });
}

export async function requestJson(url: string, options: RequestOptions = {}): Promise<unknown> {
  try {
    return await requestOnce(url, options);
  } catch (error) {
    const retryable = error instanceof ApiError && (
      error.code === "NETWORK_ERROR" || error.code === "REQUEST_TIMEOUT" ||
      retryableStatuses.has(error.status ?? 0)
    );
    if ((options.method ?? "GET") !== "GET" || options.signal?.aborted || !retryable) {
      throw error;
    }

    // Only reads can be retried safely after an uncertain network response.
    await waitBeforeRetry(options.signal);
    return requestOnce(url, options);
  }
}
