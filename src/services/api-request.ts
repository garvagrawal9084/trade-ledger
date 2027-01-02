import { createScreenReadCache, maxScreenFreshForMs } from "./screen-read-cache.ts";
import type { CacheStorage } from "../features/master-data/list-cache";

export class ApiError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly requestId?: string;
  readonly retryAfterMs?: number;

  constructor(
    message: string,
    code: string,
    status?: number,
    requestId?: string,
    retryAfterMs?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.retryAfterMs = retryAfterMs;
  }
}

export type RequestOptions = {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  screenCache?: boolean;
  screenCacheTtlMs?: number;
};

const readTimeoutsMs = [4500, 6000, 8000];
const writeTimeoutMs = 30000;
const maxRetryDelayMs = 5000;
const retryableStatuses = new Set([408, 429, 500, 502, 503, 504]);

function cancelledRequest() {
  return new ApiError("Request cancelled.", "REQUEST_CANCELLED");
}

function readRetryAfter(value: string | null) {
  if (!value) return undefined;
  const delay = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
}

async function requestOnce(url: string, options: RequestOptions, timeoutMs: number): Promise<unknown> {
  if (options.signal?.aborted) throw cancelledRequest();

  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });

  const method = options.method ?? "GET";
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  let rejectOnAbort: () => void = () => {};
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectOnAbort = () => reject(cancelledRequest());
    controller.signal.addEventListener("abort", rejectOnAbort, { once: true });
  });

  try {
    const responseWithBody = fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    }).then(async response => ({ response, body: await response.text() }));

    const { response, body } = await Promise.race([responseWithBody, aborted]);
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
        readRetryAfter(response.headers.get("Retry-After")),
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
    controller.signal.removeEventListener("abort", rejectOnAbort);
  }
}

function waitBeforeRetry(delayMs: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancelledRequest());
      return;
    }

    const cancel = () => {
      clearTimeout(timer);
      reject(cancelledRequest());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

async function readWithRetry(url: string, options: RequestOptions): Promise<unknown> {
  for (const [attempt, timeoutMs] of readTimeoutsMs.entries()) {
    try {
      return await requestOnce(url, options, timeoutMs);
    } catch (error) {
      const retryable = error instanceof ApiError && (
        error.code === "NETWORK_ERROR" || error.code === "REQUEST_TIMEOUT" ||
        retryableStatuses.has(error.status ?? 0)
      );
      if (!retryable || options.signal?.aborted || attempt === readTimeoutsMs.length - 1) throw error;

      const backoff = 250 * 2 ** attempt;
      const delay = Math.max(backoff + Math.random() * backoff, error.retryAfterMs ?? 0);
      // A server asking for a longer cooldown should be respected.
      if (delay > maxRetryDelayMs) throw error;
      await waitBeforeRetry(delay, options.signal);
    }
  }
  throw new ApiError("Unable to complete the request.", "REQUEST_FAILED");
}

type PendingRead = {
  controller: AbortController;
  promise: Promise<unknown>;
  subscribers: number;
};

const pendingReads = new Map<string, PendingRead>();
let screenReads = createScreenReadCache();
const screenFreshForMs = 20_000;

export function configureScreenReadStorage(storage: CacheStorage) {
  screenReads = createScreenReadCache(storage);
}
let readRevision = 0;
let activeWrites = 0;

export function invalidateScreenReads() {
  readRevision++;
  screenReads.clear();
  pendingReads.clear();
}

export function discardScreenRead(url: string) {
  screenReads.discard(url);
}

function removeRead(url: string, read: PendingRead) {
  if (pendingReads.get(url) === read) pendingReads.delete(url);
}

function sharedRead(url: string, signal?: AbortSignal): Promise<unknown> {
  if (signal?.aborted) return Promise.reject(cancelledRequest());

  let read = pendingReads.get(url);
  if (!read) {
    const controller = new AbortController();
    const pending: PendingRead = {
      controller,
      subscribers: 0,
      promise: readWithRetry(url, { signal: controller.signal }).finally(() => removeRead(url, pending)),
    };
    pendingReads.set(url, pending);
    read = pending;
  }
  const pending = read;
  pending.subscribers++;

  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = () => {
      if (finished) return false;
      finished = true;
      signal?.removeEventListener("abort", cancel);
      pending.subscribers--;
      return true;
    };
    const cancel = () => {
      if (!finish()) return;
      reject(cancelledRequest());
      if (pending.subscribers === 0) {
        removeRead(url, pending);
        pending.controller.abort();
      }
    };
    signal?.addEventListener("abort", cancel, { once: true });
    pending.promise.then(
      value => { if (finish()) resolve(value); },
      error => { if (finish()) reject(error); },
    );
    if (signal?.aborted) cancel();
  });
}

export async function requestJson<T = unknown>(
  url: string,
  options: RequestOptions = {},
  decode: (value: unknown) => T = value => value as T,
): Promise<T> {
  if ((options.method ?? "GET") === "GET") {
    if (options.timeoutMs !== undefined) return decode(await requestOnce(url, options, options.timeoutMs));
    if (!options.screenCache) return decode(await sharedRead(url, options.signal));
    if (options.signal?.aborted) throw cancelledRequest();
    const ttl = Math.min(options.screenCacheTtlMs ?? screenFreshForMs, maxScreenFreshForMs);
    const cached = activeWrites === 0 ? screenReads.get(url, ttl) : undefined;
    if (cached) {
      try {
        return decode(cached.value);
      } catch {
        // A changed response schema or corrupt local data must not prevent a fresh read.
        screenReads.discard(url);
      }
    }
    const revision = readRevision;
    const value = await sharedRead(url, options.signal);
    const decoded = decode(value);
    if (!options.signal?.aborted && activeWrites === 0 && revision === readRevision) screenReads.remember(url, value);
    return decoded;
  }

  // A new read after a mutation must see its own server response.
  activeWrites++;
  invalidateScreenReads();
  try {
    return decode(await requestOnce(url, options, options.timeoutMs ?? writeTimeoutMs));
  } finally {
    activeWrites--;
    invalidateScreenReads();
  }
}
