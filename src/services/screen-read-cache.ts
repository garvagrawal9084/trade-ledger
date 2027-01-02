import type { CacheStorage } from "../features/master-data/list-cache";

const storageKey = "screen-reads-v1";
const maxEntries = 48;
// Keep the synchronous local storage work bounded, including large analytics responses.
const maxPersistedChars = 500_000;
export const maxScreenFreshForMs = 60_000;

type Entry = { value: unknown; fetchedAt: number };

export function createScreenReadCache(storage?: CacheStorage) {
  const entries = new Map<string, Entry>();
  let hydrated = false;

  function hydrate() {
    if (hydrated) return;
    hydrated = true;
    if (!storage) return;
    try {
      const raw = storage.read(storageKey);
      if (!raw) return;
      if (raw.length > maxPersistedChars) throw new Error("Oversized cache");
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error("Invalid cache");
      const now = Date.now();
      for (const pair of parsed.slice(-maxEntries)) {
        if (!Array.isArray(pair) || typeof pair[0] !== "string") continue;
        const entry = pair[1] as Entry | undefined;
        if (!entry || typeof entry.fetchedAt !== "number" || !Number.isFinite(entry.fetchedAt) ||
          !("value" in entry) || entry.fetchedAt > now || now - entry.fetchedAt >= maxScreenFreshForMs) continue;
        entries.set(pair[0], entry);
      }
    } catch {
      storage.remove(storageKey);
    }
  }

  function persist() {
    if (!storage) return;
    const now = Date.now();
    const serialized: string[] = [];
    let size = 2;
    // Favor the most recently used entries and never let a large response monopolize storage.
    for (const pair of Array.from(entries).reverse()) {
      const age = now - pair[1].fetchedAt;
      if (age < 0 || age >= maxScreenFreshForMs) continue;
      const item = JSON.stringify(pair);
      if (item.length + size + 1 > maxPersistedChars) continue;
      serialized.unshift(item);
      size += item.length + 1;
    }
    if (serialized.length) storage.write(storageKey, `[${serialized.join(",")}]`);
    else storage.remove(storageKey);
  }

  return {
    get(url: string, freshForMs: number): Entry | undefined {
      hydrate();
      const entry = entries.get(url);
      if (!entry) return;
      const age = Date.now() - entry.fetchedAt;
      if (age < 0 || age >= freshForMs) return;
      entries.delete(url);
      entries.set(url, entry);
      return entry;
    },
    remember(url: string, value: unknown) {
      hydrate();
      entries.delete(url);
      entries.set(url, { value, fetchedAt: Date.now() });
      if (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      persist();
    },
    discard(url: string) {
      hydrate();
      if (entries.delete(url)) persist();
    },
    clear() {
      hydrated = true;
      entries.clear();
      storage?.remove(storageKey);
    },
  };
}
