import assert from "node:assert/strict";
import test from "node:test";
import { createMasterListCache } from "../src/features/master-data/list-cache.ts";

const all = { search: "", status: "all", page: 1, limit: 20 };
const active = { ...all, status: "active" };
const records = [{ id: "1", name: "Bread", active: true }, { id: "2", name: "Milk", active: false }];

function page(data = records, options = all, total = data.length) {
  return { data, pagination: { page: options.page, limit: options.limit, total, totalPages: Math.ceil(total / options.limit) } };
}

test("recent complete catalog results can also populate active and inactive pickers", async t => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const cache = createMasterListCache();

  assert.equal(cache.get(all), undefined);
  await cache.load(all, async () => page());
  assert.deepEqual(cache.get(all), { page: page(), fresh: true });
  assert.deepEqual(cache.get(active), { page: page([records[0]], active), fresh: true });
  const inactive = { ...all, status: "inactive" };
  assert.deepEqual(cache.get(inactive), { page: page([records[1]], inactive), fresh: true });
  const milkSearch = { ...active, search: "milk" };
  assert.deepEqual(cache.get(milkSearch), { page: page([], milkSearch), fresh: true });
  assert.equal(cache.get({ ...active, page: 2 }), undefined);

  now += 30_000;
  assert.equal(cache.get(all).fresh, false);
  now += 270_000;
  assert.equal(cache.get(all), undefined);
  assert.equal(cache.get(active), undefined);
});

test("complete scoped pricing lists filter searches locally while excluding inactive references", async () => {
  const catalog = [
    { id: "1", name: "Bread [large]", active: true, productActive: true, supplierActive: true },
    { id: "2", name: "Bread small", active: true, productActive: false, supplierActive: true },
    { id: "3", name: "Milk", active: false, productActive: true, supplierActive: true },
  ];
  const cache = createMasterListCache({ isActive: item => item.active && item.productActive && item.supplierActive });
  await cache.load(all, async () => page(catalog));
  assert.deepEqual(cache.get({ ...active, search: "BREAD" }).page.data, [catalog[0]]);
  assert.deepEqual(cache.get({ ...all, search: "[large]" }).page.data, [catalog[0]]);
  assert.deepEqual(cache.get({ ...all, status: "inactive", search: "milk" }).page.data, [catalog[2]]);

  const picker = createMasterListCache();
  await picker.load(active, async () => page([catalog[0]], active));
  assert.deepEqual(picker.get({ ...active, search: "bread" }).page.data, [catalog[0]]);
  assert.equal(picker.get(all), undefined);
});

test("incomplete and differently filtered pages are kept separate", async () => {
  const cache = createMasterListCache();
  await cache.load(all, async () => page(records, all, 30));
  assert.equal(cache.get(active), undefined);
  const next = { ...all, page: 2 };
  await cache.load(next, async () => page([records[1]], next, 30));
  const search = { ...all, search: "milk" };
  await cache.load(search, async () => page([], search));
  assert.deepEqual(cache.get(next).page.data, [records[1]]);
  assert.deepEqual(cache.get(all).page.data, records);
  assert.deepEqual(cache.get(search).page.data, []);
  assert.equal(cache.get({ ...all, limit: 10 }), undefined);
});

test("invalidating a catalog discards every cached page and refreshes in-flight data", async () => {
  const cache = createMasterListCache();
  await cache.load(all, async () => page());
  await cache.load(active, async () => page([records[0]], active));
  let notified = 0;
  const unsubscribe = cache.subscribe(() => notified++);
  const newRecords = [{ id: "3", active: true }];
  let resolveOld;
  let calls = 0;
  const fetchPage = () => ++calls === 1
    ? new Promise(resolve => { resolveOld = resolve; })
    : Promise.resolve(page(newRecords));

  const inFlight = cache.load(all, fetchPage);
  cache.invalidate();
  assert.equal(cache.getRevision(), 1);
  assert.equal(notified, 1);
  assert.equal(cache.get(all), undefined);
  assert.equal(cache.get(active), undefined);
  resolveOld(page());
  assert.deepEqual(await inFlight, page(newRecords));
  assert.deepEqual(cache.get(all).page.data, newRecords);
  assert.equal(calls, 2);
  unsubscribe();
});

test("cancelled and failed reads do not replace a cached result", async () => {
  const cache = createMasterListCache();
  await cache.load(all, async () => page());
  const controller = new AbortController();
  await cache.load(all, async () => {
    controller.abort();
    return page([]);
  }, controller.signal);
  await assert.rejects(cache.load(all, async () => { throw new Error("network"); }), /network/);
  assert.deepEqual(cache.get(all).page.data, records);
});

