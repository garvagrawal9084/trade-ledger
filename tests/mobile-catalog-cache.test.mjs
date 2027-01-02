import test from "node:test";
import assert from "node:assert/strict";
import { createCatalogCache, catalogFreshForMs } from "../src/features/master-data/catalog-cache.ts";
import { createCacheBucket } from "../src/services/cache-bucket.ts";

const all = { search: "", status: "all", page: 1, limit: 20 };
const records = Array.from({ length: 235 }, (_, i) => ({
  id: String(i), name: `Product ${String(i).padStart(3, "0")}`,
  active: i !== 0, productActive: i !== 1, supplierActive: true,
  purchasePriceMinor: 100 + i,
}));

function memoryStorage() {
  const values = new Map();
  return { values, read: key => values.get(key) ?? null, write: (key, value) => values.set(key, value), remove: key => values.delete(key) };
}

function response(rows, options) {
  const { page, limit } = options;
  return { data: rows.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: rows.length, totalPages: Math.ceil(rows.length / limit) } };
}

function validate(item) {
  if (!item || typeof item.id !== "string" || typeof item.name !== "string" || typeof item.active !== "boolean") throw new Error("invalid record");
  return item;
}

function setup(storage = memoryStorage(), overrides = {}) {
  const calls = [];
  let rows = records;
  const cache = createCatalogCache({
    storage, storageKey: "supplier-a", validate,
    isActive: row => row.active && row.productActive && row.supplierActive,
    fetchPage: async options => { calls.push(options); return response(rows, options); },
    ...overrides,
  });
  return { cache, calls, storage, setRows: value => { rows = value; } };
}

test("complete catalogs load in 100-record batches and every search and page is local", async () => {
  const { cache, calls } = setup();
  assert.deepEqual((await cache.load(all)).data, records.slice(0, 20));
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.search === "" && call.status === "all" && call.limit === 100));
  assert.deepEqual((await cache.load({ ...all, search: "Product 234" })).data, [records[234]]);
  assert.equal((await cache.load({ ...all, search: "mISSING" })).pagination.total, 0);
  assert.equal((await cache.load({ ...all, status: "active", search: "product 00" })).pagination.total, 8);
  assert.deepEqual((await cache.load({ ...all, status: "inactive" })).data, [records[0]]);
  assert.deepEqual((await cache.load({ ...all, page: 12 })).data, records.slice(220));
  assert.equal(calls.length, 3, "searching and changing pages must never request the server again");
});

test("persisted catalogs survive a restart and refresh after the five minute window", async t => {
  let now = 10_000;
  t.mock.method(Date, "now", () => now);
  const storage = memoryStorage();
  const first = setup(storage);
  await first.cache.load(all);
  const restarted = setup(storage);
  const query = { ...all, search: "234" };
  assert.deepEqual(restarted.cache.get(query).page.data, [records[234]]);
  await restarted.cache.load(query);
  assert.equal(restarted.calls.length, 0);
  now += catalogFreshForMs;
  assert.equal(restarted.cache.get(query).fresh, false);
  const updated = [{ ...records[234], purchasePriceMinor: 999 }];
  restarted.setRows(updated);
  assert.deepEqual((await restarted.cache.load(query)).data, updated);
  assert.equal(restarted.calls.length, 1);
  assert.equal(restarted.cache.get(query).fresh, true);
  assert.deepEqual(setup(storage).cache.get(query).page.data, updated);
});

test("explicit refresh bypasses the current freshness window", async () => {
  const { cache, calls, setRows } = setup();
  await cache.load(all);
  setRows([]);
  assert.equal((await cache.load(all)).pagination.total, records.length);
  assert.equal((await cache.load(all, undefined, true)).pagination.total, 0);
  assert.equal(calls.length, 4);
});

