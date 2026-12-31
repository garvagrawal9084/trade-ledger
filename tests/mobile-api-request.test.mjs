import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, requestJson } from "../src/services/api-request.ts";

const url = "https://example.com/products";
const data = { data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } };

function hasError(code, status) {
  return error => error instanceof ApiError && error.code === code && error.status === status;
}

test("read requests recover from a transient network failure", async t => {
  let attempts = 0;
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    if (++attempts === 1) throw new TypeError("Network request failed");
    return Response.json(data);
  });

  assert.deepEqual(await requestJson(url), data);
  assert.equal(fetch.mock.callCount(), 2);
});

test("read requests retry a temporary service error at most twice", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("Service unavailable", {
    status: 503,
    headers: { "X-Vercel-Id": "test-request" },
  }));

  await assert.rejects(requestJson(url), error => hasError("API_ERROR", 503)(error) && error.requestId === "test-request");
  assert.equal(fetch.mock.callCount(), 3);
});

test("reads recover after two consecutive transient errors", async t => {
  let attempts = 0;
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    if (++attempts === 1) return new Response(null, { status: 502 });
    if (attempts === 2) return new Response(null, { status: 429, headers: { "Retry-After": "0" } });
    return Response.json(data);
  });

  assert.deepEqual(await requestJson(url), data);
  assert.equal(fetch.mock.callCount(), 3);
});

test("a long server cooldown is honored without retrying prematurely", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, {
    status: 429, headers: { "Retry-After": "60" },
  }));

  await assert.rejects(requestJson(url), error => hasError("API_ERROR", 429)(error) && error.retryAfterMs === 60000);
  assert.equal(fetch.mock.callCount(), 1);
});

test("a stalled read is timed out and retried even if fetch does not reject on abort", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let firstSignal;
  let attempts = 0;
  const fetch = t.mock.method(globalThis, "fetch", async (_url, options) => {
    if (++attempts === 1) {
      firstSignal = options.signal;
      return new Promise(() => {});
    }
    return Response.json(data);
  });

  const result = requestJson(url);
  t.mock.timers.tick(6999);
  assert.equal(firstSignal.aborted, false);
  t.mock.timers.tick(1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(firstSignal.aborted, true);
  t.mock.timers.tick(500);
  assert.deepEqual(await result, data);
  assert.equal(fetch.mock.callCount(), 2);
});

test("concurrent reads share a request and one caller can cancel independently", async t => {
  let complete;
  const fetch = t.mock.method(globalThis, "fetch", () => new Promise(resolve => { complete = resolve; }));
  const controller = new AbortController();
  const first = assert.rejects(requestJson(url, { signal: controller.signal }), hasError("REQUEST_CANCELLED", undefined));
  const second = requestJson(url);

  controller.abort();
  await first;
  complete(Response.json(data));
  assert.deepEqual(await second, data);
  assert.equal(fetch.mock.callCount(), 1);
});

test("the last cancelled subscriber releases the request for an immediate retry", async t => {
  let firstSignal;
  let attempts = 0;
  const fetch = t.mock.method(globalThis, "fetch", async (_url, options) => {
    if (++attempts === 1) {
      firstSignal = options.signal;
      return new Promise(() => {});
    }
    return Response.json(data);
  });
  const controller = new AbortController();
  const first = assert.rejects(requestJson(url, { signal: controller.signal }), hasError("REQUEST_CANCELLED", undefined));
  controller.abort();
  await first;
  assert.equal(firstSignal.aborted, true);
  assert.deepEqual(await requestJson(url), data);
  assert.equal(fetch.mock.callCount(), 2);
});

test("a read started after a mutation cannot join an older request", async t => {
  let completeOld;
  let reads = 0;
  const updated = { ...data, data: [{ id: "new" }] };
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    if (options.method === "POST") return Response.json(updated);
    if (++reads === 1) return new Promise(resolve => { completeOld = resolve; });
    return Response.json(updated);
  });

  const oldRead = requestJson(url);
  await requestJson(url, { method: "POST", body: {} });
  assert.deepEqual(await requestJson(url), updated);
  completeOld(Response.json(data));
  assert.deepEqual(await oldRead, data);
});

test("validation errors and malformed successful responses are not retried", async t => {
  let attempts = 0;
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    if (++attempts === 1) {
      return Response.json({ error: { code: "VALIDATION_ERROR", message: "Invalid request." } }, { status: 400 });
    }
    return new Response("Not JSON", { status: 200 });
  });

  await assert.rejects(requestJson(url), hasError("VALIDATION_ERROR", 400));
  await assert.rejects(requestJson(url), hasError("INVALID_RESPONSE", 200));
  assert.equal(fetch.mock.callCount(), 2);
});

test("create and update requests never retry after uncertain failures", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async (_url, options) => {
    if (options.method === "POST") throw new TypeError("Network request failed");
    return new Response("Service unavailable", { status: 503 });
  });

  await assert.rejects(requestJson(url, { method: "POST", body: {} }), hasError("NETWORK_ERROR", undefined));
  await assert.rejects(requestJson(url, { method: "PATCH", body: {} }), hasError("API_ERROR", 503));
  assert.equal(fetch.mock.callCount(), 2);
});

test("a timed-out save waits longer for writes and reports an unconfirmed timeout without resubmitting", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const fetch = t.mock.method(globalThis, "fetch", (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => reject(new Error("Aborted")), { once: true });
  }));

  let settled = false;
  const rejected = requestJson(url, { method: "POST", body: {} }).catch(error => {
    settled = true;
    throw error;
  });
  t.mock.timers.tick(15000);
  await Promise.resolve();
  assert.equal(settled, false);
  t.mock.timers.tick(15000);
  await assert.rejects(rejected, error => hasError("REQUEST_TIMEOUT", undefined)(error) && /draft is still here/i.test(error.message));
  assert.equal(fetch.mock.callCount(), 1);
});

test("cancelling a read stops a pending retry", async t => {
  const controller = new AbortController();
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Network request failed");
  });

  const rejected = assert.rejects(requestJson(url, { signal: controller.signal }), hasError("REQUEST_CANCELLED", undefined));
  await new Promise(resolve => setTimeout(resolve, 20));
  controller.abort();
  await rejected;
  assert.equal(fetch.mock.callCount(), 1);
});
