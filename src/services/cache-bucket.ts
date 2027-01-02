import type { CacheStorage } from "../features/master-data/list-cache";

// Group scopes in a bounded resource file, so writes can invalidate even scopes
// that have not been opened since the app was restarted.
export function createCacheBucket(storage: CacheStorage, storageKey: string, maxEntries = 32, maxChars = 500_000) {
  const entries = new Map<string, string>();
  let hydrated = false;

  function hydrate() {
    if (hydrated) return;
    hydrated = true;
    try {
      const raw = storage.read(storageKey);
      if (!raw) return;
      if (raw.length > maxChars) throw new Error("Oversized cache");
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error("Invalid cache");
      for (const pair of parsed.slice(-maxEntries)) {
        if (Array.isArray(pair) && typeof pair[0] === "string" && typeof pair[1] === "string") {
          entries.set(pair[0], pair[1]);
        }
      }
    } catch {
      storage.remove(storageKey);
    }
  }

  function persist() {
    let raw = JSON.stringify([...entries]);
    while (entries.size > maxEntries || raw.length > maxChars) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
      raw = JSON.stringify([...entries]);
    }
    if (entries.size) storage.write(storageKey, raw);
    else storage.remove(storageKey);
  }

  return {
    read(key: string) {
      hydrate();
      const value = entries.get(key);
      if (value === undefined) return null;
      entries.delete(key);
      entries.set(key, value);
      return value;
    },
    write(key: string, value: string) {
      hydrate();
      entries.delete(key);
      if (JSON.stringify([[key, value]]).length <= maxChars) entries.set(key, value);
      persist();
    },
    remove(key: string) {
      hydrate();
      if (entries.delete(key)) persist();
    },
    clear() {
      hydrated = true;
      entries.clear();
      storage.remove(storageKey);
    },
  };
}