test("typing during a catalog download shares one request and cancelled callers cannot interrupt it", async () => {
  let release;
  let calls = 0;
  const { cache } = setup(memoryStorage(), {
    fetchPage: options => { calls++; return new Promise(resolve => { release = () => resolve(response(records.slice(0, 2), options)); }); },
  });
  const controller = new AbortController();
  const first = assert.rejects(cache.load(all, controller.signal), /cancelled/i);
  const second = cache.load({ ...all, search: "001" });
  controller.abort();
  await first;
  release();
  assert.deepEqual((await second).data, [records[1]]);
  assert.equal(calls, 1);
});

test("a write invalidates in-flight catalog data and prevents it from being persisted", async () => {
  let release;
  let calls = 0;
  const updated = [{ ...records[0], name: "Updated product" }];
  const storage = memoryStorage();
  const { cache } = setup(storage, {
    fetchPage: options => ++calls === 1
      ? new Promise(resolve => { release = () => resolve(response(records.slice(0, 1), options)); })
      : Promise.resolve(response(updated, options)),
  });
  const old = cache.load(all);
  cache.invalidate();
  assert.equal(cache.get(all), undefined);
  assert.equal(storage.values.size, 0);
  assert.deepEqual((await cache.load(all)).data, updated);
  release();
  assert.deepEqual((await old).data, updated);
  assert.deepEqual(setup(storage).cache.get(all).page.data, updated);
  assert.equal(calls, 2);
});

test("failed refresh keeps the previous catalog searchable and avoids requests on every keystroke", async t => {
  let now = 100_000;
  t.mock.method(Date, "now", () => now);
  let fail = false;
  let calls = 0;
  const { cache } = setup(memoryStorage(), {
    fetchPage: async options => { calls++; if (fail) throw new Error("offline"); return response(records.slice(0, 2), options); },
  });
  await cache.load(all);
  fail = true;
  now += catalogFreshForMs;
  await assert.rejects(cache.load(all), /offline/);
  const query = { ...all, search: "001" };
  assert.deepEqual(cache.get(query).page.data, [records[1]]);
  await assert.rejects(cache.load(query), /offline/);
  assert.equal(calls, 2);
  fail = false;
  await cache.load(query, undefined, true);
  assert.equal(calls, 3);
});

test("a partial or inconsistent multi-page download never replaces the saved catalog", async () => {
  const storage = memoryStorage();
  const first = setup(storage);
  await first.cache.load(all);
  const { cache } = setup(storage, { fetchPage: async options => response(options.page === 1 ? records : records.slice(0, 201), options) });
  await assert.rejects(cache.load(all, undefined, true), /catalog changed/i);
  assert.equal(cache.get(all).page.pagination.total, 235);
  assert.equal(setup(storage).cache.get(all).page.pagination.total, 235);
});

test("clearing a resource bucket invalidates unopened supplier scopes across restarts", () => {
  const storage = memoryStorage();
  const bucket = createCacheBucket(storage, "pricing");
  bucket.write("supplier-A", "one");
  bucket.write("supplier-B", "two");
  const restarted = createCacheBucket(storage, "pricing");
  restarted.clear();
  const afterWrite = createCacheBucket(storage, "pricing");
  assert.equal(afterWrite.read("supplier-A"), null);
  assert.equal(afterWrite.read("supplier-B"), null);
});

test("scope storage evicts old entries and rejects oversized data", () => {
  const storage = memoryStorage();
  const bucket = createCacheBucket(storage, "pricing", 2, 100);
  bucket.write("A", "a");
  bucket.write("B", "b");
  bucket.read("A");
  bucket.write("C", "c");
  bucket.write("huge", "x".repeat(200));
  const afterRestart = createCacheBucket(storage, "pricing", 2, 100);
  assert.equal(afterRestart.read("A"), "a");
  assert.equal(afterRestart.read("B"), null);
  assert.equal(afterRestart.read("C"), "c");
  assert.equal(afterRestart.read("huge"), null);
});