test("the cache keeps the newest result and evicts old pages as the catalog grows", async () => {
  const cache = createMasterListCache();
  let resolveOld;
  const first = cache.load(all, () => new Promise(resolve => { resolveOld = resolve; }));
  await cache.load(all, async () => page([records[0]]));
  resolveOld(page());
  await first;
  assert.deepEqual(cache.get(all).page.data, [records[0]]);

  for (let i = 0; i < 32; i++) {
    const options = { ...all, search: String(i) };
    await cache.load(options, async () => page([], options));
  }
  assert.equal(cache.get(all), undefined);
  assert.ok(cache.get({ ...all, search: "31" }));
});

function createMemoryStorage() {
  const store = new Map();
  return {
    store,
    read: key => store.get(key) ?? null,
    write: (key, value) => { store.set(key, value); },
    remove: key => { store.delete(key); },
  };
}

test("persistent cache survives app restarts and stays available for stale-while-revalidate", async t => {
  let now = 10_000;
  t.mock.method(Date, "now", () => now);
  const storage = createMemoryStorage();
  const storageKey = "master-list-v1-products";

  const firstSession = createMasterListCache({ storage, storageKey });
  await firstSession.load(all, async () => page());
  assert.deepEqual(firstSession.get(all), { page: page(), fresh: true });

  // Simulate reopening the app a full day later with a brand new cache instance.
  now += 24 * 60 * 60_000;
  const secondSession = createMasterListCache({ storage, storageKey });
  assert.deepEqual(secondSession.get(all), { page: page(), fresh: false });
  assert.deepEqual(secondSession.get(active), { page: page([records[0]], active), fresh: false });

  // Reopening within the freshness window serves cached data as fresh.
  const updated = [{ id: "1", active: true }, { id: "3", active: true }];
  await secondSession.load(all, async () => page(updated));
  now += 5_000;
  const thirdSession = createMasterListCache({ storage, storageKey });
  assert.deepEqual(thirdSession.get(all), { page: page(updated), fresh: true });

  // A clock moving backward marks the entry stale rather than fresh forever.
  now = 1_000;
  assert.equal(thirdSession.get(all).fresh, false);
});

test("invalidating a persistent cache clears stored data across restarts", async () => {
  const storage = createMemoryStorage();
  const storageKey = "master-list-v1-suppliers";

  const cache = createMasterListCache({ storage, storageKey });
  await cache.load(all, async () => page());
  assert.ok(storage.store.has(storageKey));

  cache.invalidate();
  assert.equal(storage.store.has(storageKey), false);

  const reopened = createMasterListCache({ storage, storageKey });
  assert.equal(reopened.get(all), undefined);
});

test("persistent cache discards corrupt payloads and skips invalid cached records", async () => {
  const storage = createMemoryStorage();
  const storageKey = "master-list-v1-drivers";

  storage.write(storageKey, "{not valid json");
  const fromCorrupt = createMasterListCache({ storage, storageKey });
  assert.equal(fromCorrupt.get(all), undefined);
  assert.equal(storage.store.has(storageKey), false);

  storage.write(storageKey, JSON.stringify({
    version: 1,
    entries: [
      [JSON.stringify(["", "all", 1, 20]), { fetchedAt: 1000, page: page([{ id: "bad", active: "yes" }]) }],
      [JSON.stringify(["", "all", 2, 20]), { fetchedAt: 1000, page: page([records[0]], { ...all, page: 2 }) }],
    ],
  }));
  const validated = createMasterListCache({
    storage,
    storageKey,
    validate(item) {
      if (!item || typeof item !== "object" || typeof item.id !== "string" || typeof item.active !== "boolean") {
        throw new Error("invalid");
      }
      return item;
    },
  });
  assert.equal(validated.get(all), undefined);
  assert.deepEqual(validated.get({ ...all, page: 2 }).page.data, [records[0]]);
});

test("persistent cache respects LRU cap on hydration", async () => {
  const storage = createMemoryStorage();
  const storageKey = "master-list-v1-products";
  const entries = Array.from({ length: 40 }, (_, i) => [
    JSON.stringify([String(i), "all", 1, 20]),
    { fetchedAt: 1000 + i, page: page([], { ...all, search: String(i) }) },
  ]);
  storage.write(storageKey, JSON.stringify({ version: 1, entries }));

  const reopened = createMasterListCache({ storage, storageKey });
  assert.equal(reopened.get({ ...all, search: "0" }), undefined);
  assert.equal(reopened.get({ ...all, search: "7" }), undefined);
  assert.ok(reopened.get({ ...all, search: "8" }));
  assert.ok(reopened.get({ ...all, search: "39" }));
});
